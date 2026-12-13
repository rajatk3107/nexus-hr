import { NextRequest } from 'next/server';
import { handleApiError, HttpError, ok } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import {
  deriveLiveDayMetrics,
  flagPriorMissingPunchOuts,
} from '@/lib/services/attendance.service';
import { AttendanceDay, EmployeeProfile, type OrgRole } from '@/models';
import { revenueByDateForEmployee } from '@/lib/services/revenue.service';
import { monthDateKeyRange, parseMonthParam } from '@/lib/validators/month';

export const runtime = 'nodejs';

const SELF_SERVICE_ROLES: OrgRole[] = [
  'EMPLOYEE',
  'SUPER_ADMIN',
  'HR_ADMIN',
  'PAYROLL_ADMIN',
];

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await ctx.params;
    const { auth, org } = await requireOrgMembership(
      req,
      orgId,
      SELF_SERVICE_ROLES
    );

    const employee = await EmployeeProfile.findOne({
      orgId,
      userId: auth.userId,
      isActive: true,
    }).lean();

    if (!employee) {
      throw new HttpError(
        404,
        'No employee profile linked to your account in this organization',
        'EMPLOYEE_PROFILE_NOT_FOUND'
      );
    }

    const now = new Date();
    const todayKey = getDateKeyInTimezone(org.timezone, now);
    const url = new URL(req.url);
    const month = parseMonthParam(url.searchParams.get('month'), todayKey.slice(0, 7));

    await flagPriorMissingPunchOuts(orgId, todayKey, employee._id);

    const monthDays = await AttendanceDay.find({
      orgId,
      employeeId: employee._id,
      dateKey: monthDateKeyRange(month),
    })
      .sort({ dateKey: -1 })
      .lean();

    const revenueByDate = await revenueByDateForEmployee(orgId, employee._id, month);
    const monthRevenue =
      Math.round(
        [...revenueByDate.values()].reduce((a, b) => a + b, 0) * 100
      ) / 100;

    const todayDoc = monthDays.find((d) => d.dateKey === todayKey) || null;
    const live = deriveLiveDayMetrics(todayDoc, now);

    const priorDays = monthDays.filter((d) => d.dateKey < todayKey);
    const priorMonthWorkedSec = priorDays.reduce(
      (acc, d) => acc + (d.totalWorkedSec || 0),
      0
    );
    const priorMonthBreakSec = priorDays.reduce(
      (acc, d) => acc + (d.totalUnavailableSec || 0),
      0
    );

    const daysPresentMonth = monthDays.filter(
      (d) => d.sessions.length > 0
    ).length;
    const daysAbsentMonth = monthDays.filter(
      (d) => d.dayStatus === 'ABSENT' || d.dayStatus === 'LEAVE'
    ).length;

    const dailyLogs = monthDays
      .filter((d) => d.dateKey !== todayKey)
      .map((d) => ({
        dayId: d._id.toString(),
        dateKey: d.dateKey,
        dayStatus: d.dayStatus,
        punches: d.sessions.length,
        totalWorkedSec: d.totalWorkedSec,
        totalUnavailableSec: d.totalUnavailableSec,
        missingPunchFlag: d.missingPunchFlag,
        correctionNote: d.correctionNote || null,
        revenue: revenueByDate.get(d.dateKey) ?? 0,
        sessions: d.sessions.map((s) => ({
          sessionId: s.sessionId,
          inAt: new Date(s.inAt).toISOString(),
          outAt: s.outAt ? new Date(s.outAt).toISOString() : null,
          workedSec: s.workedSec,
          breakReason: s.breakReason,
          breakDurationSec: s.breakDurationSec,
          source: s.source,
          operatorName: s.operatorName || null,
        })),
      }));

    return ok({
      employee: {
        id: employee._id.toString(),
        code: employee.code,
        name: employee.name,
        roleTitle: employee.roleTitle,
        department: employee.department,
        avatarInitials: employee.avatarInitials,
        avatarColor: employee.avatarColor,
        dailyTargetHours: employee.dailyTargetHours,
        monthlyTargetHours: employee.monthlyTargetHours,
      },
      todayKey,
      month,
      live,
      monthMetrics: {
        daysPresentMonth,
        daysAbsentMonth,
        priorMonthWorkedSec,
        priorMonthBreakSec,
        monthWorkedSec: priorMonthWorkedSec + live.workedTodaySec,
        monthBreakSec: priorMonthBreakSec + live.breakTodaySec,
      },
      dailyLogs,
      monthRevenue,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
