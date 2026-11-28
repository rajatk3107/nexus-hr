import { NextRequest } from 'next/server';
import { connectDB } from '@/lib/db';
import { handleApiError, ok } from '@/lib/api-response';
import {
  clearAuthCookies,
  REFRESH_COOKIE_NAME,
} from '@/lib/auth/cookies';
import { hashToken } from '@/lib/auth/jwt';
import { RefreshSession } from '@/models';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const refreshToken = req.cookies.get(REFRESH_COOKIE_NAME)?.value;
    if (refreshToken) {
      await connectDB();
      const tokenHash = hashToken(refreshToken);
      await RefreshSession.updateOne(
        { tokenHash, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
    }

    const res = ok({ loggedOut: true });
    return clearAuthCookies(res);
  } catch (error) {
    return handleApiError(error);
  }
}
