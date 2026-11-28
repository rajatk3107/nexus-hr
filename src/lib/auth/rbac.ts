import mongoose from 'mongoose';
import { NextRequest } from 'next/server';
import { connectDB } from '@/lib/db';
import { HttpError } from '@/lib/api-response';
import {
  Organization,
  OrganizationMembership,
  User,
  type IOrganization,
  type IOrganizationMembership,
  type IUser,
  type OrgRole,
} from '@/models';
import { ACCESS_COOKIE_NAME } from './cookies';
import { verifyAccessToken } from './jwt';

export const ALL_ADMIN_ROLES: OrgRole[] = [
  'SUPER_ADMIN',
  'HR_ADMIN',
  'PAYROLL_ADMIN',
];

export const ATTENDANCE_ADMIN_ROLES: OrgRole[] = ['SUPER_ADMIN', 'HR_ADMIN'];

export const PAYROLL_ROLES: OrgRole[] = ['SUPER_ADMIN', 'PAYROLL_ADMIN'];

export const EXPORT_ATTENDANCE_ROLES: OrgRole[] = [
  'SUPER_ADMIN',
  'HR_ADMIN',
  'PAYROLL_ADMIN',
];

export const DESK_ROLES: OrgRole[] = ['PUNCH_OPERATOR', 'SUPER_ADMIN'];

export interface AuthenticatedContext {
  userId: string;
  email: string;
  name: string;
}

export interface OrgAuthContext {
  auth: AuthenticatedContext;
  user: IUser;
  membership: IOrganizationMembership;
  org: IOrganization;
}

/**
 * Extract and verify the JWT access token from cookie or Authorization header.
 */
export async function requireAuth(
  req: NextRequest
): Promise<AuthenticatedContext> {
  let token = req.cookies.get(ACCESS_COOKIE_NAME)?.value;

  if (!token) {
    const authHeader = req.headers.get('authorization');
    if (authHeader?.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    }
  }

  if (!token) {
    throw new HttpError(401, 'Authentication required', 'UNAUTHORIZED');
  }

  try {
    const payload = await verifyAccessToken(token);
    return {
      userId: payload.sub,
      email: payload.email,
      name: payload.name,
    };
  } catch {
    throw new HttpError(401, 'Invalid or expired access token', 'TOKEN_EXPIRED');
  }
}

/**
 * Validate:
 * 1. Authenticated user from JWT
 * 2. Active OrganizationMembership for userId + orgId
 * 3. Membership role is in allowedRoles (if provided)
 */
export async function requireOrgMembership(
  req: NextRequest,
  orgId: string,
  allowedRoles?: OrgRole[]
): Promise<OrgAuthContext> {
  const auth = await requireAuth(req);

  if (!mongoose.Types.ObjectId.isValid(orgId)) {
    throw new HttpError(400, 'Invalid organization ID', 'INVALID_ORG_ID');
  }

  await connectDB();

  const [user, membership, org] = await Promise.all([
    User.findById(auth.userId),
    OrganizationMembership.findOne({
      userId: auth.userId,
      orgId,
      status: 'ACTIVE',
    }),
    Organization.findById(orgId),
  ]);

  if (!user) {
    throw new HttpError(401, 'User account not found', 'UNAUTHORIZED');
  }

  if (!org) {
    throw new HttpError(404, 'Organization not found', 'ORG_NOT_FOUND');
  }

  if (!membership) {
    throw new HttpError(
      403,
      'You do not have active access to this organization',
      'FORBIDDEN_TENANT'
    );
  }

  if (allowedRoles && !allowedRoles.includes(membership.role)) {
    throw new HttpError(
      403,
      `Role ${membership.role} is not permitted to perform this action`,
      'FORBIDDEN_ROLE'
    );
  }

  return { auth, user, membership, org };
}
