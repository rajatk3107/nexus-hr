import { beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { seedDatabase, type SeedResult } from '@/scripts/seed-data';
import {
  AttendanceCorrectionLog,
  AttendanceDay,
  EmployeeProfile,
  ImportLog,
  RevenueEntry,
  User,
} from '@/models';
import { POST as importPOST } from '@/app/api/orgs/[orgId]/imports/[kind]/route';
import { addDaysToDateKey, getDateKeyInTimezone } from '@/lib/domain/attendance';
import type { ImportPreview, ImportResult } from '@/lib/services/import.service';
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
const EMPLOYEE = 'aarav@apextech.in';
const TZ = 'Asia/Kolkata';

const PUNCH_HEADER = 'employee_code,date,punch_in,punch_out,break_reason';
const REVENUE_HEADER = 'employee_code,date,amount,remark';

let seed: SeedResult;
let today: string;
let d10: string; // 10 days ago (org tz)
let d11: string; // 11 days ago (org tz)

const oid = (s: string) => new mongoose.Types.ObjectId(s);

beforeEach(async () => {
  seed = await seedDatabase({ silent: true });
  today = getDateKeyInTimezone(TZ, new Date());
  d10 = addDaysToDateKey(today, -10);
  d11 = addDaysToDateKey(today, -11);
  // Seeded history may land on these dates depending on the calendar; clear it.
  const orgId = oid(seed.apexOrgId);
  await AttendanceDay.deleteMany({ orgId, dateKey: { $in: [d10, d11, today] } });
  await RevenueEntry.deleteMany({ orgId, dateKey: { $in: [d10, d11, today] } });
});

type Body = { csv: string; mode: 'preview' | 'commit'; conflictMode?: 'skip' | 'replace' };

async function upload(email: string, kind: string, body: Body | Record<string, unknown>) {
  const c = await loginAndGetCookies(email);
  return importPOST(
    authedRequest(`${BASE}/${seed.apexOrgId}/imports/${kind}`, c, {
      method: 'POST',
      body,
    }),
    orgParams({ orgId: seed.apexOrgId, kind })
  );
}

async function json(res: Response) {
  return (await res.json()) as {
    // Preview responses fill the ImportPreview fields, commits the ImportResult ones.
    data: (ImportPreview & ImportResult) | null;
    error: { code?: string; message: string } | null;
  };
}

function kabirPunchCsv() {
  return [
    PUNCH_HEADER,
    `APX-103,${d11},09:00,13:00,Lunch Break`,
    `APX-103,${d11},13:45,18:00,`,
    `APX-103,${d10},13:00,17:00,End of Shift`,
    `APX-103,${d10},09:30,12:30,`,
  ].join('\n');
}

async function kabirDays() {
  return AttendanceDay.find({
    orgId: oid(seed.apexOrgId),
    employeeId: oid(seed.employees.kabir),
    dateKey: { $in: [d10, d11] },
  })
    .sort({ dateKey: 1 })
    .lean();
}

async function revenueTotal(employeeKey: string, dateKey: string) {
  const rows = await RevenueEntry.find({
    orgId: oid(seed.apexOrgId),
    employeeId: oid(seed.employees[employeeKey]),
    dateKey,
  }).lean();
  return {
    count: rows.length,
    total: Math.round(rows.reduce((s, r) => s + r.amount, 0) * 100) / 100,
  };
}

describe('punch history import', () => {
  it('previews a clean file without writing anything', async () => {
    const res = await upload(HR, 'punches', { csv: kabirPunchCsv(), mode: 'preview' });
    expect(res.status).toBe(200);
    const { data } = await json(res);
    expect(data).toMatchObject({
      kind: 'punches',
      totalRows: 4,
      errors: [],
      heldBack: [],
      conflicts: [],
      ready: { employeeDays: 2, rows: 4 },
    });
    expect(await kabirDays()).toHaveLength(0);
    expect(await ImportLog.countDocuments({})).toBe(0);
  });

  it('commits sessions as correct UTC instants with recomputed totals and one log', async () => {
    const res = await upload(HR, 'punches', { csv: kabirPunchCsv(), mode: 'commit' });
    expect(res.status).toBe(200);
    const { data } = await json(res);
    expect(data).toMatchObject({
      savedEmployeeDays: 2,
      savedRows: 4,
      skippedEmployeeDays: 0,
      replacedEmployeeDays: 0,
    });

    const hr = await User.findOne({ email: HR }).lean();
    const [day11, day10] = await kabirDays(); // ascending: d11 is earlier

    // d11: 09:00-13:00 Lunch, 13:45-18:00 blank -> End of Shift
    expect(day11.dateKey).toBe(d11);
    expect(day11.sessions.map((s) => s.inAt.toISOString())).toEqual([
      `${d11}T03:30:00.000Z`,
      `${d11}T08:15:00.000Z`,
    ]);
    expect(day11.sessions.map((s) => s.outAt?.toISOString())).toEqual([
      `${d11}T07:30:00.000Z`,
      `${d11}T12:30:00.000Z`,
    ]);
    expect(day11.sessions.map((s) => s.breakReason)).toEqual(['Lunch Break', 'End of Shift']);
    expect(day11.sessions.map((s) => s.breakDurationSec)).toEqual([45 * 60, 0]);
    expect(day11.totalWorkedSec).toBe(4 * 3600 + 4.25 * 3600);
    expect(day11.totalUnavailableSec).toBe(45 * 60);
    expect(day11.dayStatus).toBe('CLOCKED_OUT');
    expect(day11.missingPunchFlag).toBe(false);
    for (const s of day11.sessions) {
      expect(s.source).toBe('IMPORT');
      expect(s.recordedByUserId?.toString()).toBe(hr!._id.toString());
      expect(typeof s.sessionId).toBe('string');
    }

    // d10: rows given out of order; sorted by punch in, blank non-last -> Quick Break
    expect(day10.sessions.map((s) => s.inAt.toISOString())).toEqual([
      `${d10}T04:00:00.000Z`,
      `${d10}T07:30:00.000Z`,
    ]);
    expect(day10.sessions.map((s) => s.breakReason)).toEqual(['Quick Break', 'End of Shift']);
    expect(day10.sessions[0].breakDurationSec).toBe(30 * 60);
    expect(day10.totalWorkedSec).toBe(3 * 3600 + 4 * 3600);

    const logs = await ImportLog.find({}).lean();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      kind: 'punches',
      totalRows: 4,
      savedRows: 4,
      savedEmployeeDays: 2,
      errorRows: 0,
      conflictCount: 0,
      conflictMode: null,
    });
    expect(logs[0].orgId.toString()).toBe(seed.apexOrgId);
    expect(logs[0].userId.toString()).toBe(hr!._id.toString());
    expect(logs[0].createdAt).toBeInstanceOf(Date);
  });

  it('re-upload: conflicts need a choice; skip keeps data; replace overwrites in place', async () => {
    expect((await upload(HR, 'punches', { csv: kabirPunchCsv(), mode: 'commit' })).status).toBe(200);
    const before = await kabirDays();

    const preview = await json(await upload(HR, 'punches', { csv: kabirPunchCsv(), mode: 'preview' }));
    expect(preview.data!.conflicts).toHaveLength(2);
    expect(preview.data!.conflicts).toEqual(
      expect.arrayContaining([
        { employeeCode: 'APX-103', employeeName: 'Kabir Verma', dateKey: d10 },
        { employeeCode: 'APX-103', employeeName: 'Kabir Verma', dateKey: d11 },
      ])
    );
    expect(preview.data!.ready).toEqual({ employeeDays: 2, rows: 4 });

    const noChoice = await upload(HR, 'punches', { csv: kabirPunchCsv(), mode: 'commit' });
    expect(noChoice.status).toBe(400);
    expect((await json(noChoice)).error?.code).toBe('CONFLICT_CHOICE_REQUIRED');
    expect(await ImportLog.countDocuments({})).toBe(1);

    const skip = await upload(HR, 'punches', {
      csv: kabirPunchCsv(),
      mode: 'commit',
      conflictMode: 'skip',
    });
    expect(skip.status).toBe(200);
    expect((await json(skip)).data).toMatchObject({
      savedRows: 0,
      savedEmployeeDays: 0,
      skippedEmployeeDays: 2,
      replacedEmployeeDays: 0,
    });
    const afterSkip = await kabirDays();
    expect(afterSkip.map((d) => d.sessions.map((s) => s.sessionId))).toEqual(
      before.map((d) => d.sessions.map((s) => s.sessionId))
    );
    expect(afterSkip.map((d) => d.updatedAt.getTime())).toEqual(
      before.map((d) => d.updatedAt.getTime())
    );

    const edited = [
      PUNCH_HEADER,
      `APX-103,${d11},10:00,14:00,`,
      `APX-103,${d10},08:00,11:00,Stepping Out`,
      `APX-103,${d10},11:30,19:00,`,
    ].join('\n');
    const replace = await upload(HR, 'punches', {
      csv: edited,
      mode: 'commit',
      conflictMode: 'replace',
    });
    expect(replace.status).toBe(200);
    expect((await json(replace)).data).toMatchObject({
      savedRows: 3,
      savedEmployeeDays: 2,
      skippedEmployeeDays: 0,
      replacedEmployeeDays: 2,
    });
    const [r11, r10] = await kabirDays();
    expect(r11._id.toString()).toBe(before[0]._id.toString());
    expect(r10._id.toString()).toBe(before[1]._id.toString());
    expect(r11.sessions.map((s) => [s.inAt.toISOString(), s.outAt?.toISOString()])).toEqual([
      [`${d11}T04:30:00.000Z`, `${d11}T08:30:00.000Z`],
    ]);
    expect(r11.totalWorkedSec).toBe(4 * 3600);
    expect(r10.sessions.map((s) => s.breakReason)).toEqual(['Stepping Out', 'End of Shift']);
    expect(r10.totalWorkedSec).toBe(3 * 3600 + 7.5 * 3600);
    expect(r10.totalUnavailableSec).toBe(30 * 60);

    const logs = await ImportLog.find({}).sort({ createdAt: 1 }).lean();
    expect(logs.map((l) => l.conflictMode)).toEqual([null, 'skip', 'replace']);
    expect(logs[2]).toMatchObject({ conflictCount: 2, savedRows: 3, savedEmployeeDays: 2 });
  });

  it('replace fixes a flagged missing-punch day in place and keeps correction logs', async () => {
    const missing = await AttendanceDay.findById(seed.missingDayId).lean();
    expect(missing!.missingPunchFlag).toBe(true);
    await AttendanceCorrectionLog.create({
      orgId: missing!.orgId,
      dayId: missing!._id,
      employeeId: missing!.employeeId,
      dateKey: missing!.dateKey,
      sessionId: missing!.sessions[0].sessionId,
      adminUserId: oid(seed.managerUserId),
      previousOutAt: null,
      newOutAt: new Date(),
      previousBreakReason: null,
      newBreakReason: 'End of Shift',
      note: 'earlier fix',
    });
    await AttendanceDay.updateOne({ _id: missing!._id }, { correctionNote: 'earlier fix' });
    const csv = [PUNCH_HEADER, `APX-103,${missing!.dateKey},09:15,17:15,`].join('\n');

    const preview = await json(await upload(HR, 'punches', { csv, mode: 'preview' }));
    expect(preview.data!.conflicts).toHaveLength(1);

    const res = await upload(HR, 'punches', { csv, mode: 'commit', conflictMode: 'replace' });
    expect(res.status).toBe(200);
    const after = await AttendanceDay.findById(seed.missingDayId).lean();
    expect(after!.missingPunchFlag).toBe(false);
    expect(after!.dayStatus).toBe('CLOCKED_OUT');
    expect(after!.correctionNote).toBeUndefined();
    expect(after!.sessions).toHaveLength(1);
    expect(after!.sessions[0].source).toBe('IMPORT');
    expect(after!.totalWorkedSec).toBe(8 * 3600);
    expect(await AttendanceCorrectionLog.countDocuments({ dayId: missing!._id })).toBe(1);
  });

  it('holds back a whole employee-day when any of its rows is bad', async () => {
    const csv = [
      PUNCH_HEADER,
      `APX-103,${d11},09:00,13:00,`, // row 2 good, but same day as row 3
      `APX-103,${d11},25:00,18:00,`, // row 3 bad time
      `APX-103,${d10},09:00,17:00,`, // row 4 clean day
      `APX-104,${d11},09:00,13:00,`, // row 5 overlaps row 6
      `APX-104,${d11},12:00,15:00,`, // row 6
    ].join('\n');
    const preview = await json(await upload(HR, 'punches', { csv, mode: 'preview' }));
    expect(preview.data!.errors).toEqual([
      { row: 3, message: 'Invalid time (use 24-hour HH:MM)' },
      { row: 6, message: 'Overlaps another session on the same day' },
    ]);
    expect(preview.data!.heldBack).toEqual(
      expect.arrayContaining([
        { employeeCode: 'APX-103', dateKey: d11 },
        { employeeCode: 'APX-104', dateKey: d11 },
      ])
    );
    expect(preview.data!.heldBack).toHaveLength(2);
    expect(preview.data!.ready).toEqual({ employeeDays: 1, rows: 1 });

    const commit = await upload(HR, 'punches', { csv, mode: 'commit' });
    expect(commit.status).toBe(200);
    expect((await json(commit)).data).toMatchObject({ savedEmployeeDays: 1, savedRows: 1 });
    const days = await kabirDays();
    expect(days.map((d) => d.dateKey)).toEqual([d10]);
    expect(
      await AttendanceDay.countDocuments({
        employeeId: oid(seed.employees.meera),
        dateKey: d11,
      })
    ).toBe(0);
    const log = await ImportLog.findOne({}).lean();
    expect(log).toMatchObject({ errorRows: 2, savedRows: 1, totalRows: 5 });
  });

  it('rejects a punch row dated today', async () => {
    const csv = [PUNCH_HEADER, `APX-103,${today},09:00,10:00,`].join('\n');
    const preview = await json(await upload(HR, 'punches', { csv, mode: 'preview' }));
    expect(preview.data!.errors).toEqual([
      { row: 2, message: 'Punch history must be before today' },
    ]);
    expect(preview.data!.ready).toEqual({ employeeDays: 0, rows: 0 });

    const commit = await upload(HR, 'punches', { csv, mode: 'commit' });
    expect(commit.status).toBe(400);
    expect((await json(commit)).error?.code).toBe('NOTHING_TO_SAVE');
    expect(await ImportLog.countDocuments({})).toBe(0);
  });
});

