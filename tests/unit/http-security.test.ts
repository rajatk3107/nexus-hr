import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import nextConfig from '../../next.config';
import { proxy } from '@/proxy';

describe('security response headers', () => {
  it('applies CSP, anti-framing, HSTS and related headers to every route', async () => {
    const rules = await nextConfig.headers!();
    const all = rules.find((r) => r.source === '/:path*');
    expect(all).toBeDefined();
    const headers = Object.fromEntries(all!.headers.map((h) => [h.key.toLowerCase(), h.value]));

    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['content-security-policy']).toContain("object-src 'none'");
    expect(headers['content-security-policy']).toContain("default-src 'self'");
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['strict-transport-security']).toMatch(/max-age=\d+/);
    expect(headers['permissions-policy']).toContain('camera=()');
  });
});

describe('proxy CSRF protection', () => {
  function apiRequest(method: string, origin?: string) {
    return new NextRequest('https://app.nexushr.io/api/orgs', {
      method,
      headers: origin ? { origin } : {},
    });
  }

  it('rejects state-changing API calls from another origin', async () => {
    const res = proxy(apiRequest('POST', 'https://evil.example'));
    expect(res.status).toBe(403);
  });

  it('allows same-origin state-changing API calls', () => {
    const res = proxy(apiRequest('PATCH', 'https://app.nexushr.io'));
    expect(res.status).toBe(200);
  });

  it('allows safe methods and requests without an Origin header', () => {
    expect(proxy(apiRequest('GET', 'https://evil.example')).status).toBe(200);
    expect(proxy(apiRequest('POST')).status).toBe(200);
  });
});
