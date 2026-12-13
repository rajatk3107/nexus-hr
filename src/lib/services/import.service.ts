import { Types } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { HttpError } from '@/lib/api-response';
import type { OrgAuthContext } from '@/lib/auth/rbac';
import { employeeScopeFilter } from '@/lib/auth/scope';
import { connectDB } from '@/lib/db';
import {
  getDateKeyInTimezone,
  recomputeDayTotals,
  zonedDateTimeToUtc,
  type SessionData,
} from '@/lib/domain/attendance';
import { parseCsv } from '@/lib/imports/csv-parse';
import {
  findOverlaps,
  readPunchRows,
  readRevenueRows,
  type ImportKind,
  type PunchRow,
  type RevenueRow,
  type RowError,
} from '@/lib/imports/history-rows';
import { isValidDateKey } from '@/lib/validators/revenue';
import { AttendanceDay, EmployeeProfile, ImportLog, RevenueEntry } from '@/models';

export const MAX_CSV_CHARS = 1_000_000;
export const MAX_DATA_ROWS = 5_000;

export type ConflictMode = 'skip' | 'replace';

export interface ImportPreview {
  kind: ImportKind;
  totalRows: number;
  /** Format errors, unknown/out-of-scope codes ("Unknown employee code"), date rules, overlaps. */
  errors: RowError[];
  /** Employee-days with at least one bad row; none of their rows are saved. */
  heldBack: Array<{ employeeCode: string; dateKey: string }>;
  /** Ready employee-days that already have data of this kind. */
  conflicts: Array<{ employeeCode: string; employeeName: string; dateKey: string }>;
  /** Valid employee-days (conflicting ones included). */
  ready: { employeeDays: number; rows: number };
}

export interface ImportResult {
  preview: ImportPreview;
  savedEmployeeDays: number;
  savedRows: number;
  skippedEmployeeDays: number;
  replacedEmployeeDays: number;
}

type BaseRow = { row: number; employeeCode: string; dateKey: string };

interface ReadyDay<R extends BaseRow> {
  employeeId: Types.ObjectId;
  employeeCode: string;
  employeeName: string;
  dateKey: string;
  rows: R[];
  conflict: boolean;
  /** Punches only: the existing day doc (any session count) to update in place. */
  existing?: { _id: Types.ObjectId; version: number | undefined };
}

interface Analysis<R extends BaseRow> {
  preview: ImportPreview;
  days: ReadyDay<R>[];
}

const dayKey = (code: string, dateKey: string) => `${code}|${dateKey}`;
const dbKey = (employeeId: Types.ObjectId, dateKey: string) =>
  `${employeeId.toString()}|${dateKey}`;

/** Employee-day key of a raw table row, read from its cells (for rows that failed format checks). */
function rawRowKeyReader(table: string[][]): (row: number) => { code: string; dateKey: string } {
  const names = table[0].map((c) => c.trim().toLowerCase());
  const codeIx = names.indexOf('employee_code');
  const dateIx = names.indexOf('date');
  return (row) => {
    const cells = table[row - 1] ?? [];
    return {
      code: (cells[codeIx] ?? '').trim().toUpperCase(),
      dateKey: (cells[dateIx] ?? '').trim(),
    };
  };
}