describe('revenue history import', () => {
  function revenueCsv() {
    return [
      REVENUE_HEADER,
      `APX-103,${d11},1000,Walk-in`,
      `APX-103,${d11},2500.50,"Repeat order, paid"`,
      `APX-104,${d10},700,`,
    ].join('\n');
  }

  it('accepts revenue dated today but not in the future', async () => {
    const csv = [
      REVENUE_HEADER,
      `APX-103,${today},1200,Today`,
      `APX-104,${addDaysToDateKey(today, 1)},50,Tomorrow`,
    ].join('\n');
    const preview = await json(await upload(HR, 'revenue', { csv, mode: 'preview' }));
    expect(preview.data!.errors).toEqual([
      { row: 3, message: 'Revenue cannot be added for a future date' },
    ]);
    const res = await upload(HR, 'revenue', { csv, mode: 'commit' });
    expect(res.status).toBe(200);
    expect(await revenueTotal('kabir', today)).toEqual({ count: 1, total: 1200 });
  });

  it('saves the optional time column', async () => {
    const csv = [
      'employee_code,date,time,amount,remark',
      `APX-103,${d11},14:35,900,Timed`,
      `APX-103,${d11},,100,Untimed`,
    ].join('\n');
    const res = await upload(HR, 'revenue', { csv, mode: 'commit' });
    expect(res.status).toBe(200);
    const saved = await RevenueEntry.find({ employeeId: oid(seed.employees.kabir), dateKey: d11 }).lean();
    expect(saved.find((e) => e.remark === 'Timed')!.time).toBe('14:35');
    expect(saved.find((e) => e.remark === 'Untimed')!.time).toBeNull();
  });

  it('re-uploading the same file never doubles revenue', async () => {
    const first = await upload(HR, 'revenue', { csv: revenueCsv(), mode: 'commit' });
    expect(first.status).toBe(200);
    expect((await json(first)).data).toMatchObject({ savedRows: 3, savedEmployeeDays: 2 });
    expect(await revenueTotal('kabir', d11)).toEqual({ count: 2, total: 3500.5 });
    expect(await revenueTotal('meera', d10)).toEqual({ count: 1, total: 700 });
    const saved = await RevenueEntry.find({ dateKey: { $in: [d10, d11] } }).lean();
    const hr = await User.findOne({ email: HR }).lean();
    for (const e of saved) {
      expect(e.source).toBe('IMPORT');
      expect(e.createdByUserId.toString()).toBe(hr!._id.toString());
      expect(e.updatedByUserId.toString()).toBe(hr!._id.toString());
    }
    expect(saved.find((e) => e.amount === 2500.5)?.remark).toBe('Repeat order, paid');

    const preview = await json(await upload(HR, 'revenue', { csv: revenueCsv(), mode: 'preview' }));
    expect(preview.data!.conflicts).toHaveLength(2);
    expect(preview.data!.conflicts).toEqual(
      expect.arrayContaining([
        { employeeCode: 'APX-103', employeeName: 'Kabir Verma', dateKey: d11 },
        { employeeCode: 'APX-104', employeeName: expect.any(String), dateKey: d10 },
      ])
    );

    const noChoice = await upload(HR, 'revenue', { csv: revenueCsv(), mode: 'commit' });
    expect(noChoice.status).toBe(400);
    expect((await json(noChoice)).error?.code).toBe('CONFLICT_CHOICE_REQUIRED');

    const skip = await upload(HR, 'revenue', {
      csv: revenueCsv(),
      mode: 'commit',
      conflictMode: 'skip',
    });
    expect(skip.status).toBe(200);
    expect((await json(skip)).data).toMatchObject({ savedRows: 0, skippedEmployeeDays: 2 });
    expect(await revenueTotal('kabir', d11)).toEqual({ count: 2, total: 3500.5 });
    expect(await revenueTotal('meera', d10)).toEqual({ count: 1, total: 700 });

    // A manual entry added meanwhile is replaced too: the file is the truth for that day.
    await RevenueEntry.create({
      orgId: oid(seed.apexOrgId),
      employeeId: oid(seed.employees.kabir),
      dateKey: d11,
      amount: 999,
      remark: 'manual',
      createdByUserId: oid(seed.managerUserId),
      updatedByUserId: oid(seed.managerUserId),
      source: 'MANUAL',
    });
    const replace = await upload(HR, 'revenue', {
      csv: revenueCsv(),
      mode: 'commit',
      conflictMode: 'replace',
    });
    expect(replace.status).toBe(200);
    expect((await json(replace)).data).toMatchObject({
      savedRows: 3,
      savedEmployeeDays: 2,
      replacedEmployeeDays: 2,
    });
    expect(await revenueTotal('kabir', d11)).toEqual({ count: 2, total: 3500.5 });
    expect(await revenueTotal('meera', d10)).toEqual({ count: 1, total: 700 });
    expect(await ImportLog.countDocuments({ kind: 'revenue' })).toBe(3);
  });

  it('a manager only reaches their own people; others read as unknown codes', async () => {
    const csv = [
      REVENUE_HEADER,
      `APX-101,${d10},400,`,
      `APX-103,${d10},300,`,
      `APX-999,${d10},200,`,
      `VLC-201,${d10},100,`,
    ].join('\n');
    const preview = await json(await upload(MANAGER, 'revenue', { csv, mode: 'preview' }));
    expect(preview.data!.errors).toEqual([
      { row: 3, message: 'Unknown employee code' },
      { row: 4, message: 'Unknown employee code' },
      { row: 5, message: 'Unknown employee code' },
    ]);
    expect(preview.data!.ready).toEqual({ employeeDays: 1, rows: 1 });

    const res = await upload(MANAGER, 'revenue', { csv, mode: 'commit' });
    expect(res.status).toBe(200);
    expect(await revenueTotal('aarav', d10)).toEqual({ count: 1, total: 400 });
    expect(await revenueTotal('kabir', d10)).toEqual({ count: 0, total: 0 });
  });

  it('matches codes case-insensitively with spaces and accepts inactive employees', async () => {
    await EmployeeProfile.updateOne({ _id: oid(seed.employees.meera) }, { isActive: false });
    const csv = [
      REVENUE_HEADER,
      `" apx-101 ",${d10},400,`,
      `apx-104,${d10},250,`,
    ].join('\n');
    const res = await upload(HR, 'revenue', { csv, mode: 'commit' });
    expect(res.status).toBe(200);
    const { data } = await json(res);
    expect(data!.preview.errors).toEqual([]);
    expect(await revenueTotal('aarav', d10)).toEqual({ count: 1, total: 400 });
    expect(await revenueTotal('meera', d10)).toEqual({ count: 1, total: 250 });
  });
});

