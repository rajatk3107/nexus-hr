import { beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { seedDatabase, type SeedResult } from '@/scripts/seed-data';
import { AttendanceDay, RevenueEntry } from '@/models';
import { GET as employeeDayGET } from '@/app/api/orgs/[orgId]/employees/[employeeId]/day/route';
import { GET as meDayGET } from '@/app/api/orgs/[orgId]/me/day/route';
import { addDaysToDateKey, getDateKeyInTimezone } from '@/lib/domain/attendance';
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
const AARAV = 'aarav@apextech.in';
const D = '2026-01-15'; // fixed past date, far from today
const H = 3600 * 1000;

let seed: SeedResult;

beforeEach(async () => {
  seed = await seedDatabase({ silent: true });
});

const oid = (s: string) => new mongoose.Types.ObjectId(s);

async function seedDay(employeeKey: 'aarav' | 'kabir') {
  const employeeId = oid(seed.employees[employeeKey]);
  const in1 = new Date('2026-01-15T03:30:00Z'); // 09:00 IST
  await AttendanceDay.create({
    orgId: oid(seed.apexOrgId),
    employeeId,
    dateKey: D,
    dayStatus: 'CLOCKED_OUT',
    sessions: [
      {
        sessionId: 's1',
        inAt: in1,
        outAt: new Date(in1.getTime() + 4 * H),
        workedSec: 4 * 3600,
        breakReason: 'Lunch Break',
        breakDurationSec: 0,
        source: 'SELF',
      },
      {
        sessionId: 's2',
        inAt: new Date(in1.getTime() + 5 * H),
        outAt: new Date(in1.getTime() + 8 * H),
        workedSec: 3 * 3600,
        breakReason: 'End of Shift',
        breakDurationSec: 0,
        source: 'SELF',
      },
    ],
  });
  const by = oid(seed.managerUserId);
  await RevenueEntry.create([
    { orgId: oid(seed.apexOrgId), employeeId, dateKey: D, time: '16:00', amount: 700, remark: 'B', createdByUserId: by, updatedByUserId: by },
    { orgId: oid(seed.apexOrgId), employeeId, dateKey: D, time: '11:00', amount: 300.5, remark: 'A', createdByUserId: by, updatedByUserId: by },
  ]);
}

async function getEmployeeDay(email: string, employeeKey: 'aarav' | 'kabir', date: string | null) {
  const c = await loginAndGetCookies(email);
  const employeeId = seed.employees[employeeKey];
  const qs = date === null ? '' : `?date=${date}`;
  return employeeDayGET(
    authedRequest(`${BASE}/${seed.apexOrgId}/employees/${employeeId}/day${qs}`, c),
    orgParams({ orgId: seed.apexOrgId, employeeId })
  );
}

async function getMeDay(email: string, date: string) {
  const c = await loginAndGetCookies(email);
  return meDayGET(
    authedRequest(`${BASE}/${seed.apexOrgId}/me/day?date=${date}`, c),
    orgParams({ orgId: seed.apexOrgId })
  );
}

describe("one employee's day", () => {
  it('HR sees punches, hours and revenue entries (sorted by time) for the date', async () => {
    await seedDay('kabir');
    const res = await getEmployeeDay(HR, 'kabir', D);
    expect(res.status).toBe(200);
    const { data } = await res.json();
    expect(data.dateKey).toBe(D);
    expect(data.row.status).toBe('PRESENT');
    expect(data.row.workedSec).toBe(7 * 3600);
    expect(data.row.punchCount).toBe(2);
    expect(data.row.firstInAt).toBe('2026-01-15T03:30:00.000Z');
    expect(data.row.revenueTotal).toBe(1000.5);
    expect(data.entries.map((e: { remark: string }) => e.remark)).toEqual(['A', 'B']);
  });

  it('a day with nothing recorded is Absent with no entries', async () => {
    const { data } = await (await getEmployeeDay(HR, 'kabir', D)).json();
    expect(data.row.status).toBe('ABSENT');
    expect(data.row.workedSec).toBe(0);
    expect(data.entries).toEqual([]);
  });

  it('a manager sees their own people only', async () => {
    await seedDay('aarav');
    await seedDay('kabir');
    expect((await getEmployeeDay(MANAGER, 'aarav', D)).status).toBe(200);
    expect((await getEmployeeDay(MANAGER, 'kabir', D)).status).toBe(404);
  });

  it('the punch desk and employees cannot use the admin route', async () => {
    expect((await getEmployeeDay(DESK, 'kabir', D)).status).toBe(403);
    expect((await getEmployeeDay(AARAV, 'aarav', D)).status).toBe(403);
  });

  it('rejects a missing, invalid or future date', async () => {
    expect((await getEmployeeDay(HR, 'kabir', null)).status).toBe(400);
    expect((await getEmployeeDay(HR, 'kabir', '2026-02-30')).status).toBe(400);
    const tomorrow = addDaysToDateKey(getDateKeyInTimezone('Asia/Kolkata', new Date()), 1);
    const res = await getEmployeeDay(HR, 'kabir', tomorrow);
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe('FUTURE_DATE');
  });

  it('an employee sees their own day through My Hours', async () => {
    await seedDay('aarav');
    await seedDay('kabir');
    const res = await getMeDay(AARAV, D);
    expect(res.status).toBe(200);
    const { data } = await res.json();
    expect(data.row.employeeId).toBe(seed.employees.aarav);
    expect(data.row.workedSec).toBe(7 * 3600);
    expect(data.entries).toHaveLength(2);
  });

  it('the punch desk has no My Hours day view', async () => {
    expect((await getMeDay(DESK, D)).status).toBe(403);
  });
});