async function analyse<R extends BaseRow>(
  ctx: OrgAuthContext,
  kind: ImportKind,
  csv: string,
  now: Date
): Promise<Analysis<R>> {
  if (csv.length > MAX_CSV_CHARS) {
    throw new HttpError(413, 'File is too large (limit is 1 MB)', 'FILE_TOO_LARGE');
  }
  const table = parseCsv(csv);
  const totalRows = Math.max(0, table.length - 1);
  if (totalRows > MAX_DATA_ROWS) {
    throw new HttpError(400, 'File has more than 5,000 rows', 'TOO_MANY_ROWS');
  }
  const read =
    kind === 'punches' ? readPunchRows(table) : readRevenueRows(table);
  if (read.headerError) {
    throw new HttpError(400, read.headerError, 'BAD_HEADER');
  }
  const rows = read.rows as unknown as R[];
  const errors: RowError[] = [...read.errors];
  const badKeys = new Map<string, { employeeCode: string; dateKey: string }>();
  const markBad = (code: string, dateKey: string) => {
    if (code && isValidDateKey(dateKey)) {
      badKeys.set(dayKey(code, dateKey), { employeeCode: code, dateKey });
    }
  };
  const rawKey = rawRowKeyReader(table);
  for (const e of read.errors) {
    const k = rawKey(e.row);
    markBad(k.code, k.dateKey);
  }

  await connectDB();
  // Active and inactive (imports are history), limited to the caller's scope.
  const employees = await EmployeeProfile.find(employeeScopeFilter(ctx))
    .select('_id code name')
    .lean();
  const byCode = new Map<string, { _id: Types.ObjectId; code: string; name: string }>();
  const ambiguous = new Set<string>();
  for (const emp of employees) {
    const norm = emp.code.trim().toUpperCase();
    if (byCode.has(norm)) ambiguous.add(norm);
    byCode.set(norm, { _id: emp._id, code: emp.code, name: emp.name });
  }
  for (const code of ambiguous) byCode.delete(code);

  const today = getDateKeyInTimezone(ctx.org.timezone, now);
  const candidates: R[] = [];
  for (const r of rows) {
    const fail = (message: string) => {
      errors.push({ row: r.row, message });
      markBad(r.employeeCode, r.dateKey);
    };
    if (!byCode.has(r.employeeCode)) { fail('Unknown employee code'); continue; }
    if (kind === 'punches' && r.dateKey >= today) {
      fail('Punch history must be before today');
      continue;
    }
    if (kind === 'revenue' && r.dateKey > today) {
      fail('Revenue cannot be added for a future date');
      continue;
    }
    candidates.push(r);
  }

  let accepted = candidates;
  if (kind === 'punches') {
    const overlaps = findOverlaps(candidates as unknown as PunchRow[]);
    const overlapRows = new Set(overlaps.map((o) => o.row));
    errors.push(...overlaps);
    for (const r of candidates) {
      if (overlapRows.has(r.row)) markBad(r.employeeCode, r.dateKey);
    }
    accepted = candidates.filter((r) => !overlapRows.has(r.row));
  }
  errors.sort((a, b) => a.row - b.row);

  const groups = new Map<string, ReadyDay<R>>();
  for (const r of accepted) {
    const key = dayKey(r.employeeCode, r.dateKey);
    if (badKeys.has(key)) continue;
    let day = groups.get(key);
    if (!day) {
      const emp = byCode.get(r.employeeCode)!;
      day = {
        employeeId: emp._id,
        employeeCode: emp.code,
        employeeName: emp.name,
        dateKey: r.dateKey,
        rows: [],
        conflict: false,
      };
      groups.set(key, day);
    }
    day.rows.push(r);
  }
  const days = [...groups.values()].sort(
    (a, b) => a.dateKey.localeCompare(b.dateKey) || a.employeeCode.localeCompare(b.employeeCode)
  );

  await markConflicts(ctx, kind, days);

  const heldBack = [...badKeys.values()].sort(
    (a, b) => a.dateKey.localeCompare(b.dateKey) || a.employeeCode.localeCompare(b.employeeCode)
  );
  return {
    days,
    preview: {
      kind,
      totalRows,
      errors,
      heldBack,
      conflicts: days
        .filter((d) => d.conflict)
        .map((d) => ({
          employeeCode: d.employeeCode,
          employeeName: d.employeeName,
          dateKey: d.dateKey,
        })),
      ready: {
        employeeDays: days.length,
        rows: days.reduce((n, d) => n + d.rows.length, 0),
      },
    },
  };
}

