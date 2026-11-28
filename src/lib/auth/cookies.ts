import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  ACCESS_TOKEN_TTL_SEC,
  REFRESH_TOKEN_TTL_SEC,
} from './jwt';

export const ACCESS_COOKIE_NAME = 'nexushr_access';
export const REFRESH_COOKIE_NAME = 'nexushr_refresh';

const isProd = process.env.NODE_ENV === 'production';

export function attachAuthCookies(
  res: NextResponse,
  accessToken: string,
  refreshToken: string
): NextResponse {
  res.cookies.set(ACCESS_COOKIE_NAME, accessToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: ACCESS_TOKEN_TTL_SEC,
  });

  res.cookies.set(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: REFRESH_TOKEN_TTL_SEC,
  });

  return res;
}

export function clearAuthCookies(res: NextResponse): NextResponse {
  res.cookies.set(ACCESS_COOKIE_NAME, '', {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });

  res.cookies.set(REFRESH_COOKIE_NAME, '', {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });

  return res;
}

export async function readCookies() {
  const store = await cookies();
  return {
    accessToken: store.get(ACCESS_COOKIE_NAME)?.value,
    refreshToken: store.get(REFRESH_COOKIE_NAME)?.value,
  };
}
