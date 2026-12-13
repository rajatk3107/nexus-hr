import { NextRequest } from 'next/server';
import { handleApiError, ok } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { PERMISSIONS } from '@/lib/permissions';
import { listOrgManagers } from '@/lib/services/manager.service';

export const runtime = 'nodejs';

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await ctx.params;
    await requireOrgMembership(req, orgId, [...PERMISSIONS.assignManager]);
    return ok({ managers: await listOrgManagers(orgId) });
  } catch (error) {
    return handleApiError(error);
  }
}
