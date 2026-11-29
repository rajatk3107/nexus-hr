import type { NextRequest } from 'next/server';
import { HttpError } from '@/lib/api-response';
import { RateLimit } from '@/models/RateLimit';

export interface RateLimitRule {
  /** Max events allowed inside the window. */
  limit: number;
  windowSec: number;
}

export const LOGIN_FAILURES_PER_ACCOUNT: RateLimitRule = { limit: 5, windowSec: 15 * 60 };
export const LOGIN_FAILURES_PER_IP: RateLimitRule = { limit: 50, windowSec: 15 * 60 };
export const REGISTRATIONS_PER_IP: RateLimitRule = { limit: 5, windowSec: 60 * 60 };

/** Best-effort client IP (Vercel and most proxies set x-forwarded-for). */
export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.headers.get('x-real-ip')?.trim() || 'unknown';
}

/** Throws 429 if `key` has already reached the rule's limit. */
export async function assertNotRateLimited(key: string, rule: RateLimitRule) {
  const entry = await RateLimit.findOne({ key }).lean();
  if (entry && entry.expiresAt > new Date() && entry.count >= rule.limit) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((entry.expiresAt.getTime() - Date.now()) / 1000)
    );
    throw new HttpError(
      429,
      `Too many attempts. Try again in ${Math.ceil(retryAfterSec / 60)} minute(s).`,
      'RATE_LIMITED',
      { retryAfterSec }
    );
  }
}

/** Atomically count one event for `key` in the current window. */
export async function recordRateLimitHit(key: string, rule: RateLimitRule) {
  const now = new Date();
  const newExpiry = new Date(now.getTime() + rule.windowSec * 1000);
  const windowOpen = { $gt: ['$expiresAt', now] };
  await RateLimit.collection.updateOne(
    { key },
    [
      {
        $set: {
          key,
          count: { $cond: [windowOpen, { $add: ['$count', 1] }, 1] },
          expiresAt: { $cond: [windowOpen, '$expiresAt', newExpiry] },
        },
      },
    ],
    { upsert: true }
  );
}

export async function clearRateLimit(key: string) {
  await RateLimit.deleteOne({ key });
}