/** Conflict = the employee-day already has ≥1 session (punches) / ≥1 entry (revenue). */
async function markConflicts<R extends BaseRow>(
  ctx: OrgAuthContext,
  kind: ImportKind,
  days: ReadyDay<R>[]
): Promise<void> {
  if (days.length === 0) return;
  const orgId = new Types.ObjectId(ctx.org._id.toString());
  const filter = {
    orgId,
    employeeId: { $in: days.map((d) => d.employeeId) },
    dateKey: { $in: [...new Set(days.map((d) => d.dateKey))] },
  };
  const index = new Map(days.map((d) => [dbKey(d.employeeId, d.dateKey), d]));

  if (kind === 'punches') {
    const existing = await AttendanceDay.find(filter)
      .select({ employeeId: 1, dateKey: 1, __v: 1, 'sessions.sessionId': 1 })
      .lean();
    for (const doc of existing) {
      const day = index.get(dbKey(doc.employeeId, doc.dateKey));
      if (!day) continue;
      day.existing = {
        _id: doc._id,
        version: (doc as unknown as { __v?: number }).__v,
      };
      day.conflict = (doc.sessions?.length ?? 0) > 0;
    }
  } else {
    const existing = await RevenueEntry.aggregate<{
      _id: { employeeId: Types.ObjectId; dateKey: string };
    }>([
      { $match: filter },
      { $group: { _id: { employeeId: '$employeeId', dateKey: '$dateKey' } } },
    ]);
    for (const g of existing) {
      const day = index.get(dbKey(g._id.employeeId, g._id.dateKey));
      if (day) day.conflict = true;
    }
  }
}

export async function previewImport(
  ctx: OrgAuthContext,
  kind: ImportKind,
  csv: string,
  now: Date = new Date()
): Promise<ImportPreview> {
  return (await analyse(ctx, kind, csv, now)).preview;
}

function buildSessions(rows: PunchRow[], timeZone: string, userId: Types.ObjectId) {
  const sorted = [...rows].sort((a, b) => a.punchIn.localeCompare(b.punchIn));
  const sessions: SessionData[] = sorted.map((r, i) => ({
    sessionId: uuidv4(),
    inAt: zonedDateTimeToUtc(r.dateKey, r.punchIn, timeZone),
    outAt: zonedDateTimeToUtc(r.dateKey, r.punchOut, timeZone),
    workedSec: 0,
    breakReason:
      r.breakReason ?? (i === sorted.length - 1 ? 'End of Shift' : 'Quick Break'),
    breakDurationSec: 0,
  }));
  // Fills workedSec and breakDurationSec (next inAt − outAt) on each session.
  const totals = recomputeDayTotals(sessions);
  return {
    sessions: sessions.map((s) => ({
      ...s,
      source: 'IMPORT' as const,
      recordedByUserId: userId,
    })),
    totalWorkedSec: totals.totalWorkedSec,
    totalUnavailableSec: totals.totalUnavailableSec,
    dayStatus: 'CLOCKED_OUT' as const,
    missingPunchFlag: false,
  };
}

const concurrentChange = () =>
  new HttpError(
    409,
    'Some of these days changed while saving. Upload the file again to review.',
    'CONCURRENT_UPDATE'
  );

