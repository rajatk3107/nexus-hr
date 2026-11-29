import { describe, expect, it } from 'vitest';
import { addDaysToDateKey, zonedDateTimeToUtc } from '@/lib/domain/attendance';

describe('zonedDateTimeToUtc', () => {
  it('interprets a wall-clock time in the org timezone, not the browser timezone', () => {
    expect(zonedDateTimeToUtc('2026-11-28', '18:00', 'Asia/Kolkata').toISOString()).toBe(
      '2026-11-28T12:30:00.000Z'
    );
  });

  it('handles daylight saving time on both sides of the change', () => {
    expect(zonedDateTimeToUtc('2026-07-01', '09:00', 'America/Chicago').toISOString()).toBe(
      '2026-07-01T14:00:00.000Z'
    );
    expect(zonedDateTimeToUtc('2026-01-15', '09:00', 'America/Chicago').toISOString()).toBe(
      '2026-01-15T15:00:00.000Z'
    );
  });

  it('works across the date line', () => {
    expect(zonedDateTimeToUtc('2026-06-10', '00:30', 'Australia/Sydney').toISOString()).toBe(
      '2026-06-09T14:30:00.000Z'
    );
  });

  it('rejects malformed input', () => {
    expect(() => zonedDateTimeToUtc('2026-06-10', '25:00', 'UTC')).toThrow();
    expect(() => zonedDateTimeToUtc('June 10', '10:00', 'UTC')).toThrow();
  });
});

describe('addDaysToDateKey', () => {
  it('rolls over month and year boundaries', () => {
    expect(addDaysToDateKey('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDaysToDateKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToDateKey('2028-02-28', 1)).toBe('2028-02-29');
  });
});
