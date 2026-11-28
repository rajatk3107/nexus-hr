import { NextRequest } from 'next/server';
import { handleApiError, HttpError, ok } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { computeSalary } from '@/lib/domain/salary';
import { EmployeeProfile, type OrgRole } from '@/models';

export const runtime = 'nodejs';

const SELF_SERVICE_ROLES: OrgRole[] = [
  'EMPLOYEE',
  'SUPER_ADMIN',
  'HR_ADMIN',
  'PAYROLL_ADMIN',
];

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await ctx.params;
    const { auth } = await requireOrgMembership(req, orgId, SELF_SERVICE_ROLES);

    const employee = await EmployeeProfile.findOne({
      orgId,
      userId: auth.userId,
      isActive: true,
    }).lean();

    if (!employee) {
      throw new HttpError(
        404,
        'No employee profile linked to your account in this organization',
        'EMPLOYEE_PROFILE_NOT_FOUND'
      );
    }

    return ok({
      employee: {
        id: employee._id.toString(),
        code: employee.code,
        name: employee.name,
        roleTitle: employee.roleTitle,
        department: employee.department,
      },
      salary: employee.salary,
      computedSalary: computeSalary(employee.salary),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
