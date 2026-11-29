/**
 * Pure domain utility for attendance duration calculations.
 * Shared between frontend and backend — no DB or framework dependencies.
 */

import type { BreakReason } from '@/models/AttendanceDay';

export interface SessionData {
  sessionId: string;
  inAt: Date | string;
  outAt: Date | string | null;
  workedSec: number;
  breakReason: BreakReason;
  breakDurationSec: number;
  recordedByUserId?: string;
  source?: string;
  operatorName?: string;
}

/**
 * Calculate total worked seconds for a day from sessions.
 * For an open session (outAt === null), adds live elapsed time.
 */
export function calculateTotalWorkedSec(
  sessions: SessionData[],
  now: Date = new Date()
): number {
  let total = 0;
  for (const s of sessions) {
    if (s.outAt) {
      total += s.workedSec;
    } else {
      const inTime = s.inAt instanceof Date ? s.inAt : new Date(s.inAt);
      total += Math.max(0, Math.floor((now.getTime() - inTime.getTime()) / 1000));
    }
  }
  return total;
}

/**
 * Calculate total unavailable (break) seconds.
 * Excludes 'End of Shift' from unavailable time per spec.
 * If the latest session is closed with a non-'End of Shift' break and no subsequent
 * session has started yet (employee is currently on break), optionally include live elapsed break.
 */
export function calculateTotalUnavailableSec(
  sessions: SessionData[],
  now: Date = new Date(),
  includeLiveBreak: boolean = true
): number {
  let total = 0;
  for (let i = 0; i < sessions.length; i++) {
    const s = sessions[i];
    if (s.outAt && s.breakReason && s.breakReason !== 'End of Shift') {
      if (i + 1 < sessions.length) {
        total += s.breakDurationSec || 0;
      } else if (includeLiveBreak) {
        const outTime = s.outAt instanceof Date ? s.outAt : new Date(s.outAt);
        total += Math.max(0, Math.floor((now.getTime() - outTime.getTime()) / 1000));
      } else {
        total += s.breakDurationSec || 0;
      }
    }
  }
  return total;
}

/**
 * Recompute workedSec, breakDurationSec, totalWorkedSec and totalUnavailableSec from sessions.
 * Stores breakDurationSec on the session that ended with a non-'End of Shift' break.
 */
export function recomputeDayTotals(sessions: SessionData[]): {
  totalWorkedSec: number;
  totalUnavailableSec: number;
} {
  let totalWorkedSec = 0;
  let totalUnavailableSec = 0;

  for (let i = 0; i < sessions.length; i++) {
    const s = sessions[i];
    if (s.outAt) {
      const inTime = s.inAt instanceof Date ? s.inAt : new Date(s.inAt);
      const outTime = s.outAt instanceof Date ? s.outAt : new Date(s.outAt);
      s.workedSec = Math.max(
        0,
        Math.floor((outTime.getTime() - inTime.getTime()) / 1000)
      );
      totalWorkedSec += s.workedSec;
    }

    // Break duration between this session's out and next session's in
    if (s.outAt && s.breakReason && s.breakReason !== 'End of Shift' && i + 1 < sessions.length) {
      const outTime = s.outAt instanceof Date ? s.outAt : new Date(s.outAt);
      const nextInTime =
        sessions[i + 1].inAt instanceof Date
          ? (sessions[i + 1].inAt as Date)
          : new Date(sessions[i + 1].inAt);
      const breakSec = Math.max(
        0,
        Math.floor((nextInTime.getTime() - outTime.getTime()) / 1000)
      );
      s.breakDurationSec = breakSec;
      totalUnavailableSec += breakSec;
    } else if (s.breakReason === 'End of Shift' || !s.outAt) {
      s.breakDurationSec = 0;
    }
  }

  return { totalWorkedSec, totalUnavailableSec };
}

/**
 * Check if a session has an open punch (not punched out).
 */
export function hasOpenSession(sessions: SessionData[]): boolean {
  return sessions.some((s) => s.outAt === null);
}

/**
 * Get the current open session, if any.
 */
export function getOpenSession(
  sessions: SessionData[]
): SessionData | undefined {
  return sessions.find((s) => s.outAt === null);
}

/**
 * Get today's date key (YYYY-MM-DD) in a given IANA timezone.
 */
export function getDateKeyInTimezone(
  timezone: string,
  date: Date = new Date()
): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

/**
 * Format a Date into clock label like "09:12 AM" in org timezone.
 */
export function formatTimeInTimezone(
  date: Date | string,
  timezone: string = 'UTC'
): string {
  const d = date instanceof Date ? date : new Date(date);
  return d.toLocaleTimeString('en-US', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Format seconds as HH:MM:SS
 */
export function formatHMS(sec: number): string {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Format seconds as Xh YYm
 */
export function formatHM(sec: number): string {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

/**
 * Detect prior-day missing punch-outs.
 * Returns true if the dateKey is older than todayKey and has an open session.
 */
export function isMissingPunchOut(
  dateKey: string,
  todayKey: string,
  sessions: SessionData[]
): boolean {
  if (dateKey >= todayKey) return false;
  return hasOpenSession(sessions);
}

/** Offset (ms) of `timeZone` from UTC at the given instant. */
function getTimeZoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second')
  );
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/**
 * Convert a wall-clock date + time in `timeZone` (e.g. the org's timezone)
 * to a UTC instant, independent of the browser's own timezone.
 */
export function zonedDateTimeToUtc(
  dateKey: string,
  time: string,
  timeZone: string
): Date {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  const tm = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!dm || !tm) {
    throw new Error('Expected dateKey YYYY-MM-DD and time HH:mm');
  }
  const wallClockAsUtc = Date.UTC(
    Number(dm[1]),
    Number(dm[2]) - 1,
    Number(dm[3]),
    Number(tm[1]),
    Number(tm[2])
  );
  // Two passes so instants right next to a DST change use the right offset.
  let result = wallClockAsUtc - getTimeZoneOffsetMs(new Date(wallClockAsUtc), timeZone);
  result = wallClockAsUtc - getTimeZoneOffsetMs(new Date(result), timeZone);
  return new Date(result);
}

/** Shift a YYYY-MM-DD key by whole calendar days. */
export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
