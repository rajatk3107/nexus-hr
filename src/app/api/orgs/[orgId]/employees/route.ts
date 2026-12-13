import { NextRequest } from 'next/server';
import { handleApiError, HttpError, ok } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { employeeScopeFilter } from '@/lib/auth/scope';
import { can, PERMISSIONS } from '@/lib/permissions';
import {
  assertAssignableManager,
  managerRefFor,
  resolveManagerRefs,
} from '@/lib/services/manager.service';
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
import { buildStoredKyc, serializeKyc } from '@/lib/kyc';
import { getInitials, pickAvatarColor } from '@/lib/utils';
import { createEmployeeSchema } from '@/lib/validators';
import {
  AttendanceDay,
  EmployeeProfile,
  OrganizationMembership,
  User,
} from '@/models';
import { monthDateKeyRange, parseMonthParam } from '@/lib/validators/month';

export const runtime = 'nodejs';

// Document bytes are never needed for list views; skip loading them.
const KYC_DOCUMENT_BYTES_EXCLUSION = '-kyc.aadhaarCard.dataUrl -kyc.panCard.dataUrl';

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

    const url = new URL(req.url);
    const search = (url.searchParams.get('search') || '').trim().toLowerCase();
    const dept = url.searchParams.get('dept') || 'all';
    const statusFilter = url.searchParams.get('status') || 'all';

    const now = new Date();
    const todayKey = getDateKeyInTimezone(org.timezone, now);
    const currentMonth = todayKey.slice(0, 7);
    const periodParam = url.searchParams.get('period');
    const monthParam = url.searchParams.get('month');
    const includeOtParam = url.searchParams.get('includeOvertime');
    const otMultiplierParam = url.searchParams.get('overtimeMultiplier');

    const includeOvertime =
      includeOtParam !== null
        ? includeOtParam === 'true'
        : org.includeOvertime ?? false;
    const overtimeMultiplier =
      otMultiplierParam !== null && Number.isFinite(Number(otMultiplierParam))
        ? Math.max(0.5, Number(otMultiplierParam))
        : org.overtimeMultiplier ?? 1;

    const monthPrefix =
      periodParam === 'last_month'
        ? getPreviousMonthKey(currentMonth)
        : parseMonthParam(monthParam, currentMonth);

    await flagPriorMissingPunchOuts(orgId, todayKey);

    const empQuery: Record<string, unknown> = {
      ...employeeScopeFilter(access),
      isActive: true,
    };
    if (dept !== 'all') {
      empQuery.department = dept;
    }

    const employees = await EmployeeProfile.find(empQuery)
      .select(KYC_DOCUMENT_BYTES_EXCLUSION)
      .sort({ code: 1 })
      .lean();

    const empIds = employees.map((e) => e._id);
    const [monthDays, todayDocs, managerRefs] = await Promise.all([
      AttendanceDay.find({
        orgId,
        employeeId: { $in: empIds },
        dateKey: monthDateKeyRange(monthPrefix),
      }).lean(),
      monthPrefix === currentMonth
        ? Promise.resolve([])
        : AttendanceDay.find({
            orgId,
            employeeId: { $in: empIds },
            dateKey: todayKey,
          }).lean(),
      resolveManagerRefs(
        orgId,
        employees.map((e) => e.managerUserId)
      ),
    ]);

    const daysByEmp = new Map<string, typeof monthDays>();
    for (const d of monthDays) {
      const k = d.employeeId.toString();
      const arr = daysByEmp.get(k) || [];
      arr.push(d);
      daysByEmp.set(k, arr);
    }

    const todayByEmp = new Map(
      (monthPrefix === currentMonth
        ? monthDays.filter((d) => d.dateKey === todayKey)
        : todayDocs
      ).map((d) => [d.employeeId.toString(), d])
    );

    const enriched = employees
      .map((emp) => {
        const empDays = daysByEmp.get(emp._id.toString()) || [];
        const todayDoc = todayByEmp.get(emp._id.toString()) || null;
        const live = deriveLiveDayMetrics(todayDoc, now);

        const priorDays =
          monthPrefix === currentMonth
            ? empDays.filter((d) => d.dateKey < todayKey)
            : empDays;
        const priorMonthWorkedSec = priorDays.reduce(
          (acc, d) => acc + (d.totalWorkedSec || 0),
          0
        );
        const priorMonthBreakSec = priorDays.reduce(
          (acc, d) => acc + (d.totalUnavailableSec || 0),
          0
        );
        const daysPresentMonth = empDays.filter(
          (d) => d.sessions.length > 0
        ).length;
        const daysAbsentMonth = empDays.filter(
          (d) => d.dayStatus === 'ABSENT' || d.dayStatus === 'LEAVE'
        ).length;
        const hasMissingPunch = empDays.some((d) => d.missingPunchFlag);

        const isCurrentMonth = monthPrefix === currentMonth;
        const totalMonthWorkedSec =
          priorMonthWorkedSec + (isCurrentMonth ? live.workedTodaySec : 0);
        const totalMonthBreakSec =
          priorMonthBreakSec + (isCurrentMonth ? live.breakTodaySec : 0);

        const sal = computeSalary(emp.salary);
        const salaryEstimate = computeMonthlySalaryEstimate({
          month: monthPrefix,
          baseSalary: sal,
          dailyTargetHours: emp.dailyTargetHours,
          monthlyOffDays: emp.monthlyOffDays ?? 4,
          totalWorkedSec: totalMonthWorkedSec,
          includeOvertime,
          overtimeMultiplier,
        });

        return {
          id: emp._id.toString(),
          code: emp.code,
          name: emp.name,
          email: emp.email,
          roleTitle: emp.roleTitle,
          department: emp.department,
          avatarInitials: emp.avatarInitials,
          avatarColor: emp.avatarColor,
          dailyTargetHours: emp.dailyTargetHours,
          monthlyOffDays: emp.monthlyOffDays ?? 4,
          monthlyTargetHours: emp.monthlyTargetHours,
          isActive: emp.isActive,
          manager: managerRefFor(managerRefs, emp.managerUserId),
          salary: emp.salary,
          kyc: serializeKyc(emp.kyc, { reveal: false }),
          computedSalary: sal,
          salaryEstimate,
          live,
          monthMetrics: {
            daysPresentMonth,
            daysAbsentMonth,
            priorMonthWorkedSec,
            priorMonthBreakSec,
            monthWorkedSec: totalMonthWorkedSec,
            monthBreakSec: totalMonthBreakSec,
            hasMissingPunch,
          },
        };
      })
      .filter((emp) => {
        const matchSearch =
          !search ||
          emp.name.toLowerCase().includes(search) ||
          emp.roleTitle.toLowerCase().includes(search) ||
          emp.code.toLowerCase().includes(search) ||
          emp.department.toLowerCase().includes(search);
        const matchStatus =
          statusFilter === 'all' || emp.live.status === statusFilter;
        return matchSearch && matchStatus;
      });

    return ok({ month: monthPrefix, employees: enriched });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await ctx.params;
    const { org, membership } = await requireOrgMembership(req, orgId, [
      'SUPER_ADMIN',
      'HR_ADMIN',
    ]);

    const body = await req.json();
    const parsed = createEmployeeSchema.parse(body);

    const managerUserId = can(membership.role, 'assignManager')
      ? parsed.managerUserId ?? null
      : null;
    await assertAssignableManager(orgId, managerUserId);

    const existingCode = await EmployeeProfile.exists({
      orgId,
      code: parsed.code.trim(),
    });
    if (existingCode) {
      throw new HttpError(
        409,
        `Employee code ${parsed.code} already exists in this organization`,
        'DUPLICATE_CODE'
      );
    }

    // Link user if a user account with this email exists
    const existingUser = await User.findOne({ email: parsed.email });
    if (existingUser) {
      const existingMembership = await OrganizationMembership.findOne({
        userId: existingUser._id,
        orgId,
      });
      if (!existingMembership) {
        await OrganizationMembership.create({
          userId: existingUser._id,
          orgId,
          role: 'EMPLOYEE',
          isPrimaryAdmin: false,
          status: 'ACTIVE',
        });
      }
    }

    const defaultSalary =
      org.currency === 'INR'
        ? {
            taxRegime: 'New Regime (FY 26-27)',
            earnings: [
              { id: 'e1', name: 'Basic Salary', amount: 60000 },
              { id: 'e2', name: 'House Rent Allowance (HRA)', amount: 24000 },
              { id: 'e3', name: 'Special Allowance', amount: 16000 },
            ],
            deductions: [
              { id: 'd1', name: 'EPF (Employee Share)', mode: 'fixed' as const, value: 1800 },
              { id: 'd2', name: 'Professional Tax', mode: 'fixed' as const, value: 200 },
              { id: 'd3', name: 'Income Tax (TDS)', mode: 'percent' as const, value: 10 },
            ],
          }
        : {
            taxRegime: 'Federal Standard',
            earnings: [
              { id: 'e1', name: 'Base Monthly Salary', amount: 8500 },
              { id: 'e2', name: 'Remote Office Stipend', amount: 300 },
            ],
            deductions: [
              { id: 'd1', name: 'Federal Income Tax', mode: 'percent' as const, value: 18 },
              { id: 'd2', name: 'FICA (Social Security & Medicare)', mode: 'percent' as const, value: 7.65 },
            ],
          };

    const dailyHrs = parsed.dailyTargetHours ?? org.dailyTargetHours;
    const offDays =
      parsed.monthlyOffDays ?? Math.max(0, 30 - org.workingDaysPerMonth);
    const monthlyHrs =
      parsed.monthlyTargetHours ??
      Math.max(dailyHrs, Math.round((30 - offDays) * dailyHrs));

    const emp = await EmployeeProfile.create({
      orgId,
      userId: existingUser?._id,
      managerUserId,
      code: parsed.code.trim(),
      name: parsed.name.trim(),
      email: parsed.email,
      roleTitle: parsed.roleTitle.trim(),
      department: parsed.department.trim(),
      avatarInitials: getInitials(parsed.name),
      avatarColor: pickAvatarColor(parsed.code + parsed.name),
      dailyTargetHours: dailyHrs,
      monthlyOffDays: offDays,
      monthlyTargetHours: monthlyHrs,
      isActive: true,
      salary: parsed.salary || defaultSalary,
      kyc: buildStoredKyc(parsed.kyc),
    });

    return ok(
      {
        employee: {
          id: emp._id.toString(),
          code: emp.code,
          name: emp.name,
          email: emp.email,
          roleTitle: emp.roleTitle,
          department: emp.department,
          avatarInitials: emp.avatarInitials,
          avatarColor: emp.avatarColor,
          dailyTargetHours: emp.dailyTargetHours,
          monthlyOffDays: emp.monthlyOffDays,
          monthlyTargetHours: emp.monthlyTargetHours,
          managerUserId: emp.managerUserId ? emp.managerUserId.toString() : null,
          salary: emp.salary,
          kyc: serializeKyc(emp.kyc, { reveal: true }),
          computedSalary: computeSalary(emp.salary),
        },
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
