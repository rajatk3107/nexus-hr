import { NextRequest } from 'next/server';
import { handleApiError, HttpError, ok } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { PERMISSIONS } from '@/lib/permissions';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import { flagPriorMissingPunchOuts } from '@/lib/services/attendance.service';
import { getEmployeeDay } from '@/lib/services/day-history.service';
import { EmployeeProfile } from '@/models';

export const runtime = 'nodejs';

/** The signed-in person's own punches, hours and revenue for `?date=`. */
export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await ctx.params;
    const { auth, org } = await requireOrgMembership(req, orgId, [
      ...PERMISSIONS.selfService,
    ]);
    const date = new URL(req.url).searchParams.get('date');
    if (!date) {
      throw new HttpError(400, 'date must be in YYYY-MM-DD format', 'INVALID_DATE');
    }
    const employee = await EmployeeProfile.findOne({
      orgId,
      userId: auth.userId,
    })
      .select('code name department avatarInitials avatarColor')
      .lean();
    if (!employee) {
      throw new HttpError(
        404,
        'No employee profile linked to your account in this organization',
        'EMPLOYEE_PROFILE_NOT_FOUND'
      );
    }
    await flagPriorMissingPunchOuts(
      orgId,
      getDateKeyInTimezone(org.timezone),
      employee._id
    );
    return ok(await getEmployeeDay(org, employee, date));
  } catch (e) {
    return handleApiError(e);
  }
}
