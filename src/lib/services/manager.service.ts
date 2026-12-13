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

export interface ManagerRef {
  userId: string;
  name: string;
  /** Still holds an ACTIVE MANAGER membership in this org. */
  active: boolean;
}

/**
 * Batch-resolve manager references for employee rows (two queries total,
 * regardless of row count). Unknown users are omitted from the map.
 */
export async function resolveManagerRefs(
  orgId: string,
  managerUserIds: Array<mongoose.Types.ObjectId | string | null | undefined>
): Promise<Map<string, ManagerRef>> {
  const ids = [
    ...new Set(
      managerUserIds.filter((id): id is mongoose.Types.ObjectId | string => !!id).map(String)
    ),
  ];
  const refs = new Map<string, ManagerRef>();
  if (ids.length === 0) return refs;

  await connectDB();
  const [users, activeMemberships] = await Promise.all([
    User.find({ _id: { $in: ids } }).select('name').lean(),
    OrganizationMembership.find({
      orgId,
      userId: { $in: ids },
      role: 'MANAGER',
      status: 'ACTIVE',
    })
      .select('userId')
      .lean(),
  ]);
  const activeIds = new Set(activeMemberships.map((m) => m.userId.toString()));
  for (const u of users) {
    const userId = u._id.toString();
    refs.set(userId, { userId, name: u.name, active: activeIds.has(userId) });
  }
  return refs;
}

export function managerRefFor(
  refs: Map<string, ManagerRef>,
  managerUserId: mongoose.Types.ObjectId | string | null | undefined
): ManagerRef | null {
  return managerUserId ? refs.get(managerUserId.toString()) ?? null : null;
}
