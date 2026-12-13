import { Types } from 'mongoose';
import { HttpError } from '@/lib/api-response';
import type { OrgAuthContext } from '@/lib/auth/rbac';
import { employeeScopeFilter } from '@/lib/auth/scope';
import { connectDB } from '@/lib/db';
import { calculateTotalWorkedSec, getDateKeyInTimezone } from '@/lib/domain/attendance';
import { AttendanceDay, EmployeeProfile } from '@/models';
import { sumRevenueByEmployee } from './revenue.service';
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

export async function getDayHistory(
  ctx: OrgAuthContext,
  dateKey: string,
  now: Date = new Date()
): Promise<DayHistory> {
  if (!isValidDateKey(dateKey)) {
    throw new HttpError(400, 'date must be in YYYY-MM-DD format', 'INVALID_DATE');
  }
  if (dateKey > getDateKeyInTimezone(ctx.org.timezone, now)) {
    throw new HttpError(400, 'Day history is not available for a future date', 'FUTURE_DATE');
  }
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
    const day = dayByEmployee.get(id);
    const sessions = day?.sessions ?? [];
    const countable = isToday ? sessions : sessions.filter((s) => s.outAt);
    const worked = calculateTotalWorkedSec(toSessionData(countable), now);
    const rev = revenue.get(id) ?? { total: 0, count: 0 };
    workedSec += worked;
    revenueTotal += rev.total;
    if (!emp.isActive) continue;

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
    if (sessions.length > 0) present += 1;

    const last = sessions[sessions.length - 1];
    rows.push({
      employeeId: id,
      code: emp.code,
      name: emp.name,
      department: emp.department,
      avatarInitials: emp.avatarInitials,
      avatarColor: emp.avatarColor,
      dayId: day ? day._id.toString() : null,
      status,
      firstInAt: sessions.length ? sessions[0].inAt.toISOString() : null,
      lastOutAt: last?.outAt ? last.outAt.toISOString() : null,
      workedSec: worked,
      punchCount: sessions.length,
      revenueTotal: rev.total,
      revenueCount: rev.count,
      sessions: sessions.map((s) => ({
        sessionId: s.sessionId,
        inAt: s.inAt.toISOString(),
        outAt: s.outAt ? s.outAt.toISOString() : null,
        breakReason: s.breakReason ?? null,
      })),
    });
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
