import { NextRequest } from 'next/server';
import { z } from 'zod';
import { handleApiError, ok } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { PERMISSIONS } from '@/lib/permissions';
import { setManagerTeam } from '@/lib/services/manager.service';

export const runtime = 'nodejs';

const bodySchema = z.object({ employeeIds: z.array(z.string()).max(5000) });

/** Replace a manager's whole team with `employeeIds`. */
export async function PUT(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string; userId: string }> }
) {
  try {
    const { orgId, userId } = await ctx.params;
    await requireOrgMembership(req, orgId, [...PERMISSIONS.assignManager]);
    const { employeeIds } = bodySchema.parse(await req.json());
    return ok({ team: await setManagerTeam(orgId, userId, employeeIds) });
  } catch (error) {
    return handleApiError(error);
  }
}
