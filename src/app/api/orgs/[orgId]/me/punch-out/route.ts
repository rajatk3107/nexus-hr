import { NextRequest } from 'next/server';
import { handleApiError, HttpError, ok } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import {
  deriveLiveDayMetrics,
  performPunchOut,
} from '@/lib/services/attendance.service';
import { punchOutSchema } from '@/lib/validators';
import { EmployeeProfile, type OrgRole } from '@/models';

export const runtime = 'nodejs';

const SELF_SERVICE_ROLES: OrgRole[] = [
  'EMPLOYEE',
  'SUPER_ADMIN',
  'HR_ADMIN',
  'PAYROLL_ADMIN',
];

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await ctx.params;
    const { auth, org } = await requireOrgMembership(
      req,
      orgId,
      SELF_SERVICE_ROLES
    );

    const body = await req.json();
    const parsed = punchOutSchema.parse(body);

    const employee = await EmployeeProfile.findOne({
      orgId,
      userId: auth.userId,
      isActive: true,
    });

    if (!employee) {
      throw new HttpError(
        404,
        'No employee profile linked to your account in this organization',
        'EMPLOYEE_PROFILE_NOT_FOUND'
      );
    }

    const { day, dateKey } = await performPunchOut({
      org,
      employeeId: employee._id.toString(),
      breakReason: parsed.breakReason,
      recordedByUserId: auth.userId,
      source: 'SELF',
    });

    return ok({
      dateKey,
      live: deriveLiveDayMetrics(day),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
