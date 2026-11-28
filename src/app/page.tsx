import { redirect } from 'next/navigation';
import { readCookies } from '@/lib/auth/cookies';
import { verifyAccessToken, verifyRefreshToken } from '@/lib/auth/jwt';
import { connectDB } from '@/lib/db';
import { OrganizationMembership } from '@/models';

export default async function HomePage() {
  const { accessToken, refreshToken } = await readCookies();
  let userId: string | null = null;

  if (accessToken) {
    try {
      const payload = await verifyAccessToken(accessToken);
      userId = payload.sub;
    } catch {
      // fall through to refresh token check
    }
  }

  if (!userId && refreshToken) {
    try {
      const payload = await verifyRefreshToken(refreshToken);
      userId = payload.sub;
    } catch {
      // unauthenticated
    }
  }

  if (!userId) {
    redirect('/login');
  }

  await connectDB();
  const membership = await OrganizationMembership.findOne({
    userId,
    status: 'ACTIVE',
  })
    .sort({ createdAt: 1 })
    .lean();

  if (!membership) {
    redirect('/login');
  }

  const orgId = membership.orgId.toString();
  if (membership.role === 'PUNCH_OPERATOR') {
    redirect(`/org/${orgId}/desk`);
  }
  if (membership.role === 'EMPLOYEE') {
    redirect(`/org/${orgId}/me/punch`);
  }
  if (membership.role === 'PAYROLL_ADMIN') {
    redirect(`/org/${orgId}/payroll`);
  }
  redirect(`/org/${orgId}/dashboard`);
}
