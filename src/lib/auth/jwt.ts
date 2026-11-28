import { SignJWT, jwtVerify } from 'jose';
import crypto from 'crypto';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  name: string;
  type: 'access';
}

export interface RefreshTokenPayload {
  sub: string;
  jti: string;
  type: 'refresh';
}

function getAccessSecret(): Uint8Array {
  const secret =
    process.env.JWT_ACCESS_SECRET ||
    (process.env.NODE_ENV !== 'production'
      ? 'nexushr-dev-access-secret-minimum-32-characters-long'
      : '');
  if (!secret) {
    throw new Error('JWT_ACCESS_SECRET is not configured');
  }
  return new TextEncoder().encode(secret);
}

function getRefreshSecret(): Uint8Array {
  const secret =
    process.env.JWT_REFRESH_SECRET ||
    (process.env.NODE_ENV !== 'production'
      ? 'nexushr-dev-refresh-secret-minimum-32-characters-long'
      : '');
  if (!secret) {
    throw new Error('JWT_REFRESH_SECRET is not configured');
  }
  return new TextEncoder().encode(secret);
}

export const ACCESS_TOKEN_TTL_SEC = 15 * 60; // 15 minutes
export const REFRESH_TOKEN_TTL_SEC = 7 * 24 * 60 * 60; // 7 days

export async function signAccessToken(payload: {
  userId: string;
  email: string;
  name: string;
}): Promise<string> {
  return new SignJWT({
    email: payload.email,
    name: payload.name,
    type: 'access',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(payload.userId)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_TTL_SEC}s`)
    .sign(getAccessSecret());
}

export async function verifyAccessToken(
  token: string
): Promise<AccessTokenPayload> {
  const { payload } = await jwtVerify(token, getAccessSecret());
  if (payload.type !== 'access' || !payload.sub) {
    throw new Error('Invalid access token');
  }
  return {
    sub: payload.sub,
    email: String(payload.email || ''),
    name: String(payload.name || ''),
    type: 'access',
  };
}

export async function signRefreshToken(payload: {
  userId: string;
  jti: string;
}): Promise<string> {
  return new SignJWT({
    jti: payload.jti,
    type: 'refresh',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(payload.userId)
    .setIssuedAt()
    .setExpirationTime(`${REFRESH_TOKEN_TTL_SEC}s`)
    .sign(getRefreshSecret());
}

export async function verifyRefreshToken(
  token: string
): Promise<RefreshTokenPayload> {
  const { payload } = await jwtVerify(token, getRefreshSecret());
  if (payload.type !== 'refresh' || !payload.sub || !payload.jti) {
    throw new Error('Invalid refresh token');
  }
  return {
    sub: payload.sub,
    jti: String(payload.jti),
    type: 'refresh',
  };
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
