import { NextRequest } from 'next/server';
import { connectDB } from '@/lib/db';
import { handleApiError, HttpError, ok } from '@/lib/api-response';
import { loginSchema } from '@/lib/validators';
import { hashPassword, verifyPassword } from '@/lib/auth/password';
import {
  assertNotRateLimited,
  clearRateLimit,
  getClientIp,
  LOGIN_FAILURES_PER_ACCOUNT,
  LOGIN_FAILURES_PER_IP,
  recordRateLimitHit,
} from '@/lib/rate-limit';
import { issueSessionTokens, attachSessionResponse } from '@/lib/auth/session';
import { OrganizationMembership, User } from '@/models';

export const runtime = 'nodejs';

// A real bcrypt hash (same cost as user hashes) compared against when the
// email is unknown, so response time doesn't reveal which emails exist.
let dummyHashPromise: Promise<string> | null = null;
function getDummyHash() {
  dummyHashPromise ??= hashPassword(crypto.randomUUID());
  return dummyHashPromise;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.parse(body);

    await connectDB();

    const ip = getClientIp(req);
    const accountKey = `login:account:${ip}:${parsed.email}`;
    const ipKey = `login:ip:${ip}`;
    await assertNotRateLimited(accountKey, LOGIN_FAILURES_PER_ACCOUNT);
    await assertNotRateLimited(ipKey, LOGIN_FAILURES_PER_IP);

    const user = await User.findOne({ email: parsed.email });
    const valid = await verifyPassword(
      parsed.password,
      user?.passwordHash ?? (await getDummyHash())
    );
    if (!user || !valid) {
      await Promise.all([
        recordRateLimitHit(accountKey, LOGIN_FAILURES_PER_ACCOUNT),
        recordRateLimitHit(ipKey, LOGIN_FAILURES_PER_IP),
      ]);
      throw new HttpError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
    }
    await clearRateLimit(accountKey);

    const memberships = await OrganizationMembership.find({
      userId: user._id,
      status: 'ACTIVE',
    })
      .populate('orgId')
      .lean();

    const { accessToken, refreshToken } = await issueSessionTokens(user);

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
        return {
          id: m._id.toString(),
          orgId: org._id.toString(),
          role: m.role,
          isPrimaryAdmin: m.isPrimaryAdmin,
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
            includeOvertime: org.includeOvertime ?? false,
            overtimeMultiplier: org.overtimeMultiplier ?? 1,
            punchButtonPlacement: org.punchButtonPlacement ?? 'BESIDE_NAME',
          },
        };
      });

    const res = ok({
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
      },
      memberships: formattedMemberships,
    });

    return attachSessionResponse(res, accessToken, refreshToken);
  } catch (error) {
    return handleApiError(error);
  }
}
