import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const ACCESS_COOKIE = 'nexushr_access';
const REFRESH_COOKIE = 'nexushr_refresh';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Defense-in-depth CSRF check (on top of SameSite=Lax cookies): browsers
 * always send Origin on cross-site state-changing requests, so reject any
 * mutating API call whose Origin doesn't match this host.
 */
function isCrossOriginMutation(request: NextRequest): boolean {
  if (SAFE_METHODS.has(request.method)) return false;
  const origin = request.headers.get('origin');
  if (!origin) return false; // same-origin fetches in some browsers, server-to-server
  try {
    return new URL(origin).host !== request.nextUrl.host;
  } catch {
    return true;
  }
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith('/api/')) {
    if (isCrossOriginMutation(request)) {
      return NextResponse.json(
        {
          data: null,
          error: { message: 'Cross-origin request blocked', code: 'CSRF_BLOCKED' },
        },
        { status: 403 }
      );
    }
    return NextResponse.next();
  }

  const hasSessionCookie =
    Boolean(request.cookies.get(ACCESS_COOKIE)?.value) ||
    Boolean(request.cookies.get(REFRESH_COOKIE)?.value);

  if (pathname.startsWith('/org') && !hasSessionCookie) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/org/:path*', '/api/:path*'],
};
