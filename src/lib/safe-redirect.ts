/**
 * Validate a post-login `?next=` target. Only same-site app pages under
 * /org/ are allowed: anything else (absolute or protocol-relative URLs,
 * backslash tricks, path traversal, API routes) returns null, so it can't
 * become an open redirect.
 */
export function getSafeNextPath(next: string | null | undefined): string | null {
  if (!next || !next.startsWith('/org/')) return null;
  if (next.startsWith('//') || next.includes('\\')) return null;
  try {
    const url = new URL(next, 'http://nexushr.local');
    if (url.origin !== 'http://nexushr.local') return null;
    if (!url.pathname.startsWith('/org/')) return null;
    return `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}
