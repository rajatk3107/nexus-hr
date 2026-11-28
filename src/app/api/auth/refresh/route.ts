import { NextRequest } from 'next/server';
import { connectDB } from '@/lib/db';
import { handleApiError, HttpError, ok } from '@/lib/api-response';
import {
  clearAuthCookies,
  REFRESH_COOKIE_NAME,
} from '@/lib/auth/cookies';
import { hashToken, verifyRefreshToken } from '@/lib/auth/jwt';
import { issueSessionTokens, attachSessionResponse } from '@/lib/auth/session';
import { RefreshSession, User } from '@/models';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const refreshToken = req.cookies.get(REFRESH_COOKIE_NAME)?.value;
    if (!refreshToken) {
      throw new HttpError(401, 'Refresh token missing', 'NO_REFRESH_TOKEN');
    }

    let payload;
    try {
      payload = await verifyRefreshToken(refreshToken);
    } catch {
      const res = handleApiError(
        new HttpError(401, 'Invalid or expired refresh token', 'INVALID_REFRESH')
      );
      return clearAuthCookies(res);
    }

    await connectDB();

    const tokenHash = hashToken(refreshToken);
    const session = await RefreshSession.findOne({
      tokenHash,
      userId: payload.sub,
    });

    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      // Reuse detection: if token was already revoked, revoke all sessions for this user
      if (session?.revokedAt) {
        await RefreshSession.updateMany(
          { userId: payload.sub, revokedAt: null },
          { $set: { revokedAt: new Date() } }
        );
      }
      const res = handleApiError(
        new HttpError(401, 'Refresh session expired or revoked', 'SESSION_REVOKED')
      );
      return clearAuthCookies(res);
    }

    const user = await User.findById(payload.sub);
    if (!user) {
      const res = handleApiError(
        new HttpError(401, 'User account not found', 'UNAUTHORIZED')
      );
      return clearAuthCookies(res);
    }

    // Rotate: revoke old refresh session and issue new pair
    session.revokedAt = new Date();
    await session.save();

    const tokens = await issueSessionTokens(user);
    const res = ok({ refreshed: true });
    return attachSessionResponse(res, tokens.accessToken, tokens.refreshToken);
  } catch (error) {
    return handleApiError(error);
  }
}
