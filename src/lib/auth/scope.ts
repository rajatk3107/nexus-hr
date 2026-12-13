import mongoose, { Types } from 'mongoose';
import { HttpError } from '@/lib/api-response';
import { connectDB } from '@/lib/db';
import { isScopedRole } from '@/lib/permissions';
import { EmployeeProfile, type IEmployeeProfile } from '@/models';
import type { OrgAuthContext } from './rbac';

function isScoped(ctx: OrgAuthContext): boolean {
  return isScopedRole(ctx.membership.role);
}

/** Filter for EmployeeProfile queries; scoped roles only see their assignees. */
export function employeeScopeFilter(ctx: OrgAuthContext): {
  orgId: Types.ObjectId;
  managerUserId?: Types.ObjectId;
} {
  const orgId = new Types.ObjectId(ctx.org._id.toString());
  if (isScoped(ctx)) {
    return { orgId, managerUserId: new Types.ObjectId(ctx.auth.userId) };
  }
  return { orgId };
}

/** Employee ids visible to the caller; null means unrestricted. */
export async function scopedEmployeeIds(
  ctx: OrgAuthContext
): Promise<Types.ObjectId[] | null> {
  if (!isScoped(ctx)) return null;
  await connectDB();
  const rows = await EmployeeProfile.find(employeeScopeFilter(ctx))
    .select('_id')
    .lean();
  return rows.map((r) => r._id);
}

/** Filter for AttendanceDay-style queries keyed by employeeId. */
export async function dayScopeFilter(ctx: OrgAuthContext): Promise<{
  orgId: Types.ObjectId;
  employeeId?: { $in: Types.ObjectId[] };
}> {
  const orgId = new Types.ObjectId(ctx.org._id.toString());
  const ids = await scopedEmployeeIds(ctx);
  return ids === null ? { orgId } : { orgId, employeeId: { $in: ids } };
}

/** Load an employee the caller may access; out-of-scope is 404, never 403. */
export async function assertEmployeeInScope(
  ctx: OrgAuthContext,
  employeeId: string,
  opts?: { activeOnly?: boolean; select?: string }
): Promise<IEmployeeProfile> {
  if (!mongoose.Types.ObjectId.isValid(employeeId)) {
    throw new HttpError(400, 'Invalid employee ID', 'INVALID_EMPLOYEE_ID');
  }
  await connectDB();
  const query: Record<string, unknown> = {
    ...employeeScopeFilter(ctx),
    _id: employeeId,
  };
  if (opts?.activeOnly) query.isActive = true;
  const find = EmployeeProfile.findOne(query);
  if (opts?.select) find.select(opts.select);
  const employee = await find;
  if (!employee) throw new HttpError(404, 'Employee not found', 'NOT_FOUND');
  return employee;
}
