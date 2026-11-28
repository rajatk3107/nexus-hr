'use client';

import { useEffect, useState } from 'react';

/**
 * Returns the current epoch timestamp in ms, ticking every 1000ms
 * only while `active` is true (e.g. when employees are clocked in).
 */
export function useLiveTicker(active: boolean = true): number {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [active]);

  return nowMs;
}

/**
 * Compute live worked seconds from server sessions/workedTodaySec and activeSessionStart.
 */
export function computeLiveWorkedSec(
  sessions: Array<{
    inAt: string;
    outAt: string | null;
    workedSec: number;
  }>,
  nowMs: number
): number {
  let total = 0;
  for (const s of sessions) {
    if (s.outAt) {
      total += s.workedSec;
    } else {
      const startMs = new Date(s.inAt).getTime();
      total += Math.max(0, Math.floor((nowMs - startMs) / 1000));
    }
  }
  return total;
}

export function computeLiveBreakSec(
  sessions: Array<{
    outAt: string | null;
    breakReason: string | null;
    breakDurationSec: number;
  }>,
  nowMs: number
): number {
  let total = 0;
  for (let i = 0; i < sessions.length; i++) {
    const s = sessions[i];
    if (s.outAt && s.breakReason && s.breakReason !== 'End of Shift') {
      if (i + 1 < sessions.length) {
        total += s.breakDurationSec || 0;
      } else {
        const outMs = new Date(s.outAt).getTime();
        total += Math.max(0, Math.floor((nowMs - outMs) / 1000));
      }
    }
  }
  return total;
}
