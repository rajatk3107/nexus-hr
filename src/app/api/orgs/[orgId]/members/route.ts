import mongoose from 'mongoose';
import { NextRequest } from 'next/server';
import { handleApiError, HttpError, ok } from '@/lib/api-response';
import { hashPassword } from '@/lib/auth/password';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { addMemberSchema } from '@/lib/validators';
import {
  assertEmployeeCodeFree,
  createEmployeeProfile,
} from '@/lib/services/employee.service';
import { EmployeeProfile, OrganizationMembership, User } from '@/models';

export const runtime = 'nodejs';

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await ctx.params;
    await requireOrgMembership(req, orgId, ['SUPER_ADMIN']);

    const memberships = await OrganizationMembership.find({
      orgId,
      status: { $ne: 'DISABLED' },
    })
      .populate('userId', 'name email')
      .sort({ isPrimaryAdmin: -1, createdAt: 1 })
      .lean();

    const members = memberships
      .filter((m) => m.userId)
      .map((m) => {
        const u = m.userId as unknown as {
          _id: { toString(): string };
          name: string;
          email: string;
        };
        return {
          id: m._id.toString(),
          userId: u._id.toString(),
          name: u.name,
          email: u.email,
          role: m.role,
          isPrimaryAdmin: m.isPrimaryAdmin,
          status: m.status,
          createdAt: m.createdAt,
        };
      });

    return ok({ members });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await ctx.params;
    const { org } = await requireOrgMembership(req, orgId, ['SUPER_ADMIN']);

    const body = await req.json();
    const parsed = addMemberSchema.parse(body);

    // Employees also need an employee record. Check everything that can fail
    // before any login is created, so a refusal leaves nothing behind.
    const existingProfile =
      parsed.role === 'EMPLOYEE'
        ? await EmployeeProfile.findOne({ orgId, email: parsed.email })
        : null;
    if (parsed.role === 'EMPLOYEE' && !existingProfile) {
      if (!parsed.employee) {
        throw new HttpError(
          400,
          'An employee code is required to add a new employee',
          'EMPLOYEE_CODE_REQUIRED'
        );
      }
      await assertEmployeeCodeFree(orgId, parsed.employee.code);
    }

    let user = await User.findOne({ email: parsed.email });
    if (
      existingProfile?.userId &&
      (!user || existingProfile.userId.toString() !== user._id.toString())
    ) {
      throw new HttpError(
        409,
        'That employee record is already linked to a different login',
        'PROFILE_ALREADY_LINKED'
      );
    }
    const createdNewAccount = !user;
    if (!user) {
      // Never fall back to a shared default password: a new account must
      // be created with an explicit, policy-compliant password.
      if (!parsed.password) {
        throw new HttpError(
          400,
          'A password is required to create a new account for this email',
          'PASSWORD_REQUIRED'
        );
      }
      const passwordHash = await hashPassword(parsed.password);
      user = await User.create({
        name: parsed.name,
        email: parsed.email,
        passwordHash,
      });
    }

    const existing = await OrganizationMembership.findOne({
      userId: user._id,
      orgId,
    });

    if (existing?.isPrimaryAdmin && parsed.role !== 'SUPER_ADMIN') {
      throw new HttpError(
        400,
        'The primary Super Admin role cannot be changed',
        'CANNOT_CHANGE_PRIMARY'
      );
    }

    const confirmedUser = user;
    async function ensureEmployeeRecord(): Promise<string | null> {
      if (parsed.role !== 'EMPLOYEE') return null;
      if (existingProfile) {
        if (!existingProfile.userId) {
          existingProfile.userId = confirmedUser._id;
          await existingProfile.save();
        }
        return existingProfile._id.toString();
      }
      const created = await createEmployeeProfile({
        org,
        userId: confirmedUser._id,
        input: {
          name: parsed.name,
          email: parsed.email,
          code: parsed.employee!.code,
          roleTitle: parsed.employee!.roleTitle,
          department: parsed.employee!.department,
        },
      });
      return created._id.toString();
    }

    if (existing) {
      const wasActive = existing.status === 'ACTIVE';
      existing.role = parsed.role;
      existing.status = 'ACTIVE';
      await existing.save();
      const employeeId = await ensureEmployeeRecord();
      return ok(
        {
          createdNewAccount,
          employeeId,
          member: {
            id: existing._id.toString(),
            userId: user._id.toString(),
            name: user.name,
            email: user.email,
            role: existing.role,
            isPrimaryAdmin: existing.isPrimaryAdmin,
            status: existing.status,
          },
        },
        wasActive ? 200 : 201
      );
    }

    const membership = await OrganizationMembership.create({
      userId: user._id,
      orgId,
      role: parsed.role,
      isPrimaryAdmin: false,
      status: 'ACTIVE',
    });
    const employeeId = await ensureEmployeeRecord();

    return ok(
      {
        createdNewAccount,
        employeeId,
        member: {
          id: membership._id.toString(),
          userId: user._id.toString(),
          name: user.name,
          email: user.email,
          role: membership.role,
          isPrimaryAdmin: membership.isPrimaryAdmin,
          status: membership.status,
        },
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await ctx.params;
    const { auth } = await requireOrgMembership(req, orgId, ['SUPER_ADMIN']);

    const url = new URL(req.url);
    let membershipId = url.searchParams.get('membershipId');
    if (!membershipId) {
      try {
        const body = await req.json();
        membershipId = body?.membershipId;
      } catch {
        // ignore empty body
      }
    }

    if (!membershipId || !mongoose.Types.ObjectId.isValid(membershipId)) {
      throw new HttpError(400, 'Valid membershipId is required', 'INVALID_ID');
    }

    const target = await OrganizationMembership.findOne({
      _id: membershipId,
      orgId,
    });
    if (!target) {
      throw new HttpError(404, 'Member not found in this organization', 'NOT_FOUND');
    }

    if (target.isPrimaryAdmin) {
      throw new HttpError(
        400,
        'Cannot remove the primary Super Admin of an organization',
        'CANNOT_REMOVE_PRIMARY'
      );
    }

    if (target.userId.toString() === auth.userId) {
      throw new HttpError(400, 'You cannot remove your own membership', 'SELF_REMOVE');
    }

    await OrganizationMembership.deleteOne({ _id: target._id });

    return ok({ removed: true, membershipId });
  } catch (error) {
    return handleApiError(error);
  }
}
