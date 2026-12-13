import mongoose from 'mongoose';
import { HttpError } from '@/lib/api-response';
import { connectDB } from '@/lib/db';
import { OrganizationMembership, User } from '@/models';

export interface ManagerOption {
  userId: string;
  name: string;
  email: string;
}

/** Users with an ACTIVE MANAGER membership in the org, sorted by name. */
export async function listOrgManagers(orgId: string): Promise<ManagerOption[]> {
  await connectDB();
  const memberships = await OrganizationMembership.find({
    orgId,
    role: 'MANAGER',
    status: 'ACTIVE',
  }).lean();
  if (memberships.length === 0) return [];

  const users = await User.find({
    _id: { $in: memberships.map((m) => m.userId) },
  }).lean();

  return users
    .map((u) => ({ userId: u._id.toString(), name: u.name, email: u.email }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** `null` (no manager) is always valid; otherwise must be an active org MANAGER. */
export async function assertAssignableManager(
  orgId: string,
  userId: string | null
): Promise<void> {
  if (userId === null) return;
  const invalid = () =>
    new HttpError(
      400,
      'Selected user is not an active manager in this organization',
      'INVALID_MANAGER'
    );
  if (!mongoose.Types.ObjectId.isValid(userId)) throw invalid();
  await connectDB();
  const membership = await OrganizationMembership.exists({
    orgId,
    userId,
    role: 'MANAGER',
    status: 'ACTIVE',
  });
  if (!membership) throw invalid();
}
