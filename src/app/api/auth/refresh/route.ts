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

/** Window in which a duplicate refresh is treated as a benign race. */
const ROTATION_GRACE_MS = 30_000;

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
    const now = new Date();

    // Atomically claim the session: only one concurrent request can rotate it.
    const session = await RefreshSession.findOneAndUpdate(
      {
        tokenHash,
        userId: payload.sub,
        revokedAt: null,
        expiresAt: { $gt: now },
      },
      { $set: { revokedAt: now } }
    );

    if (!session) {
      const previous = await RefreshSession.findOne({
        tokenHash,
        userId: payload.sub,
      });
      const rotatedRecently =
        previous?.revokedAt &&
        now.getTime() - new Date(previous.revokedAt).getTime() <=
          ROTATION_GRACE_MS;

      if (rotatedRecently) {
        // A parallel request (another tab) just rotated this token. Its new
        // cookies are already on their way, so don't clear them here.
        return handleApiError(
          new HttpError(401, 'Session was just refreshed', 'REFRESH_RACE')
        );
      }

      // Reuse of an old, rotated token: assume theft, revoke every session.
      if (previous?.revokedAt) {
        await RefreshSession.updateMany(
          { userId: payload.sub, revokedAt: null },
          { $set: { revokedAt: now } }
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

    const tokens = await issueSessionTokens(user);
    const res = ok({ refreshed: true });
    return attachSessionResponse(res, tokens.accessToken, tokens.refreshToken);
  } catch (error) {
    return handleApiError(error);
  }
}
