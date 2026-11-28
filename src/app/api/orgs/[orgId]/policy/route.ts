import { NextRequest } from 'next/server';
import { handleApiError, ok } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { updateOrgPolicySchema } from '@/lib/validators';
import { EmployeeProfile } from '@/models';

export const runtime = 'nodejs';

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await ctx.params;
    const { org } = await requireOrgMembership(req, orgId, ['SUPER_ADMIN']);

    const body = await req.json();
    const parsed = updateOrgPolicySchema.parse(body);

    if (parsed.dailyTargetHours !== undefined) {
      org.dailyTargetHours = parsed.dailyTargetHours;
    }
    if (parsed.monthlyTargetHours !== undefined) {
      org.monthlyTargetHours = parsed.monthlyTargetHours;
    }
    if (parsed.workingDaysPerMonth !== undefined) {
      org.workingDaysPerMonth = parsed.workingDaysPerMonth;
    }

    await org.save();

    // Update active employees' default targets to match org policy if requested
    if (
      parsed.dailyTargetHours !== undefined ||
      parsed.monthlyTargetHours !== undefined
    ) {
      const updateFields: Record<string, number> = {};
      if (parsed.dailyTargetHours !== undefined) {
        updateFields.dailyTargetHours = parsed.dailyTargetHours;
      }
      if (parsed.monthlyTargetHours !== undefined) {
        updateFields.monthlyTargetHours = parsed.monthlyTargetHours;
      }
      await EmployeeProfile.updateMany(
        { orgId: org._id, isActive: true },
        { $set: updateFields }
      );
    }

    return ok({
      organization: {
        id: org._id.toString(),
        name: org.name,
        dailyTargetHours: org.dailyTargetHours,
        monthlyTargetHours: org.monthlyTargetHours,
        workingDaysPerMonth: org.workingDaysPerMonth,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
