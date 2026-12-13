import { NextRequest } from 'next/server';
import { connectDB } from '@/lib/db';
import { handleApiError, HttpError, ok } from '@/lib/api-response';
import { requireAuth } from '@/lib/auth/rbac';
import { EmployeeProfile, OrganizationMembership, User } from '@/models';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    await connectDB();

    const user = await User.findById(auth.userId).lean();
    if (!user) {
      throw new HttpError(401, 'User account not found', 'UNAUTHORIZED');
    }

    const [memberships, employeeProfiles] = await Promise.all([
      OrganizationMembership.find({
        userId: user._id,
        status: 'ACTIVE',
      })
        .populate('orgId')
        .lean(),
      EmployeeProfile.find({ userId: user._id, isActive: true })
        .select('_id orgId code name roleTitle department')
        .lean(),
    ]);

    const empByOrg = new Map(
      employeeProfiles.map((e) => [
        e.orgId.toString(),
        {
          id: e._id.toString(),
          code: e.code,
          name: e.name,
          roleTitle: e.roleTitle,
          department: e.department,
        },
      ])
    );

    const formattedMemberships = memberships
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
          includeOvertime?: boolean;
          overtimeMultiplier?: number;
          punchButtonPlacement?: 'BESIDE_NAME' | 'INSIDE_EMPLOYEE';
        };
        const orgIdStr = org._id.toString();
        return {
          id: m._id.toString(),
          orgId: orgIdStr,
          role: m.role,
          isPrimaryAdmin: m.isPrimaryAdmin,
          employeeProfile: empByOrg.get(orgIdStr) || null,
          organization: {
            id: orgIdStr,
            name: org.name,
            slug: org.slug,
            location: org.location,
            timezone: org.timezone,
            currency: org.currency,
            symbol: org.symbol,
            dailyTargetHours: org.dailyTargetHours,
            monthlyTargetHours: org.monthlyTargetHours,
            workingDaysPerMonth: org.workingDaysPerMonth,
            includeOvertime: org.includeOvertime ?? false,
            overtimeMultiplier: org.overtimeMultiplier ?? 1,
            punchButtonPlacement: org.punchButtonPlacement ?? 'BESIDE_NAME',
          },
        };
      });

    return ok({
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
      },
      memberships: formattedMemberships,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
