import { Types } from 'mongoose';
import { HttpError } from '@/lib/api-response';
import type { OrgAuthContext } from '@/lib/auth/rbac';
import { employeeScopeFilter } from '@/lib/auth/scope';
import { connectDB } from '@/lib/db';
import { calculateTotalWorkedSec, getDateKeyInTimezone } from '@/lib/domain/attendance';
import {
  AttendanceDay,
  EmployeeProfile,
  type IAttendanceDay,
  type IEmployeeProfile,
  type IOrganization,
} from '@/models';
import {
  listRevenueForEmployeeDay,
  sumRevenueByEmployee,
  type RevenueEntryDTO,
} from './revenue.service';
import { toSessionData } from './attendance.service';
import { isValidDateKey } from '@/lib/validators/revenue';

export type DayHistoryStatus =
  | 'PRESENT'
  | 'WORKING'
  | 'ABSENT'
  | 'LEAVE'
  | 'MISSING_PUNCH_OUT';

export interface DayHistoryRow {
  employeeId: string;
  code: string;
  name: string;
  department: string;
  avatarInitials: string;
  avatarColor: string;
  dayId: string | null;
  status: DayHistoryStatus;
  firstInAt: string | null;
  lastOutAt: string | null;
  workedSec: number;
  punchCount: number;
  revenueTotal: number;
  revenueCount: number;
  sessions: Array<{
    sessionId: string;
    inAt: string;
    outAt: string | null;
    breakReason: string | null;
    source?: string;
    operatorName?: string | null;
  }>;
}

export interface DayHistory {
  dateKey: string;
  totals: {
    activeEmployees: number;
    present: number;
    workedSec: number;
    revenue: number;
  };
  rows: DayHistoryRow[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

type RowEmployee = Pick<
  IEmployeeProfile,
  'code' | 'name' | 'department' | 'avatarInitials' | 'avatarColor'
> & { _id: Types.ObjectId };

type RowDay = Pick<IAttendanceDay, 'sessions' | 'dayStatus' | 'missingPunchFlag'> & {
  _id: Types.ObjectId;
};

/** One employee's figures for one date. Open sessions count live only for today. */
function buildDayRow(
  emp: RowEmployee,
  day: RowDay | undefined,
  rev: { total: number; count: number },
  isToday: boolean,
  now: Date
): DayHistoryRow {
  const sessions = day?.sessions ?? [];
  const countable = isToday ? sessions : sessions.filter((s) => s.outAt);
  const worked = calculateTotalWorkedSec(toSessionData(countable), now);

  let status: DayHistoryStatus;
  if (!day || sessions.length === 0) {
    status = day?.dayStatus === 'LEAVE' ? 'LEAVE' : 'ABSENT';
  } else if (day.missingPunchFlag || (!isToday && sessions.some((s) => !s.outAt))) {
    status = 'MISSING_PUNCH_OUT';
  } else if (sessions.some((s) => !s.outAt)) {
    status = 'WORKING';
  } else {
    status = 'PRESENT';
  }

  const last = sessions[sessions.length - 1];
  return {
    employeeId: emp._id.toString(),
    code: emp.code,
    name: emp.name,
    department: emp.department,
    avatarInitials: emp.avatarInitials,
    avatarColor: emp.avatarColor,
    dayId: day ? day._id.toString() : null,
    status,
    firstInAt: sessions.length ? new Date(sessions[0].inAt).toISOString() : null,
    lastOutAt: last?.outAt ? new Date(last.outAt).toISOString() : null,
    workedSec: worked,
    punchCount: sessions.length,
    revenueTotal: rev.total,
    revenueCount: rev.count,
    sessions: sessions.map((s) => ({
      sessionId: s.sessionId,
      inAt: new Date(s.inAt).toISOString(),
      outAt: s.outAt ? new Date(s.outAt).toISOString() : null,
      breakReason: s.breakReason ?? null,
      source: s.source ?? 'SELF',
      operatorName: s.operatorName ?? null,
    })),
  };
}

function assertHistoryDate(timezone: string, dateKey: string, now: Date) {
  if (!isValidDateKey(dateKey)) {
    throw new HttpError(400, 'date must be in YYYY-MM-DD format', 'INVALID_DATE');
  }
  if (dateKey > getDateKeyInTimezone(timezone, now)) {
    throw new HttpError(400, 'Day history is not available for a future date', 'FUTURE_DATE');
  }
}

export async function getDayHistory(
  ctx: OrgAuthContext,
  dateKey: string,
  now: Date = new Date()
): Promise<DayHistory> {
  assertHistoryDate(ctx.org.timezone, dateKey, now);
  await connectDB();
  const orgId = ctx.org._id.toString();
  // Open sessions only count live for today; on past dates they contribute 0.
  const isToday = dateKey === getDateKeyInTimezone(ctx.org.timezone, now);

  // Totals cover every in-scope employee (active or not); rows only active ones.
  const employees = await EmployeeProfile.find(employeeScopeFilter(ctx))
    .select('code name department avatarInitials avatarColor isActive')
    .lean();
  const ids: Types.ObjectId[] = employees.map((e) => e._id);

  const [days, revenue] = await Promise.all([
    AttendanceDay.find({
      orgId: new Types.ObjectId(orgId),
      dateKey,
      employeeId: { $in: ids },
    }).lean(),
    sumRevenueByEmployee(orgId, dateKey, ids),
  ]);
  const dayByEmployee = new Map(days.map((d) => [d.employeeId.toString(), d]));

  const rows: DayHistoryRow[] = [];
  let workedSec = 0;
  let revenueTotal = 0;
  let present = 0;

  for (const emp of employees) {
    const id = emp._id.toString();
    const row = buildDayRow(
      emp,
      dayByEmployee.get(id),
      revenue.get(id) ?? { total: 0, count: 0 },
      isToday,
      now
    );
    workedSec += row.workedSec;
    revenueTotal += row.revenueTotal;
    if (!emp.isActive) continue;
    if (row.punchCount > 0) present += 1;
    rows.push(row);
  }

  rows.sort((a, b) => a.code.localeCompare(b.code));
  return {
    dateKey,
    totals: {
      activeEmployees: rows.length,
      present,
      workedSec,
      revenue: round2(revenueTotal),
    },
    rows,
  };
}

export interface EmployeeDay {
  dateKey: string;
  row: DayHistoryRow;
  entries: RevenueEntryDTO[];
}

/**
 * One employee's punches, hours and revenue entries for one date. Callers
 * must have already checked that the employee is visible to them.
 */
export async function getEmployeeDay(
  org: IOrganization,
  employee: RowEmployee,
  dateKey: string,
  now: Date = new Date()
): Promise<EmployeeDay> {
  assertHistoryDate(org.timezone, dateKey, now);
  await connectDB();
  const orgId = org._id.toString();
  const isToday = dateKey === getDateKeyInTimezone(org.timezone, now);
  const [day, entries] = await Promise.all([
    AttendanceDay.findOne({
      orgId: new Types.ObjectId(orgId),
      employeeId: employee._id,
      dateKey,
    }).lean(),
    listRevenueForEmployeeDay(orgId, employee._id, dateKey),
  ]);
  const rev = {
    total: round2(entries.reduce((sum, e) => sum + e.amount, 0)),
    count: entries.length,
  };
  return {
    dateKey,
    row: buildDayRow(employee, day ?? undefined, rev, isToday, now),
    entries,
  };
}
