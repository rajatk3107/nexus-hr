import { beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { seedDatabase, type SeedResult } from '@/scripts/seed-data';
import { AttendanceCorrectionLog, AttendanceDay } from '@/models';
import { POST as addPunchPOST } from '@/app/api/orgs/[orgId]/employees/[employeeId]/day/punches/route';
import { addDaysToDateKey, getDateKeyInTimezone } from '@/lib/domain/attendance';
import { authedRequest, loginAndGetCookies, orgParams, setupTestDatabase } from './helpers';

setupTestDatabase();

const BASE = 'http://localhost:3000/api/orgs';
const HR = 'sneha.hr@apextech.in';
const MANAGER = 'manager@apextech.in';
const DESK = 'desk@apextech.in';
const AARAV = 'aarav@apextech.in';
const D = '2026-01-15'; // fixed past date; Apex is Asia/Kolkata (UTC+5:30)

let seed: SeedResult;

beforeEach(async () => {
  seed = await seedDatabase({ silent: true });
});

const oid = (s: string) => new mongoose.Types.ObjectId(s);

function body(over: Record<string, unknown> = {}) {
  return {
    date: D,
    inTime: '09:00',
    outTime: '13:00',
    breakReason: 'Lunch Break',
    note: 'From the paper register',
    ...over,
  };
}

async function addPunch(
  email: string,
  employeeKey: 'aarav' | 'kabir',
  payload: Record<string, unknown>
) {
  const c = await loginAndGetCookies(email);
  const employeeId = seed.employees[employeeKey];
  return addPunchPOST(
    authedRequest(`${BASE}/${seed.apexOrgId}/employees/${employeeId}/day/punches`, c, {
      method: 'POST',
      body: payload,
    }),
    orgParams({ orgId: seed.apexOrgId, employeeId })
  );
}

const findDay = (employeeKey: 'aarav' | 'kabir', dateKey = D) =>
  AttendanceDay.findOne({
    orgId: oid(seed.apexOrgId),
    employeeId: oid(seed.employees[employeeKey]),
    dateKey,
  }).lean();

describe('add a punch to a past day', () => {
  it('creates the day with one punch, in the org timezone, and logs it', async () => {
    const res = await addPunch(HR, 'aarav', body());
    expect(res.status).toBe(201);

    const day = await findDay('aarav');
    expect(day?.sessions).toHaveLength(1);
    const s = day!.sessions[0];
    expect(new Date(s.inAt).toISOString()).toBe('2026-01-15T03:30:00.000Z');
    expect(new Date(s.outAt!).toISOString()).toBe('2026-01-15T07:30:00.000Z');
    expect(s.workedSec).toBe(4 * 3600);
    expect(s.source).toBe('ADMIN_CORRECTION');
    expect(day!.totalWorkedSec).toBe(4 * 3600);
    expect(day!.dayStatus).toBe('CLOCKED_OUT');
    expect(day!.correctionNote).toBe('From the paper register');

    const log = await AttendanceCorrectionLog.findOne({ dayId: day!._id }).lean();
    expect(log?.action).toBe('ADD_SESSION');
    expect(new Date(log!.newInAt!).toISOString()).toBe('2026-01-15T03:30:00.000Z');
  });

  it('adds punches one at a time, keeps them in order and counts the break between', async () => {
    expect((await addPunch(HR, 'aarav', body({ inTime: '14:00', outTime: '18:00', breakReason: 'End of Shift' }))).status).toBe(201);
    expect((await addPunch(HR, 'aarav', body())).status).toBe(201);

    const day = await findDay('aarav');
    expect(day!.sessions.map((s) => s.breakReason)).toEqual(['Lunch Break', 'End of Shift']);
    expect(day!.totalWorkedSec).toBe(8 * 3600);
    expect(day!.totalUnavailableSec).toBe(3600); // 13:00 → 14:00 lunch
  });

  it('rejects a punch that overlaps one already on the day', async () => {
    await addPunch(HR, 'aarav', body());
    const res = await addPunch(HR, 'aarav', body({ inTime: '12:00', outTime: '15:00' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe('PUNCH_OVERLAP');
    expect((await findDay('aarav'))!.sessions).toHaveLength(1);
  });

  it('rejects out before in, unless it ends the next day', async () => {
    const bad = await addPunch(HR, 'aarav', body({ inTime: '22:00', outTime: '06:00' }));
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.code).toBe('INVALID_PUNCH_TIME');

    const night = await addPunch(HR, 'aarav', body({ inTime: '22:00', outTime: '06:00', endsNextDay: true }));
    expect(night.status).toBe(201);
    expect((await findDay('aarav'))!.totalWorkedSec).toBe(8 * 3600);
  });

  it('only accepts past days: today and future dates are refused', async () => {
    const today = getDateKeyInTimezone('Asia/Kolkata');
    for (const date of [today, addDaysToDateKey(today, 1)]) {
      const res = await addPunch(HR, 'aarav', body({ date }));
      expect(res.status).toBe(400);
      expect((await res.json()).error.code).toBe('PAST_DATE_ONLY');
    }
  });

  it('refuses while the day still has a punch with no punch-out', async () => {
    await AttendanceDay.create({
      orgId: oid(seed.apexOrgId),
      employeeId: oid(seed.employees.aarav),
      dateKey: D,
      dayStatus: 'MISSING_PUNCH_OUT',
      missingPunchFlag: true,
      sessions: [
        { sessionId: 'open', inAt: new Date('2026-01-15T03:30:00Z'), outAt: null, workedSec: 0, breakReason: null, breakDurationSec: 0, source: 'SELF' },
      ],
    });
    const res = await addPunch(HR, 'aarav', body({ inTime: '15:00', outTime: '16:00' }));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe('OPEN_SESSION');
  });

  it('requires a note', async () => {
    expect((await addPunch(HR, 'aarav', body({ note: '  ' }))).status).toBe(400);
  });

  it('a manager can add for their own people only', async () => {
    expect((await addPunch(MANAGER, 'aarav', body())).status).toBe(201);
    expect((await addPunch(MANAGER, 'kabir', body())).status).toBe(404);
  });

  it('the punch desk and employees cannot add past punches', async () => {
    expect((await addPunch(DESK, 'aarav', body())).status).toBe(403);
    expect((await addPunch(AARAV, 'aarav', body())).status).toBe(403);
  });
});
