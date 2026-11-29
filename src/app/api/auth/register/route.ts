import { NextRequest } from 'next/server';
import { connectDB } from '@/lib/db';
import { handleApiError, HttpError, ok } from '@/lib/api-response';
import { registerSchema } from '@/lib/validators';
import { hashPassword } from '@/lib/auth/password';
import { issueSessionTokens, attachSessionResponse } from '@/lib/auth/session';
import {
  assertNotRateLimited,
  getClientIp,
  recordRateLimitHit,
  REGISTRATIONS_PER_IP,
} from '@/lib/rate-limit';
import { slugify } from '@/lib/utils';
import {
  Organization,
  OrganizationMembership,
  User,
} from '@/models';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = registerSchema.parse(body);

    await connectDB();

    const registerKey = `register:ip:${getClientIp(req)}`;
    await assertNotRateLimited(registerKey, REGISTRATIONS_PER_IP);
    await recordRateLimitHit(registerKey, REGISTRATIONS_PER_IP);

    const existingUser = await User.findOne({ email: parsed.email });
    if (existingUser) {
      throw new HttpError(409, 'An account with this email already exists', 'EMAIL_EXISTS');
    }

    const passwordHash = await hashPassword(parsed.password);
    const user = await User.create({
      name: parsed.name.trim(),
      email: parsed.email,
      passwordHash,
    });

    const baseSlug = slugify(parsed.orgName);
    let slug = baseSlug;
    let suffix = 1;
    while (await Organization.exists({ slug })) {
      slug = `${baseSlug}-${suffix++}`;
    }

    const org = await Organization.create({
      name: parsed.orgName.trim(),
      slug,
      location: parsed.orgLocation || 'Remote',
      timezone: parsed.orgTimezone || 'UTC',
      currency: parsed.orgCurrency,
      symbol: parsed.orgSymbol,
      dailyTargetHours: 8,
      monthlyTargetHours: 176,
      workingDaysPerMonth: 22,
      createdBy: user._id,
    });

    const membership = await OrganizationMembership.create({
      userId: user._id,
      orgId: org._id,
      role: 'SUPER_ADMIN',
      isPrimaryAdmin: true,
      status: 'ACTIVE',
    });

    const { accessToken, refreshToken } = await issueSessionTokens(user);

    const res = ok(
      {
        user: {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
        },
        organization: {
          id: org._id.toString(),
          name: org.name,
          slug: org.slug,
          currency: org.currency,
          symbol: org.symbol,
          timezone: org.timezone,
        },
        membership: {
          id: membership._id.toString(),
          orgId: org._id.toString(),
          role: membership.role,
        },
      },
      201
    );

    return attachSessionResponse(res, accessToken, refreshToken);
  } catch (error) {
    return handleApiError(error);
  }
}
