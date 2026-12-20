import { NextRequest } from 'next/server';
import { handleApiError, ok } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { assertEmployeeInScope } from '@/lib/auth/scope';
import { PERMISSIONS } from '@/lib/permissions';
import { addPastSession } from '@/lib/services/attendance.service';
import { addPastPunchSchema } from '@/lib/validators';

export const runtime = 'nodejs';

/** Add one whole punch (in + out) to one of the employee's past days. */
export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string; employeeId: string }> }
) {
  try {
    const { orgId, employeeId } = await ctx.params;
    const access = await requireOrgMembership(req, orgId, [
      ...PERMISSIONS.correctAttendance,
    ]);
    const employee = await assertEmployeeInScope(access, employeeId, { select: '_id' });
    const parsed = addPastPunchSchema.parse(await req.json());

    const day = await addPastSession({
      org: access.org,
      employeeId: employee._id,
      dateKey: parsed.date,
      inTime: parsed.inTime,
      outTime: parsed.outTime,
      endsNextDay: parsed.endsNextDay,
      breakReason: parsed.breakReason,
      note: parsed.note,
      adminUserId: access.auth.userId,
    });

    return ok(
      {
        attendanceDay: {
          id: day._id.toString(),
          dateKey: day.dateKey,
          totalWorkedSec: day.totalWorkedSec,
          sessions: day.sessions.map((s) => ({
            sessionId: s.sessionId,
            inAt: new Date(s.inAt).toISOString(),
            outAt: s.outAt ? new Date(s.outAt).toISOString() : null,
            breakReason: s.breakReason,
            source: s.source,
          })),
        },
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
