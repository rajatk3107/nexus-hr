import { beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { seedDatabase, type SeedResult } from '@/scripts/seed-data';
import { AttendanceDay, EmployeeProfile, RevenueEntry } from '@/models';
import { GET as dayHistoryGET } from '@/app/api/orgs/[orgId]/day-history/route';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import {
  authedRequest,
  loginAndGetCookies,
  orgParams,
  setupTestDatabase,
} from './helpers';

setupTestDatabase();

const BASE = 'http://localhost:3000/api/orgs';
const HR = 'sneha.hr@apextech.in';
const MANAGER = 'manager@apextech.in';
const DESK = 'desk@apextech.in';
const TZ = 'Asia/Kolkata';
const D = '2026-01-15'; // fixed past date, far from today
const H = 3600 * 1000;

let seed: SeedResult;

beforeEach(async () => {
  seed = await seedDatabase({ silent: true });
});

const oid = (s: string) => new mongoose.Types.ObjectId(s);

function closedSession(id: string, inAt: Date, hours: number) {
  const outAt = new Date(inAt.getTime() + hours * H);
  return {
    sessionId: id,
    inAt,
    outAt,
    workedSec: hours * 3600,
    breakReason: null,
    breakDurationSec: 0,
    source: 'SELF' as const,
  };
}

async function addDay(
  employeeId: string,
  dateKey: string,
  sessions: ReturnType<typeof closedSession>[] | Record<string, unknown>[],
  extra: Record<string, unknown> = {}
) {
  await AttendanceDay.create({
    orgId: oid(seed.apexOrgId),
    employeeId: oid(employeeId),
    dateKey,
    sessions,
    dayStatus: 'CLOCKED_OUT',
    ...extra,
  });
}

async function addRevenue(employeeId: string, dateKey: string, amount: number) {
  await RevenueEntry.create({
    orgId: oid(seed.apexOrgId),
    employeeId: oid(employeeId),
    dateKey,
    amount,
    remark: '',
    createdByUserId: oid(seed.managerUserId),
    updatedByUserId: oid(seed.managerUserId),
    source: 'MANUAL',
  });
}

async function get(email: string, qs: string) {
  const c = await loginAndGetCookies(email);
  return dayHistoryGET(
    authedRequest(`${BASE}/${seed.apexOrgId}/day-history${qs}`, c),
    orgParams({ orgId: seed.apexOrgId })
  );
}

async function seedDay() {
  const e = seed.employees;
  const t0 = new Date('2026-01-15T04:00:00Z');
  await addDay(e.aarav, D, [
    closedSession('a1', t0, 4),
    closedSession('a2', new Date(t0.getTime() + 5 * H), 4),
  ]);
  await addDay(e.priya, D, [closedSession('p1', t0, 4)]);
  await addDay(e.meera, D, [closedSession('m1', t0, 3)]);
  await addRevenue(e.aarav, D, 3000);
  await addRevenue(e.aarav, D, 2000);
  await addRevenue(e.meera, D, 1000);
  return t0;
}

describe('day history', () => {
  it('HR sees counts, per-person hours/revenue and combined totals', async () => {
    const t0 = await seedDay();
    // remove Meera's data from the HR expectation by using a separate employee check below
    const res = await get(HR, `?date=${D}`);
    expect(res.status).toBe(200);
    const data = (await res.json()).data;
    expect(data.dateKey).toBe(D);
    expect(data.totals.activeEmployees).toBe(4);
    expect(data.totals.present).toBe(3); // aarav, priya, meera
    expect(data.totals.workedSec).toBe(15 * 3600);
    expect(data.totals.revenue).toBe(6000);
    const codes = data.rows.map((r: { code: string }) => r.code);
    expect(codes).toEqual([...codes].sort());
    const aarav = data.rows.find((r: { code: string }) => r.code === 'APX-101');
    expect(aarav.status).toBe('PRESENT');
    expect(aarav.workedSec).toBe(8 * 3600);
    expect(aarav.revenueTotal).toBe(5000);
    expect(aarav.revenueCount).toBe(2);
    expect(aarav.punchCount).toBe(2);
    expect(aarav.firstInAt).toBe(t0.toISOString());
    expect(aarav.lastOutAt).toBe(new Date(t0.getTime() + 9 * H).toISOString());
    expect(aarav.sessions).toHaveLength(2);
    const kabir = data.rows.find((r: { code: string }) => r.code === 'APX-103');
    expect(kabir.status).toBe('ABSENT');
    expect(kabir.revenueTotal).toBe(0);
    expect(kabir.dayId).toBeNull();
    expect(kabir.firstInAt).toBeNull();
  });

  it('HR totals: present 2 / 12h / 5000 when only Aarav and Priya worked', async () => {
    const e = seed.employees;
    const t0 = new Date('2026-01-15T04:00:00Z');
    await addDay(e.aarav, D, [closedSession('a1', t0, 4), closedSession('a2', new Date(t0.getTime() + 5 * H), 4)]);
    await addDay(e.priya, D, [closedSession('p1', t0, 4)]);
    await addRevenue(e.aarav, D, 3000);
    await addRevenue(e.aarav, D, 2000);
    const data = (await (await get(HR, `?date=${D}`)).json()).data;
    expect(data.totals).toEqual({
      activeEmployees: 4,
      present: 2,
      workedSec: 12 * 3600,
      revenue: 5000,
    });
  });

  it('manager sees only their people and totals exclude others', async () => {
    await seedDay();
    const data = (await (await get(MANAGER, `?date=${D}`)).json()).data;
    expect(data.rows.map((r: { code: string }) => r.code)).toEqual(['APX-101', 'APX-102']);
    expect(data.totals.activeEmployees).toBe(2);
    expect(data.totals.present).toBe(2);
    expect(data.totals.workedSec).toBe(12 * 3600);
    expect(data.totals.revenue).toBe(5000);
  });

  it('open session today is WORKING with live worked time', async () => {
    const now = new Date();
    const today = getDateKeyInTimezone(TZ, now);
    await AttendanceDay.deleteMany({ employeeId: oid(seed.employees.aarav), dateKey: today });
    const inAt = new Date(now.getTime() - 2 * H);
    await addDay(
      seed.employees.aarav,
      today,
      [
        {
          sessionId: 'open1',
          inAt,
          outAt: null,
          workedSec: 0,
          breakReason: null,
          breakDurationSec: 0,
          source: 'SELF',
        },
      ],
      { dayStatus: 'WORKING' }
    );
    const data = (await (await get(HR, `?date=${today}`)).json()).data;
    const aarav = data.rows.find((r: { code: string }) => r.code === 'APX-101');
    expect(aarav.status).toBe('WORKING');
    expect(Math.abs(aarav.workedSec - 7200)).toBeLessThanOrEqual(5);
    expect(aarav.lastOutAt).toBeNull();
    expect(aarav.sessions[0].outAt).toBeNull();
  });

  it('flagged missing day is MISSING_PUNCH_OUT', async () => {
    const t0 = new Date('2026-01-15T04:00:00Z');
    await addDay(
      seed.employees.kabir,
      D,
      [
        {
          sessionId: 'k1',
          inAt: t0,
          outAt: null,
          workedSec: 0,
          breakReason: null,
          breakDurationSec: 0,
          source: 'SELF',
        },
      ],
      { dayStatus: 'MISSING_PUNCH_OUT', missingPunchFlag: true }
    );
    const data = (await (await get(HR, `?date=${D}`)).json()).data;
    const kabir = data.rows.find((r: { code: string }) => r.code === 'APX-103');
    expect(kabir.status).toBe('MISSING_PUNCH_OUT');
  });

  it('past-date open session without the flag is MISSING_PUNCH_OUT', async () => {
    await addDay(
      seed.employees.kabir,
      D,
      [
        {
          sessionId: 'k1',
          inAt: new Date('2026-01-15T04:00:00Z'),
          outAt: null,
          workedSec: 0,
          breakReason: null,
          breakDurationSec: 0,
          source: 'SELF',
        },
      ],
      { dayStatus: 'WORKING', missingPunchFlag: false }
    );
    const data = (await (await get(HR, `?date=${D}`)).json()).data;
    const kabir = data.rows.find((r: { code: string }) => r.code === 'APX-103');
    expect(kabir.status).toBe('MISSING_PUNCH_OUT');
  });

  it('past-date open session contributes 0 (only closed sessions count)', async () => {
    const t0 = new Date('2026-01-15T04:00:00Z');
    await addDay(
      seed.employees.kabir,
      D,
      [
        closedSession('k1', t0, 2),
        {
          sessionId: 'k2',
          inAt: new Date(t0.getTime() + 3 * H),
          outAt: null,
          workedSec: 0,
          breakReason: null,
          breakDurationSec: 0,
          source: 'SELF',
        },
      ],
      { dayStatus: 'MISSING_PUNCH_OUT', missingPunchFlag: true }
    );
    const data = (await (await get(HR, `?date=${D}`)).json()).data;
    const kabir = data.rows.find((r: { code: string }) => r.code === 'APX-103');
    expect(kabir.status).toBe('MISSING_PUNCH_OUT');
    expect(kabir.workedSec).toBe(7200);
    expect(data.totals.workedSec).toBe(7200);
  });

  it('LEAVE day with no sessions is LEAVE', async () => {
    await addDay(seed.employees.kabir, D, [], { dayStatus: 'LEAVE' });
    const data = (await (await get(HR, `?date=${D}`)).json()).data;
    const kabir = data.rows.find((r: { code: string }) => r.code === 'APX-103');
    expect(kabir.status).toBe('LEAVE');
    expect(data.totals.present).toBe(0);
  });

  it('inactive employee is not a row but counts toward totals', async () => {
    const e = seed.employees;
    await EmployeeProfile.updateOne({ _id: oid(e.kabir) }, { isActive: false });
    await addDay(e.kabir, D, [closedSession('k1', new Date('2026-01-15T04:00:00Z'), 1)]);
    await addRevenue(e.kabir, D, 500);
    const data = (await (await get(HR, `?date=${D}`)).json()).data;
    expect(data.rows.map((r: { code: string }) => r.code)).not.toContain('APX-103');
    expect(data.totals.activeEmployees).toBe(3);
    expect(data.totals.present).toBe(0);
    expect(data.totals.workedSec).toBe(3600);
    expect(data.totals.revenue).toBe(500);
  });

  it('rejects punch operator, bad dates and future dates', async () => {
    expect((await get(DESK, `?date=${D}`)).status).toBe(403);
    const bad = await get(HR, '?date=2026-13-40');
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.code).toBe('INVALID_DATE');
    const missing = await get(HR, '');
    expect(missing.status).toBe(400);
    expect((await missing.json()).error.code).toBe('INVALID_DATE');
    const tomorrow = new Date(Date.now() + 36 * H);
    const fut = await get(HR, `?date=${getDateKeyInTimezone(TZ, tomorrow)}`);
    expect(fut.status).toBe(400);
    expect((await fut.json()).error.code).toBe('FUTURE_DATE');
  });
});
