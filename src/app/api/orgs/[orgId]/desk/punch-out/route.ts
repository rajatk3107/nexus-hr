import { NextRequest } from 'next/server';
import { handleApiError, HttpError, ok } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { assertEmployeeInScope } from '@/lib/auth/scope';
import { PERMISSIONS } from '@/lib/permissions';
import {
  deriveLiveDayMetrics,
  performPunchOut,
} from '@/lib/services/attendance.service';
import { deskPunchOutSchema } from '@/lib/validators';

export const runtime = 'nodejs';

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await ctx.params;
    const access = await requireOrgMembership(req, orgId, [
      ...PERMISSIONS.punchOthers,
    ]);
    const { auth, user, org } = access;

    const body = await req.json();

    // Strict today-only enforcement
    if (
      body &&
      typeof body === 'object' &&
      ('dateKey' in body || 'date' in body || 'timestamp' in body)
    ) {
      throw new HttpError(
        400,
        'Punch Desk only permits server-timestamped punches for today',
        'DESK_TODAY_ONLY'
      );
    }

    const parsed = deskPunchOutSchema.parse(body);

    // Out-of-scope (or inactive) employees are 404 before anything is recorded.
    await assertEmployeeInScope(access, parsed.employeeId, {
      activeOnly: true,
      select: '_id',
    });

    const { day, employee, dateKey } = await performPunchOut({
      org,
      employeeId: parsed.employeeId,
      breakReason: parsed.breakReason,
      recordedByUserId: auth.userId,
      source: 'DESK',
      operatorName: user.name,
    });

    const live = deriveLiveDayMetrics(day);

    return ok({
      dateKey,
      employee: {
        id: employee._id.toString(),
        name: employee.name,
        code: employee.code,
        status: live.status,
        todayPunchCount: live.todayPunchCount,
        lastBreakReason: live.lastBreakReason,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
