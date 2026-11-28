import { NextRequest } from 'next/server';
import { handleApiError, ok } from '@/lib/api-response';
import { ATTENDANCE_ADMIN_ROLES, requireOrgMembership } from '@/lib/auth/rbac';
import { correctAttendanceDay } from '@/lib/services/attendance.service';
import { correctionSchema } from '@/lib/validators';

export const runtime = 'nodejs';

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string; dayId: string }> }
) {
  try {
    const { orgId, dayId } = await ctx.params;
    const { auth } = await requireOrgMembership(
      req,
      orgId,
      ATTENDANCE_ADMIN_ROLES
    );

    const body = await req.json();
    const parsed = correctionSchema.parse(body);

    const updatedDay = await correctAttendanceDay({
      orgId,
      dayId,
      sessionId: parsed.sessionId,
      outAt: new Date(parsed.outAt),
      breakReason: parsed.breakReason,
      correctionNote: parsed.correctionNote,
      adminUserId: auth.userId,
    });

    return ok({
      attendanceDay: {
        id: updatedDay._id.toString(),
        dateKey: updatedDay.dateKey,
        dayStatus: updatedDay.dayStatus,
        totalWorkedSec: updatedDay.totalWorkedSec,
        totalUnavailableSec: updatedDay.totalUnavailableSec,
        missingPunchFlag: updatedDay.missingPunchFlag,
        correctionNote: updatedDay.correctionNote,
        sessions: updatedDay.sessions.map((s) => ({
          sessionId: s.sessionId,
          inAt: new Date(s.inAt).toISOString(),
          outAt: s.outAt ? new Date(s.outAt).toISOString() : null,
          workedSec: s.workedSec,
          breakReason: s.breakReason,
          breakDurationSec: s.breakDurationSec,
          source: s.source,
        })),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
