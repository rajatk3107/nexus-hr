import { NextRequest } from 'next/server';
import mongoose from 'mongoose';
import { handleApiError, HttpError, ok } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { assertEmployeeInScope } from '@/lib/auth/scope';
import { PERMISSIONS } from '@/lib/permissions';
import { correctAttendanceDay } from '@/lib/services/attendance.service';
import { correctionSchema } from '@/lib/validators';
import { AttendanceDay } from '@/models';

export const runtime = 'nodejs';

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string; dayId: string }> }
) {
  try {
    const { orgId, dayId } = await ctx.params;
    const access = await requireOrgMembership(req, orgId, [
      ...PERMISSIONS.correctAttendance,
    ]);
    const { auth } = access;

    if (!mongoose.Types.ObjectId.isValid(dayId)) {
      throw new HttpError(400, 'Invalid attendance day ID', 'INVALID_DAY_ID');
    }
    // Load the day, then require its employee to be in the caller's scope.
    // Out-of-scope days look exactly like missing ones (404).
    const dayNotFound = () =>
      new HttpError(404, 'Attendance day record not found', 'DAY_NOT_FOUND');
    const day = await AttendanceDay.findOne({ _id: dayId, orgId })
      .select('employeeId')
      .lean();
    if (!day) throw dayNotFound();
    await assertEmployeeInScope(access, day.employeeId.toString(), {
      select: '_id',
    }).catch((e: unknown) => {
      throw e instanceof HttpError && e.status === 404 ? dayNotFound() : e;
    });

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
