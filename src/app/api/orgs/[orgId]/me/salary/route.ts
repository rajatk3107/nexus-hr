import { NextRequest } from 'next/server';
import { handleApiError, HttpError, ok } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import {
  computeMonthlySalaryEstimate,
  computeSalary,
  getPreviousMonthKey,
} from '@/lib/domain/salary';
import {
  deriveLiveDayMetrics,
  flagPriorMissingPunchOuts,
} from '@/lib/services/attendance.service';
import { AttendanceDay, EmployeeProfile, type OrgRole } from '@/models';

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
    const currentMonth = todayKey.slice(0, 7);

    const url = new URL(req.url);
    const periodParam = url.searchParams.get('period');
    const monthParam = url.searchParams.get('month');
    const selectedMonth =
      periodParam === 'last_month'
        ? getPreviousMonthKey(currentMonth)
        : monthParam && /^\d{4}-\d{2}$/.test(monthParam)
        ? monthParam
        : currentMonth;

    await flagPriorMissingPunchOuts(orgId, todayKey, employee._id);

    const monthDays = await AttendanceDay.find({
      orgId,
      employeeId: employee._id,
      dateKey: { $regex: `^${selectedMonth}` },
    }).lean();

    const todayDoc =
      selectedMonth === currentMonth
        ? monthDays.find((d) => d.dateKey === todayKey) || null
        : null;
    const live = deriveLiveDayMetrics(todayDoc, now);

    const priorDays =
      selectedMonth === currentMonth
        ? monthDays.filter((d) => d.dateKey < todayKey)
        : monthDays;
    const priorWorkedSec = priorDays.reduce(
      (acc, d) => acc + (d.totalWorkedSec || 0),
      0
    );
    const totalWorkedSec =
      priorWorkedSec +
      (selectedMonth === currentMonth ? live.workedTodaySec : 0);

    const computedSalary = computeSalary(employee.salary);
    const salaryEstimate = computeMonthlySalaryEstimate({
      month: selectedMonth,
      baseSalary: computedSalary,
      dailyTargetHours: employee.dailyTargetHours,
      monthlyOffDays: employee.monthlyOffDays ?? 4,
      totalWorkedSec,
      includeOvertime: org.includeOvertime ?? false,
      overtimeMultiplier: org.overtimeMultiplier ?? 1,
    });

    return ok({
      month: selectedMonth,
      employee: {
        id: employee._id.toString(),
        code: employee.code,
        name: employee.name,
        roleTitle: employee.roleTitle,
        department: employee.department,
        dailyTargetHours: employee.dailyTargetHours,
        monthlyOffDays: employee.monthlyOffDays ?? 4,
      },
      salary: employee.salary,
      computedSalary,
      salaryEstimate,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
