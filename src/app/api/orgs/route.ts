import { NextRequest } from 'next/server';
import { connectDB } from '@/lib/db';
import { handleApiError, HttpError, ok } from '@/lib/api-response';
import { requireAuth } from '@/lib/auth/rbac';
import { createOrgSchema } from '@/lib/validators';
import { slugify } from '@/lib/utils';
import { Organization, OrganizationMembership } from '@/models';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    await connectDB();

    const memberships = await OrganizationMembership.find({
      userId: auth.userId,
      status: 'ACTIVE',
    })
      .populate('orgId')
      .lean();

    // PUNCH_OPERATOR-only users cannot list/switch organizations freely
    const hasNonPunchRole = memberships.some(
      (m) => m.role !== 'PUNCH_OPERATOR'
    );
    if (memberships.length > 0 && !hasNonPunchRole) {
      // Return only their single assigned org for bootstrap, or deny org-list?
      // Spec: PUNCH_OPERATOR cannot switch/create orgs; /api/auth/me gives their assigned org.
      throw new HttpError(
        403,
        'Punch Operators cannot browse or switch organizations',
        'FORBIDDEN_ROLE'
      );
    }

    const orgs = memberships
      .filter((m) => m.orgId)
      .map((m) => {
        const org = m.orgId as unknown as {
          _id: { toString(): string };
          name: string;
          slug: string;
          location: string;
          timezone: string;
          currency: string;
          symbol: string;
          dailyTargetHours: number;
          monthlyTargetHours: number;
          workingDaysPerMonth: number;
          punchButtonPlacement?: 'BESIDE_NAME' | 'INSIDE_EMPLOYEE';
        };
        return {
          id: org._id.toString(),
          name: org.name,
          slug: org.slug,
          location: org.location,
          timezone: org.timezone,
          currency: org.currency,
          symbol: org.symbol,
          dailyTargetHours: org.dailyTargetHours,
          monthlyTargetHours: org.monthlyTargetHours,
          workingDaysPerMonth: org.workingDaysPerMonth,
          punchButtonPlacement: org.punchButtonPlacement ?? 'BESIDE_NAME',
          role: m.role,
          isPrimaryAdmin: m.isPrimaryAdmin,
        };
      });

    return ok({ organizations: orgs });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    const body = await req.json();
    const parsed = createOrgSchema.parse(body);

    await connectDB();

    // Check if user is restricted to PUNCH_OPERATOR or EMPLOYEE only
    const existingMemberships = await OrganizationMembership.find({
      userId: auth.userId,
      status: 'ACTIVE',
    }).lean();

    const isOnlyRestricted =
      existingMemberships.length > 0 &&
      existingMemberships.every(
        (m) => m.role === 'PUNCH_OPERATOR' || m.role === 'EMPLOYEE'
      );
    const hasPunchOperatorRole = existingMemberships.some(
      (m) => m.role === 'PUNCH_OPERATOR'
    );
    const hasSuperAdmin = existingMemberships.some(
      (m) => m.role === 'SUPER_ADMIN'
    );

    if (hasPunchOperatorRole && !hasSuperAdmin) {
      throw new HttpError(
        403,
        'Punch Operators cannot create organizations',
        'FORBIDDEN_ROLE'
      );
    }
    if (isOnlyRestricted && !hasSuperAdmin) {
      throw new HttpError(
        403,
        'Only administrators can create new organizations',
        'FORBIDDEN_ROLE'
      );
    }

    const baseSlug = slugify(parsed.name);
    let slug = baseSlug;
    let suffix = 1;
    while (await Organization.exists({ slug })) {
      slug = `${baseSlug}-${suffix++}`;
    }

    const org = await Organization.create({
      name: parsed.name.trim(),
      slug,
      location: parsed.location.trim(),
      timezone: parsed.timezone,
      currency: parsed.currency,
      symbol: parsed.symbol,
      dailyTargetHours: parsed.dailyTargetHours,
      monthlyTargetHours: parsed.monthlyTargetHours,
      workingDaysPerMonth: parsed.workingDaysPerMonth,
      createdBy: auth.userId,
    });

    const membership = await OrganizationMembership.create({
      userId: auth.userId,
      orgId: org._id,
      role: 'SUPER_ADMIN',
      isPrimaryAdmin: true,
      status: 'ACTIVE',
    });

    return ok(
      {
        organization: {
          id: org._id.toString(),
          name: org.name,
          slug: org.slug,
          location: org.location,
          timezone: org.timezone,
          currency: org.currency,
          symbol: org.symbol,
          dailyTargetHours: org.dailyTargetHours,
          monthlyTargetHours: org.monthlyTargetHours,
          workingDaysPerMonth: org.workingDaysPerMonth,
          punchButtonPlacement: org.punchButtonPlacement ?? 'BESIDE_NAME',
        },
        membership: {
          id: membership._id.toString(),
          orgId: org._id.toString(),
          role: membership.role,
          isPrimaryAdmin: membership.isPrimaryAdmin,
        },
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
