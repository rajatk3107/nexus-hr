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
import { AttendanceDay, DeskAuditLog, EmployeeProfile } from '@/models';

export const runtime = 'nodejs';

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await ctx.params;
    const access = await requireOrgMembership(req, orgId, [
      ...PERMISSIONS.punchOthers,
    ]);
    const { org } = access;

    const now = new Date();
    const todayKey = getDateKeyInTimezone(org.timezone, now);

    await flagPriorMissingPunchOuts(orgId, todayKey);

    // Scoped roles see only their own people, in the roster and the feed.
    const dayScope = await dayScopeFilter(access);

    // STRICT PROJECTION: NEVER return salary, taxRegime, email, userId, or historical logs
    const [employees, todayDocs, auditLogs] = await Promise.all([
      EmployeeProfile.find({ ...employeeScopeFilter(access), isActive: true })
        .select('_id code name department avatarInitials avatarColor')
        .sort({ code: 1 })
        .lean(),
      AttendanceDay.find({ ...dayScope, dateKey: todayKey })
        .select('employeeId dayStatus sessions')
        .lean(),
      DeskAuditLog.find({ ...dayScope, dateKey: todayKey })
        .sort({ timestamp: -1 })
        .limit(50)
        .lean(),
    ]);

    const todayByEmp = new Map(
      todayDocs.map((d) => [d.employeeId.toString(), d])
    );

    const roster = employees.map((emp) => {
      const todayDoc = todayByEmp.get(emp._id.toString()) || null;
      const live = deriveLiveDayMetrics(todayDoc, now);
      return {
        id: emp._id.toString(),
        code: emp.code,
        name: emp.name,
        department: emp.department,
        avatarInitials: emp.avatarInitials,
        avatarColor: emp.avatarColor,
        status: live.status,
        todayPunchCount: live.todayPunchCount,
        activeSessionStart: live.activeSessionStart,
        lastBreakReason: live.lastBreakReason,
        // Times and reason only: no operator names or recorder ids.
        todaySessions: (todayDoc?.sessions ?? []).map((s) => ({
          inAt: new Date(s.inAt).toISOString(),
          outAt: s.outAt ? new Date(s.outAt).toISOString() : null,
          breakReason: s.breakReason ?? null,
        })),
      };
    });

    const recentActivity = auditLogs.map((l) => ({
      id: l._id.toString(),
      employeeId: l.employeeId.toString(),
      employeeName: l.employeeName,
      operatorName: l.operatorName,
      action: l.action,
      reason: l.reason || null,
      timestamp: new Date(l.timestamp).toISOString(),
    }));

    return ok({
      todayKey,
      organization: {
        id: org._id.toString(),
        name: org.name,
        location: org.location,
        timezone: org.timezone,
      },
      roster,
      recentActivity,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
