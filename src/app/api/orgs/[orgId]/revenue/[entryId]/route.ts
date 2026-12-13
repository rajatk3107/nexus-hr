import { NextRequest } from 'next/server';
import { handleApiError, ok } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { PERMISSIONS } from '@/lib/permissions';
import {
  deleteRevenueEntry,
  updateRevenueEntry,
} from '@/lib/services/revenue.service';
import { revenueUpdateSchema } from '@/lib/validators';

export const runtime = 'nodejs';

type Params = { params: Promise<{ orgId: string; entryId: string }> };

export async function PATCH(req: NextRequest, ctx: Params) {
  try {
    const { orgId, entryId } = await ctx.params;
    const access = await requireOrgMembership(req, orgId, [
      ...PERMISSIONS.writeRevenue,
    ]);
    const patch = revenueUpdateSchema.parse(await req.json());
    const entry = await updateRevenueEntry(access, entryId, patch);
    return ok({ entry });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(req: NextRequest, ctx: Params) {
  try {
    const { orgId, entryId } = await ctx.params;
    const access = await requireOrgMembership(req, orgId, [
      ...PERMISSIONS.writeRevenue,
    ]);
    await deleteRevenueEntry(access, entryId);
    return ok({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
