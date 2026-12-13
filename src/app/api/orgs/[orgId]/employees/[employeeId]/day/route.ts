import { NextRequest } from 'next/server';
import { handleApiError, HttpError, ok } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { assertEmployeeInScope } from '@/lib/auth/scope';
import { PERMISSIONS } from '@/lib/permissions';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import { flagPriorMissingPunchOuts } from '@/lib/services/attendance.service';
import { getEmployeeDay } from '@/lib/services/day-history.service';

export const runtime = 'nodejs';

/** One employee's punches, hours and revenue for `?date=YYYY-MM-DD`. */
export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string; employeeId: string }> }
) {
  try {
    const { orgId, employeeId } = await ctx.params;
    const access = await requireOrgMembership(req, orgId, [
      ...PERMISSIONS.viewDayHistory,
    ]);
    const date = new URL(req.url).searchParams.get('date');
    if (!date) {
      throw new HttpError(400, 'date must be in YYYY-MM-DD format', 'INVALID_DATE');
    }
    const employee = await assertEmployeeInScope(access, employeeId);
    await flagPriorMissingPunchOuts(
      orgId,
      getDateKeyInTimezone(access.org.timezone),
      employee._id
    );
    return ok(await getEmployeeDay(access.org, employee, date));
  } catch (e) {
    return handleApiError(e);
  }
}
