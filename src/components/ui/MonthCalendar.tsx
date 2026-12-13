'use client';

import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDaysToDateKey } from '@/lib/domain/attendance';
import { cn } from '@/lib/utils';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
}

/** Simple month grid (Mon-Sun). Days after `maxDateKey` are disabled. */
export function MonthCalendar({
  value,
  maxDateKey,
  onChange,
}: {
  value: string;
  maxDateKey: string;
  onChange: (dateKey: string) => void;
}) {
  const [month, setMonth] = useState(value.slice(0, 7));
  const first = `${month}-01`;
  const firstDow = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7; // Mon=0
  const [y, m] = month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: Array<string | null> = [
    ...Array.from({ length: firstDow }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => addDaysToDateKey(first, i)),
  ];
  const nextDisabled = shiftMonth(month, 1) > maxDateKey.slice(0, 7);

  return (
    <div className="w-64 p-3 bg-white border border-slate-200 rounded-2xl shadow-sm">
      <div className="flex items-center justify-between mb-2">
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => setMonth(shiftMonth(month, -1))}
          className="p-1 rounded-lg hover:bg-slate-100 text-slate-600"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="text-xs font-bold text-slate-800">{month}</span>
        <button
          type="button"
          aria-label="Next month"
          disabled={nextDisabled}
          onClick={() => setMonth(shiftMonth(month, 1))}
          className="p-1 rounded-lg hover:bg-slate-100 text-slate-600 disabled:opacity-30"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center">
        {WEEKDAYS.map((d) => (
          <div key={d} className="text-[10px] font-semibold text-slate-400 py-1">
            {d}
          </div>
        ))}
        {cells.map((key, i) =>
          key ? (
            <button
              key={key}
              type="button"
              aria-label={key}
              aria-pressed={key === value}
              disabled={key > maxDateKey}
              onClick={() => onChange(key)}
              className={cn(
                'h-8 rounded-lg text-xs font-medium',
                key === value
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-700 hover:bg-slate-100',
                'disabled:text-slate-300 disabled:hover:bg-transparent disabled:cursor-not-allowed'
              )}
            >
              {Number(key.slice(8))}
            </button>
          ) : (
            <span key={`pad-${i}`} />
          )
        )}
      </div>
    </div>
  );
}
