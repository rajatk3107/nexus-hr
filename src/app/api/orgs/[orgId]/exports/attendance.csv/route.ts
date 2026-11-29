import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-response';
import { EXPORT_ATTENDANCE_ROLES, requireOrgMembership } from '@/lib/auth/rbac';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import { generateAttendanceCsv } from '@/lib/exports/csv';
import { flagPriorMissingPunchOuts } from '@/lib/services/attendance.service';
import { AttendanceDay, EmployeeProfile } from '@/models';
import { monthDateKeyRange, parseMonthParam } from '@/lib/validators/month';

export const runtime = 'nodejs';

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await ctx.params;
    const { org } = await requireOrgMembership(
      req,
      orgId,
      EXPORT_ATTENDANCE_ROLES
    );

    const now = new Date();
    const todayKey = getDateKeyInTimezone(org.timezone, now);
    const url = new URL(req.url);
    const month = parseMonthParam(url.searchParams.get('month'), todayKey.slice(0, 7));

    await flagPriorMissingPunchOuts(orgId, todayKey);

    const [employees, days] = await Promise.all([
      EmployeeProfile.find({ orgId, isActive: true }).sort({ code: 1 }).lean(),
      AttendanceDay.find({
        orgId,
        dateKey: monthDateKeyRange(month),
      })
        .sort({ dateKey: -1, employeeId: 1 })
        .lean(),
    ]);

    const empMap = new Map(employees.map((e) => [e._id.toString(), e]));

    const rows = days.map((d) => {
      const emp = empMap.get(d.employeeId.toString());
      return {
        employeeCode: emp?.code || 'N/A',
        employeeName: emp?.name || 'Unknown',
        department: emp?.department || 'General',
        dateKey: d.dateKey,
        dayStatus: d.dayStatus,
        punches: d.sessions.length,
        workedHours: (d.totalWorkedSec / 3600).toFixed(2),
        unavailableHours: (d.totalUnavailableSec / 3600).toFixed(2),
        missingPunchFlag: d.missingPunchFlag,
        correctionNote: d.correctionNote || '',
      };
    });

    const csv = generateAttendanceCsv(rows);
    const filename = `attendance-${org.slug}-${month}.csv`;

    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