describe('import API guards', () => {
  const tiny = () => [REVENUE_HEADER, `APX-101,${d10},10,`].join('\n');

  it('blocks punch operators and employees', async () => {
    expect((await upload(DESK, 'revenue', { csv: tiny(), mode: 'preview' })).status).toBe(403);
    expect((await upload(DESK, 'punches', { csv: tiny(), mode: 'preview' })).status).toBe(403);
    expect((await upload(EMPLOYEE, 'revenue', { csv: tiny(), mode: 'preview' })).status).toBe(403);
  });

  it('404s an unknown kind', async () => {
    const res = await upload(HR, 'salary', { csv: tiny(), mode: 'preview' });
    expect(res.status).toBe(404);
  });

  it('rejects too many rows, too large a file, bad header and bad body', async () => {
    const rows = Array.from({ length: 5001 }, () => `APX-101,${d10},10,`);
    const many = await upload(HR, 'revenue', {
      csv: [REVENUE_HEADER, ...rows].join('\n'),
      mode: 'preview',
    });
    expect(many.status).toBe(400);
    expect((await json(many)).error?.code).toBe('TOO_MANY_ROWS');

    const exactly = await upload(HR, 'revenue', {
      csv: [REVENUE_HEADER, ...rows.slice(1)].join('\n'),
      mode: 'preview',
    });
    expect(exactly.status).toBe(200);

    const big = await upload(HR, 'revenue', {
      csv: REVENUE_HEADER + '\n' + 'x'.repeat(1_000_001),
      mode: 'preview',
    });
    expect(big.status).toBe(413);
    expect((await json(big)).error?.code).toBe('FILE_TOO_LARGE');

    const header = await upload(HR, 'revenue', {
      csv: 'code,date,amount\nAPX-101,2026-01-01,5',
      mode: 'preview',
    });
    expect(header.status).toBe(400);
    expect((await json(header)).error?.code).toBe('BAD_HEADER');

    const badMode = await upload(HR, 'revenue', { csv: tiny(), mode: 'save' });
    expect(badMode.status).toBe(400);
    const badChoice = await upload(HR, 'revenue', {
      csv: tiny(),
      mode: 'commit',
      conflictMode: 'merge',
    });
    expect(badChoice.status).toBe(400);
    expect(await RevenueEntry.countDocuments({ dateKey: d10 })).toBe(0);
  });
});
