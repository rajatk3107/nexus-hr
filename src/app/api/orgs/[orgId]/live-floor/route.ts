import { NextRequest } from 'next/server';
import { handleApiError, ok } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { dayScopeFilter, employeeScopeFilter } from '@/lib/auth/scope';
import { PERMISSIONS } from '@/lib/permissions';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import { computeSalary } from '@/lib/domain/salary';
import {
  deriveLiveDayMetrics,
  flagPriorMissingPunchOuts,
} from '@/lib/services/attendance.service';
import { AttendanceDay, EmployeeProfile } from '@/models';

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

    await flagPriorMissingPunchOuts(orgId, todayKey);

    // Every list and total below is computed over the caller's scoped set.
    const dayScope = await dayScopeFilter(access);
    const [employees, todayDocs, missingDocs, recentDays] = await Promise.all([
      EmployeeProfile.find({ ...employeeScopeFilter(access), isActive: true })
        .sort({ code: 1 })
        .lean(),
      AttendanceDay.find({ ...dayScope, dateKey: todayKey }).lean(),
      AttendanceDay.find({ ...dayScope, missingPunchFlag: true })
        .sort({ dateKey: -1 })
        .lean(),
      AttendanceDay.find({ ...dayScope, dateKey: { $lte: todayKey } })
        .sort({ dateKey: -1 })
        .limit(200)
        .lean(),
    ]);

    const todayByEmp = new Map(
      todayDocs.map((d) => [d.employeeId.toString(), d])
    );
    const empById = new Map(employees.map((e) => [e._id.toString(), e]));

    let workingCount = 0;
    let breakCount = 0;
    let outCount = 0;
    let totalWorkedTodaySec = 0;
    let totalUnavailableTodaySec = 0;

    let payrollGross = 0;
    let payrollNet = 0;
    let payrollTax = 0;

    const liveEmployees = employees.map((emp) => {
      const todayDoc = todayByEmp.get(emp._id.toString()) || null;
      const live = deriveLiveDayMetrics(todayDoc, now);

      if (live.status === 'working') workingCount++;
      else if (live.status === 'break') breakCount++;
      else outCount++;

      totalWorkedTodaySec += live.workedTodaySec;
      totalUnavailableTodaySec += live.breakTodaySec;

      const sal = computeSalary(emp.salary);
      payrollGross += sal.gross;
      payrollNet += sal.net;
      payrollTax += sal.totalTaxOnly;

      return {
        id: emp._id.toString(),
        code: emp.code,
        name: emp.name,
        roleTitle: emp.roleTitle,
        department: emp.department,
        avatarInitials: emp.avatarInitials,
        avatarColor: emp.avatarColor,
        dailyTargetHours: emp.dailyTargetHours,
        monthlyTargetHours: emp.monthlyTargetHours,
        live,
      };
    });

    const avgWorkedHours =
      employees.length > 0 ? totalWorkedTodaySec / 3600 / employees.length : 0;

    // Build last 5 weekday/recent dateKeys series from recentDays
    const dateKeys: string[] = [];
    for (let offset = 4; offset >= 0; offset--) {
      const d = new Date(now.getTime() - offset * 86400000);
      dateKeys.push(getDateKeyInTimezone(org.timezone, d));
    }

    const weeklySeries = dateKeys.map((dk) => {
      const dayLabel = new Date(`${dk}T12:00:00Z`).toLocaleDateString('en-US', {
        weekday: 'short',
        timeZone: 'UTC',
      });
      if (dk === todayKey) {
        const presentPct = employees.length
          ? Math.round(((workingCount + breakCount) / employees.length) * 100)
          : 0;
        const totalCapSec = Math.max(
          1,
          employees.length * org.dailyTargetHours * 3600
        );
        const unavailPct = Math.min(
          30,
          Math.round((totalUnavailableTodaySec / totalCapSec) * 100)
        );
        return {
          dateKey: dk,
          day: dayLabel,
          presentPct,
          unavailablePct: unavailPct,
          isToday: true,
        };
      }

      const docsForDay = recentDays.filter((d) => d.dateKey === dk);
      const presentCount = docsForDay.filter(
        (d) => d.sessions.length > 0
      ).length;
      const presentPct = employees.length
        ? Math.round((presentCount / employees.length) * 100)
        : 0;
      const unavailSec = docsForDay.reduce(
        (acc, d) => acc + (d.totalUnavailableSec || 0),
        0
      );
      const totalCapSec = Math.max(
        1,
        employees.length * org.dailyTargetHours * 3600
      );
      const unavailPct = Math.min(
        30,
        Math.round((unavailSec / totalCapSec) * 100)
      );

      return {
        dateKey: dk,
        day: dayLabel,
        presentPct,
        unavailablePct: unavailPct,
        isToday: false,
      };
    });

    const missingPunchAlerts = missingDocs.map((d) => {
      const emp = empById.get(d.employeeId.toString());
      const openSession = d.sessions.find((s) => s.outAt === null);
      return {
        dayId: d._id.toString(),
        employeeId: d.employeeId.toString(),
        employeeName: emp?.name || 'Employee',
        employeeCode: emp?.code || '',
        dateKey: d.dateKey,
        sessionId: openSession?.sessionId || d.sessions[0]?.sessionId || '',
        inAt: openSession
          ? new Date(openSession.inAt).toISOString()
          : d.sessions[0]
          ? new Date(d.sessions[0].inAt).toISOString()
          : null,
      };
    });

    return ok({
      todayKey,
      summary: {
        totalEmployees: employees.length,
        workingCount,
        breakCount,
        outCount,
        avgWorkedHours,
        totalWorkedTodaySec,
        totalUnavailableTodaySec,
      },
      weeklySeries,
      payrollSnapshot: {
        gross: payrollGross,
        net: payrollNet,
        tax: payrollTax,
      },
      missingPunchAlerts,
      employees: liveEmployees,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
