import { NextRequest } from 'next/server';
import { handleApiError, HttpError, ok } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { PERMISSIONS } from '@/lib/permissions';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import { flagPriorMissingPunchOuts } from '@/lib/services/attendance.service';
import { getDayHistory } from '@/lib/services/day-history.service';
import { isValidDateKey } from '@/lib/validators/revenue';

export const runtime = 'nodejs';

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await ctx.params;
    const access = await requireOrgMembership(req, orgId, [
      ...PERMISSIONS.viewDayHistory,
    ]);
    const date = new URL(req.url).searchParams.get('date');
    if (!date || !isValidDateKey(date)) {
      throw new HttpError(400, 'date must be in YYYY-MM-DD format', 'INVALID_DATE');
    }
    await flagPriorMissingPunchOuts(
      orgId,
      getDateKeyInTimezone(access.org.timezone)
    );
    return ok(await getDayHistory(access, date));
  } catch (e) {
    return handleApiError(e);
  }
}
