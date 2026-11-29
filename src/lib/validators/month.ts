import { HttpError } from '@/lib/api-response';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isValidMonthKey(value: string): boolean {
  return MONTH_RE.test(value);
}

/**
 * Parse a `?month=YYYY-MM` query value. Missing/empty → fallback;
 * anything else that isn't a real month → 400 (never reaches a query).
 */
export function parseMonthParam(raw: string | null, fallback: string): string {
  if (raw === null || raw === '') return fallback;
  if (!isValidMonthKey(raw)) {
    throw new HttpError(400, 'month must be in YYYY-MM format', 'INVALID_MONTH');
  }
  return raw;
}

/**
 * MongoDB filter matching every `dateKey` (YYYY-MM-DD) in a month.
 * A lexical range instead of `$regex`, so it is injection-safe and indexable.
 */
export function monthDateKeyRange(month: string) {
  return { $gte: `${month}-01`, $lte: `${month}-31` };
}
