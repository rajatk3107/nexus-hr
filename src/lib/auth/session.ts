import { v4 as uuidv4 } from 'uuid';
import { NextResponse } from 'next/server';
import { RefreshSession, type IUser } from '@/models';
import {
  hashToken,
  REFRESH_TOKEN_TTL_SEC,
  signAccessToken,
  signRefreshToken,
} from './jwt';
import { attachAuthCookies } from './cookies';

export async function issueSessionTokens(user: IUser) {
  const jti = uuidv4();
  const userId = user._id.toString();

  const [accessToken, refreshToken] = await Promise.all([
    signAccessToken({
      userId,
      email: user.email,
      name: user.name,
    }),
    signRefreshToken({ userId, jti }),
  ]);

  const tokenHash = hashToken(refreshToken);
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_SEC * 1000);

  await RefreshSession.create({
    userId: user._id,
    tokenHash,
    expiresAt,
  });

  return { accessToken, refreshToken };
}

export function attachSessionResponse<T>(
  res: NextResponse<T>,
  accessToken: string,
  refreshToken: string
): NextResponse<T> {
  return attachAuthCookies(res, accessToken, refreshToken) as NextResponse<T>;
}
