import { NextRequest } from 'next/server';
import { handleApiError, ok } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { dayScopeFilter, employeeScopeFilter } from '@/lib/auth/scope';
import { PERMISSIONS } from '@/lib/permissions';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import {
  deriveLiveDayMetrics,
  flagPriorMissingPunchOuts,
} from '@/lib/services/attendance.service';
import { AttendanceDay, EmployeeProfile } from '@/models';
import { monthDateKeyRange, parseMonthParam } from '@/lib/validators/month';

export const runtime = 'nodejs';

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await ctx.params;
    const access = await requireOrgMembership(req, orgId, [
      ...PERMISSIONS.viewEmployees,
    ]);
    const { org } = access;

    const now = new Date();
    const todayKey = getDateKeyInTimezone(org.timezone, now);
    const url = new URL(req.url);
    const month = parseMonthParam(url.searchParams.get('month'), todayKey.slice(0, 7));

    await flagPriorMissingPunchOuts(orgId, todayKey);

    const [employees, monthDays] = await Promise.all([
      EmployeeProfile.find({ ...employeeScopeFilter(access), isActive: true })
        .sort({ code: 1 })
        .lean(),
      AttendanceDay.find({
        ...(await dayScopeFilter(access)),
        dateKey: monthDateKeyRange(month),
      })
        .sort({ dateKey: -1 })
        .lean(),
    ]);

    const daysByEmp = new Map<string, typeof monthDays>();
    for (const d of monthDays) {
      const k = d.employeeId.toString();
      const arr = daysByEmp.get(k) || [];
      arr.push(d);
      daysByEmp.set(k, arr);
    }

    const records = employees.map((emp) => {
      const empDays = daysByEmp.get(emp._id.toString()) || [];
      const todayDoc = empDays.find((d) => d.dateKey === todayKey) || null;
      const live = deriveLiveDayMetrics(todayDoc, now);

      const priorDays = empDays.filter((d) => d.dateKey < todayKey);
      const priorWorkedSec = priorDays.reduce(
        (acc, d) => acc + (d.totalWorkedSec || 0),
        0
      );
      const priorBreakSec = priorDays.reduce(
        (acc, d) => acc + (d.totalUnavailableSec || 0),
        0
      );

      const isCurrentMonth = month === todayKey.slice(0, 7);
      const monthWorkedSec =
        priorWorkedSec + (isCurrentMonth ? live.workedTodaySec : 0);
      const monthBreakSec =
        priorBreakSec + (isCurrentMonth ? live.breakTodaySec : 0);

      const daysPresent = empDays.filter((d) => d.sessions.length > 0).length;
      const daysAbsent = empDays.filter(
        (d) => d.dayStatus === 'ABSENT' || d.dayStatus === 'LEAVE'
      ).length;

      const missingDays = empDays
        .filter((d) => d.missingPunchFlag)
        .map((d) => {
          const openSession = d.sessions.find((s) => s.outAt === null);
          return {
            dayId: d._id.toString(),
            dateKey: d.dateKey,
            sessionId: openSession?.sessionId || d.sessions[0]?.sessionId || '',
            inAt: openSession
              ? new Date(openSession.inAt).toISOString()
              : d.sessions[0]
              ? new Date(d.sessions[0].inAt).toISOString()
              : null,
          };
        });

      return {
        employeeId: emp._id.toString(),
        code: emp.code,
        name: emp.name,
        roleTitle: emp.roleTitle,
        department: emp.department,
        avatarInitials: emp.avatarInitials,
        avatarColor: emp.avatarColor,
        dailyTargetHours: emp.dailyTargetHours,
        monthlyTargetHours: emp.monthlyTargetHours,
        live,
        daysPresent,
        daysAbsent,
        monthWorkedSec,
        monthBreakSec,
        missingDays,
      };
    });

    return ok({
      month,
      todayKey,
      records,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
