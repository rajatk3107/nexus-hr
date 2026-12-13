import type { DayHistoryStatus } from '@/lib/services/day-history.service';

export const DAY_STATUS_LABEL: Record<DayHistoryStatus, string> = {
  PRESENT: 'Present',
  WORKING: 'Working now',
  ABSENT: 'Absent',
  LEAVE: 'On leave',
  MISSING_PUNCH_OUT: 'Forgot to punch out',
};

export const DAY_STATUS_STYLE: Record<DayHistoryStatus, string> = {
  PRESENT: 'bg-emerald-50 text-emerald-700',
  WORKING: 'bg-indigo-50 text-indigo-700',
  ABSENT: 'bg-slate-100 text-slate-600',
  LEAVE: 'bg-sky-50 text-sky-700',
  MISSING_PUNCH_OUT: 'bg-rose-50 text-rose-700',
};
