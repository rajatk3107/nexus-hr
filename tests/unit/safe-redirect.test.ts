import { describe, expect, it } from 'vitest';
import { getSafeNextPath } from '@/lib/safe-redirect';

describe('getSafeNextPath', () => {
  it.each(['/org/abc123/people', '/org/abc123/me/punch?tab=today'])('accepts in-app path %s', (p) => {
    expect(getSafeNextPath(p)).toBe(p);
  });

  it.each([
    null,
    '',
    'https://evil.example/org/1',
    '//evil.example/org/1',
    '/\\evil.example',
    '/login',
    '/api/auth/logout',
    'javascript:alert(1)',
    '/org/../api/x',
  ])('rejects unsafe or non-app target %j', (p) => {
    expect(getSafeNextPath(p)).toBeNull();
  });
});
