import mongoose from 'mongoose';
import { NextRequest } from 'next/server';
import { handleApiError, HttpError, ok } from '@/lib/api-response';
import { ALL_ADMIN_ROLES, requireOrgMembership } from '@/lib/auth/rbac';
import { can } from '@/lib/permissions';
import { assertAssignableManager } from '@/lib/services/manager.service';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import { computeSalary } from '@/lib/domain/salary';
import {
  deriveLiveDayMetrics,
  flagPriorMissingPunchOuts,
} from '@/lib/services/attendance.service';
import { buildStoredKyc, canRevealKyc, serializeKyc } from '@/lib/kyc';
import { getInitials } from '@/lib/utils';
import { updateEmployeeSchema } from '@/lib/validators';
import { AttendanceDay, EmployeeProfile } from '@/models';
import { monthDateKeyRange, parseMonthParam } from '@/lib/validators/month';

export const runtime = 'nodejs';

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string; employeeId: string }> }
) {
  try {
    const { orgId, employeeId } = await ctx.params;
    const { org, membership } = await requireOrgMembership(
      req,
      orgId,
      ALL_ADMIN_ROLES
    );

    if (!mongoose.Types.ObjectId.isValid(employeeId)) {
      throw new HttpError(400, 'Invalid employee ID', 'INVALID_ID');
    }

    const employee = await EmployeeProfile.findOne({
      _id: employeeId,
      orgId,
    })
      .select('-kyc.aadhaarCard.dataUrl -kyc.panCard.dataUrl')
      .lean();
    if (!employee) {
      throw new HttpError(404, 'Employee not found', 'NOT_FOUND');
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
        email: employee.email,
        roleTitle: employee.roleTitle,
        department: employee.department,
        avatarInitials: employee.avatarInitials,
        avatarColor: employee.avatarColor,
        dailyTargetHours: employee.dailyTargetHours,
        monthlyOffDays: employee.monthlyOffDays ?? 4,
        monthlyTargetHours: employee.monthlyTargetHours,
        isActive: employee.isActive,
        salary: employee.salary,
        kyc: serializeKyc(employee.kyc, {
          reveal: canRevealKyc(membership.role),
        }),
        computedSalary: computeSalary(employee.salary),
      },
      live,
      month,
      monthMetrics: {
        daysPresentMonth,
        daysAbsentMonth,
        priorMonthWorkedSec,
        priorMonthBreakSec,
        monthWorkedSec: priorMonthWorkedSec + live.workedTodaySec,
        monthBreakSec: priorMonthBreakSec + live.breakTodaySec,
      },
      dailyLogs,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string; employeeId: string }> }
) {
  try {
    const { orgId, employeeId } = await ctx.params;
    const { membership } = await requireOrgMembership(
      req,
      orgId,
      ALL_ADMIN_ROLES
    );

    if (!mongoose.Types.ObjectId.isValid(employeeId)) {
      throw new HttpError(400, 'Invalid employee ID', 'INVALID_ID');
    }

    const body = await req.json();
    const parsed = updateEmployeeSchema.parse(body);

    const employee = await EmployeeProfile.findOne({ _id: employeeId, orgId });
    if (!employee) {
      throw new HttpError(404, 'Employee not found', 'NOT_FOUND');
    }

    const canEditProfile =
      membership.role === 'SUPER_ADMIN' || membership.role === 'HR_ADMIN';
    const canEditSalary =
      membership.role === 'SUPER_ADMIN' || membership.role === 'PAYROLL_ADMIN';

    if (canEditProfile) {
      if (parsed.name !== undefined) {
        employee.name = parsed.name.trim();
        employee.avatarInitials = getInitials(parsed.name);
      }
      if (parsed.email !== undefined) employee.email = parsed.email;
      if (parsed.code !== undefined) employee.code = parsed.code.trim();
      if (parsed.roleTitle !== undefined)
        employee.roleTitle = parsed.roleTitle.trim();
      if (parsed.department !== undefined)
        employee.department = parsed.department.trim();
      if (parsed.dailyTargetHours !== undefined)
        employee.dailyTargetHours = parsed.dailyTargetHours;
      if (parsed.monthlyOffDays !== undefined) {
        employee.monthlyOffDays = parsed.monthlyOffDays;
        if (parsed.monthlyTargetHours === undefined) {
          employee.monthlyTargetHours = Math.max(
            employee.dailyTargetHours,
            Math.round((30 - parsed.monthlyOffDays) * employee.dailyTargetHours)
          );
        }
      }
      if (parsed.monthlyTargetHours !== undefined)
        employee.monthlyTargetHours = parsed.monthlyTargetHours;
      if (parsed.isActive !== undefined) employee.isActive = parsed.isActive;
      if (parsed.kyc !== undefined) {
        employee.kyc = buildStoredKyc(parsed.kyc, employee.kyc);
      }
    }

    if (can(membership.role, 'assignManager') && parsed.managerUserId !== undefined) {
      await assertAssignableManager(orgId, parsed.managerUserId);
      employee.managerUserId = parsed.managerUserId
        ? new mongoose.Types.ObjectId(parsed.managerUserId)
        : null;
    }

    if (parsed.salary !== undefined) {
      if (!canEditSalary) {
        throw new HttpError(
          403,
          'Only Super Admin or Payroll Admin can update salary structures',
          'FORBIDDEN_ROLE'
        );
      }
      employee.salary = parsed.salary;
    }

    await employee.save();

    return ok({
      employee: {
        id: employee._id.toString(),
        code: employee.code,
        name: employee.name,
        email: employee.email,
        roleTitle: employee.roleTitle,
        department: employee.department,
        avatarInitials: employee.avatarInitials,
        avatarColor: employee.avatarColor,
        dailyTargetHours: employee.dailyTargetHours,
        monthlyOffDays: employee.monthlyOffDays ?? 4,
        monthlyTargetHours: employee.monthlyTargetHours,
        managerUserId: employee.managerUserId ? employee.managerUserId.toString() : null,
        isActive: employee.isActive,
        salary: employee.salary,
        kyc: serializeKyc(employee.kyc, {
          reveal: canRevealKyc(membership.role),
        }),
        computedSalary: computeSalary(employee.salary),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
