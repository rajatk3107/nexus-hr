import { NextRequest } from 'next/server';
import { handleApiError, ok } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { PERMISSIONS } from '@/lib/permissions';
import { updateOrgPolicySchema } from '@/lib/validators';
import { CURRENCY_SYMBOLS } from '@/lib/domain/salary';
import { EmployeeProfile } from '@/models';

export const runtime = 'nodejs';

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await ctx.params;
    const { org } = await requireOrgMembership(req, orgId, [
      ...PERMISSIONS.managePolicy,
    ]);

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
    if (parsed.includeOvertime !== undefined) {
      org.includeOvertime = parsed.includeOvertime;
    }
    if (parsed.overtimeMultiplier !== undefined) {
      org.overtimeMultiplier = parsed.overtimeMultiplier;
    }

    if (parsed.punchButtonPlacement !== undefined) {
      org.punchButtonPlacement = parsed.punchButtonPlacement;
    }

    if (parsed.currency !== undefined) {
      org.currency = parsed.currency;
      org.symbol = CURRENCY_SYMBOLS[parsed.currency];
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
        includeOvertime: org.includeOvertime ?? false,
        overtimeMultiplier: org.overtimeMultiplier ?? 1,
        punchButtonPlacement: org.punchButtonPlacement ?? 'BESIDE_NAME',
        currency: org.currency,
        symbol: org.symbol,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
