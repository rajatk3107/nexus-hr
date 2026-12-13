import type { BreakReason } from '@/models/AttendanceDay';
import { breakReasonEnum } from '@/lib/validators/attendance';
import {
  isValidDateKey,
  revenueAmountSchema,
  revenueRemarkSchema,
} from '@/lib/validators/revenue';

// Client-safe: no DB, no node imports. Format validation only; today/future
// checks and employee lookup belong to the import service.

export type ImportKind = 'punches' | 'revenue';
/** `row` is the file line number: header is row 1; blank lines dropped by parseCsv are not counted. */
export interface RowError {
  row: number;
  message: string;
}
export interface PunchRow {
  row: number;
  employeeCode: string;
  dateKey: string;
  punchIn: string;
  punchOut: string;
  breakReason: Exclude<BreakReason, null> | null;
}
export interface RevenueRow {
  row: number;
  employeeCode: string;
  dateKey: string;
  /** 'HH:MM' when the optional time column is filled, else null. */
  time: string | null;
  amount: number;
  remark: string;
}

const PUNCH_COLUMNS = ['employee_code', 'date', 'punch_in', 'punch_out'] as const;
const PUNCH_OPTIONAL = ['break_reason'] as const;
const REVENUE_COLUMNS = ['employee_code', 'date', 'amount'] as const;
const REVENUE_OPTIONAL = ['remark', 'time'] as const;

/** Map column name -> index, or return the first missing column name. */
function mapHeader(
  table: string[][],
  required: readonly string[],
  optional: readonly string[] = [],
): { index: Record<string, number> } | { headerError: string } {
  if (table.length === 0) return { headerError: 'File is empty' };
  const names = table[0].map((c) => c.trim().toLowerCase());
  const index: Record<string, number> = {};
  for (const col of required) {
    const i = names.indexOf(col);
    if (i === -1) return { headerError: `Missing column: ${col}` };
    index[col] = i;
  }
  for (const col of optional) {
    const i = names.indexOf(col);
    if (i !== -1) index[col] = i;
  }
  return { index };
}

function normaliseTime(value: string): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

function matchBreakReason(value: string): Exclude<BreakReason, null> | undefined {
  const lower = value.toLowerCase();
  return breakReasonEnum.options.find((o) => o.toLowerCase() === lower);
}

export function readPunchRows(table: string[][]): {
  rows: PunchRow[];
  errors: RowError[];
  headerError?: string;
} {
  const header = mapHeader(table, PUNCH_COLUMNS, PUNCH_OPTIONAL);
  if ('headerError' in header) return { rows: [], errors: [], headerError: header.headerError };
  const ix = header.index;
  const rows: PunchRow[] = [];
  const errors: RowError[] = [];

  for (let r = 1; r < table.length; r++) {
    const cells = table[r];
    const row = r + 1;
    const get = (col: string) => (ix[col] === undefined ? '' : (cells[ix[col]] ?? '')).trim();
    const fail = (message: string) => errors.push({ row, message });

    const employeeCode = get('employee_code').toUpperCase();
    if (!employeeCode) { fail('Employee code is required'); continue; }
    const dateKey = get('date');
    if (!isValidDateKey(dateKey)) { fail('Invalid date (use YYYY-MM-DD)'); continue; }
    const punchIn = normaliseTime(get('punch_in'));
    const punchOut = normaliseTime(get('punch_out'));
    if (!punchIn || !punchOut) { fail('Invalid time (use 24-hour HH:MM)'); continue; }
    if (punchOut <= punchIn) { fail('Punch out must be after punch in'); continue; }
    const rawReason = get('break_reason');
    let breakReason: PunchRow['breakReason'] = null;
    if (rawReason) {
      const matched = matchBreakReason(rawReason);
      if (!matched) { fail('Unknown break reason'); continue; }
      breakReason = matched;
    }
    rows.push({ row, employeeCode, dateKey, punchIn, punchOut, breakReason });
  }
  return { rows, errors };
}

export function readRevenueRows(table: string[][]): {
  rows: RevenueRow[];
  errors: RowError[];
  headerError?: string;
} {
  const header = mapHeader(table, REVENUE_COLUMNS, REVENUE_OPTIONAL);
  if ('headerError' in header) return { rows: [], errors: [], headerError: header.headerError };
  const ix = header.index;
  const rows: RevenueRow[] = [];
  const errors: RowError[] = [];

  for (let r = 1; r < table.length; r++) {
    const cells = table[r];
    const row = r + 1;
    const get = (col: string) => (ix[col] === undefined ? '' : (cells[ix[col]] ?? '')).trim();
    const fail = (message: string) => errors.push({ row, message });

    const employeeCode = get('employee_code').toUpperCase();
    if (!employeeCode) { fail('Employee code is required'); continue; }
    const dateKey = get('date');
    if (!isValidDateKey(dateKey)) { fail('Invalid date (use YYYY-MM-DD)'); continue; }

    const rawAmount = get('amount');
    if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(rawAmount)) { fail('Amount must be a number'); continue; }
    const parsedAmount = revenueAmountSchema.safeParse(Number(rawAmount));
    if (!parsedAmount.success) { fail(parsedAmount.error.issues[0].message); continue; }

    const rawTime = get('time');
    const time = rawTime ? normaliseTime(rawTime) : null;
    if (rawTime && !time) { fail('Invalid time (use 24-hour HH:MM)'); continue; }

    const remark = get('remark');
    const parsedRemark = revenueRemarkSchema.safeParse(remark);
    if (!parsedRemark.success) { fail(parsedRemark.error.issues[0].message); continue; }

    rows.push({ row, employeeCode, dateKey, time, amount: parsedAmount.data, remark });
  }
  return { rows, errors };
}

/** Overlapping sessions within one (code, date); the later-starting row is reported. */
export function findOverlaps(rows: PunchRow[]): RowError[] {
  const groups = new Map<string, PunchRow[]>();
  for (const r of rows) {
    const key = `${r.employeeCode.toUpperCase()}|${r.dateKey}`;
    const list = groups.get(key);
    if (list) list.push(r);
    else groups.set(key, [r]);
  }
  const errors: RowError[] = [];
  for (const list of groups.values()) {
    const sorted = [...list].sort(
      (a, b) => a.punchIn.localeCompare(b.punchIn) || a.row - b.row,
    );
    let maxOut = '';
    for (const r of sorted) {
      if (maxOut && r.punchIn < maxOut) {
        errors.push({ row: r.row, message: 'Overlaps another session on the same day' });
      }
      if (r.punchOut > maxOut) maxOut = r.punchOut;
    }
  }
  return errors.sort((a, b) => a.row - b.row);
}