async function writePunchDays(
  ctx: OrgAuthContext,
  days: ReadyDay<PunchRow>[]
): Promise<void> {
  const orgId = new Types.ObjectId(ctx.org._id.toString());
  const userId = new Types.ObjectId(ctx.auth.userId);
  const updates = [];
  const inserts = [];
  for (const day of days) {
    const fields = buildSessions(day.rows, ctx.org.timezone, userId);
    if (day.existing) {
      // Version-guarded overwrite in place: keeps _id (and correction logs);
      // a day changed since analysis is not matched and fails the import.
      updates.push({
        updateOne: {
          filter: {
            _id: day.existing._id,
            orgId,
            __v: day.existing.version ?? { $exists: false },
          },
          update: {
            $set: fields,
            $unset: { correctionNote: 1 },
            $inc: { __v: 1 },
          },
        },
      });
    } else {
      inserts.push({ orgId, employeeId: day.employeeId, dateKey: day.dateKey, ...fields });
    }
  }
  if (updates.length > 0) {
    const res = await AttendanceDay.bulkWrite(updates, { ordered: true });
    if (res.matchedCount !== updates.length) throw concurrentChange();
  }
  if (inserts.length > 0) {
    try {
      await AttendanceDay.insertMany(inserts, { ordered: true });
    } catch (e) {
      // A day created since analysis (unique orgId+employeeId+dateKey).
      if ((e as { code?: number }).code === 11000) throw concurrentChange();
      throw e;
    }
  }
}

async function writeRevenueDays(
  ctx: OrgAuthContext,
  days: ReadyDay<RevenueRow>[]
): Promise<void> {
  const orgId = new Types.ObjectId(ctx.org._id.toString());
  const userId = new Types.ObjectId(ctx.auth.userId);
  const replaced = days.filter((d) => d.conflict);
  if (replaced.length > 0) {
    await RevenueEntry.deleteMany({
      orgId,
      $or: replaced.map((d) => ({ employeeId: d.employeeId, dateKey: d.dateKey })),
    });
  }
  const docs = days.flatMap((d) =>
    d.rows.map((r) => ({
      orgId,
      employeeId: d.employeeId,
      dateKey: d.dateKey,
      time: r.time,
      amount: r.amount,
      remark: r.remark,
      createdByUserId: userId,
      updatedByUserId: userId,
      source: 'IMPORT' as const,
    }))
  );
  if (docs.length > 0) await RevenueEntry.insertMany(docs, { ordered: true });
}

export async function commitImport(
  ctx: OrgAuthContext,
  kind: ImportKind,
  csv: string,
  conflictMode: ConflictMode | undefined,
  now: Date = new Date()
): Promise<ImportResult> {
  // Never trust an earlier preview: validate and detect conflicts again.
  const analysis = await analyse<PunchRow | RevenueRow>(ctx, kind, csv, now);
  const { preview } = analysis;
  if (preview.ready.employeeDays === 0) {
    throw new HttpError(400, 'There are no valid rows to save', 'NOTHING_TO_SAVE');
  }
  const conflictCount = preview.conflicts.length;
  if (conflictCount > 0 && !conflictMode) {
    throw new HttpError(
      400,
      'Some employee-days already have data. Choose to skip or replace them.',
      'CONFLICT_CHOICE_REQUIRED',
      { conflicts: conflictCount }
    );
  }

  const toWrite = analysis.days.filter((d) => !d.conflict || conflictMode === 'replace');
  if (kind === 'punches') {
    await writePunchDays(ctx, toWrite as ReadyDay<PunchRow>[]);
  } else {
    await writeRevenueDays(ctx, toWrite as ReadyDay<RevenueRow>[]);
  }

  const savedRows = toWrite.reduce((n, d) => n + d.rows.length, 0);
  const appliedMode = conflictCount > 0 ? conflictMode! : null;
  await ImportLog.create({
    orgId: ctx.org._id,
    userId: new Types.ObjectId(ctx.auth.userId),
    kind,
    totalRows: preview.totalRows,
    savedRows,
    savedEmployeeDays: toWrite.length,
    errorRows: new Set(preview.errors.map((e) => e.row)).size,
    conflictCount,
    conflictMode: appliedMode,
  });

  return {
    preview,
    savedEmployeeDays: toWrite.length,
    savedRows,
    skippedEmployeeDays: appliedMode === 'skip' ? conflictCount : 0,
    replacedEmployeeDays: appliedMode === 'replace' ? conflictCount : 0,
  };
}
