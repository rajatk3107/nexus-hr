import { NextRequest } from 'next/server';
import { handleApiError, HttpError, ok } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { PERMISSIONS } from '@/lib/permissions';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import { getPreviousMonthKey } from '@/lib/domain/salary';
import { flagPriorMissingPunchOuts } from '@/lib/services/attendance.service';
import { computeEmployeeMonthPay } from '@/lib/services/payroll.service';
import { AttendanceDay, EmployeeProfile } from '@/models';
import { monthDateKeyRange, parseMonthParam } from '@/lib/validators/month';

export const runtime = 'nodejs';

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await ctx.params;
    const { auth, org } = await requireOrgMembership(
      req,
      orgId,
      [...PERMISSIONS.selfService]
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
        : parseMonthParam(monthParam, currentMonth);

    await flagPriorMissingPunchOuts(orgId, todayKey, employee._id);

    const monthDays = await AttendanceDay.find({
      orgId,
      employeeId: employee._id,
      dateKey: monthDateKeyRange(selectedMonth),
    }).lean();

    const { computedSalary, salaryEstimate } = computeEmployeeMonthPay({
      org,
      employee,
      monthDays,
      month: selectedMonth,
      todayKey,
      now,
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
