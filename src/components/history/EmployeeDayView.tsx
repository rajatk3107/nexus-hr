'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { formatHM, formatTimeInTimezone } from '@/lib/domain/attendance';
import { formatMoneyExact } from '@/lib/domain/salary';
import { RevenueList } from '@/components/revenue/RevenueList';
import { AddPastPunchForm } from '@/components/history/AddPastPunchForm';
import { SourceBadge } from '@/components/ui/BadgesAndModal';
import { DAY_STATUS_LABEL, DAY_STATUS_STYLE } from '@/components/history/day-status';
import type { EmployeeDay } from '@/lib/services/day-history.service';

/**
 * One person's day: pick a date, see status, punches, hours and revenue.
 * `endpoint` is either the admin route for an employee or the signed-in
 * person's own `/me/day` route. With `addPunchEndpoint`, past days also get
 * an "Add punch" form for entering missed punches.
 */
export function EmployeeDayView({
  orgId,
  subjectKey,
  endpoint,
  timezone,
  todayKey,
  symbol,
  currency,
  addPunchEndpoint,
}: {
  orgId: string;
  /** Distinguishes cache entries: an employee id, or 'me'. */
  subjectKey: string;
  endpoint: string;
  timezone: string;
  todayKey: string;
  symbol: string;
  currency: string;
  /** Set only for roles that may fix attendance. */
  addPunchEndpoint?: string;
}) {
  const [date, setDate] = useState(todayKey);
  const [adding, setAdding] = useState(false);
  const { data, isLoading, isError } = useQuery({
    queryKey: ['org', orgId, 'employee-day', subjectKey, date],
    queryFn: () => apiFetch<EmployeeDay>(`${endpoint}?date=${date}`),
  });
  const time = (iso: string) => formatTimeInTimezone(iso, timezone);
  const row = data?.row;
  const hasOpenPunch = Boolean(row?.sessions.some((s) => !s.outAt));
  const canAdd = Boolean(addPunchEndpoint) && date < todayKey;

  return (
    <div className="space-y-3">
      <label className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-600">Pick a day</span>
        <input
          type="date"
          value={date}
          max={todayKey}
          onChange={(e) => {
            if (!e.target.value) return;
            setDate(e.target.value);
            setAdding(false);
          }}
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        />
      </label>

      {isError ? (
        <div className="text-xs text-rose-600">Could not load this day.</div>
      ) : isLoading || !row ? (
        <div className="text-xs text-slate-400">Loading…</div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="p-2.5 rounded-xl bg-slate-50">
              <div className="text-slate-500">Status</div>
              <span
                className={`inline-block mt-1 px-2 py-0.5 rounded-full font-semibold ${DAY_STATUS_STYLE[row.status]}`}
              >
                {DAY_STATUS_LABEL[row.status]}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50">
              <div className="text-slate-500">Hours worked</div>
              <div className="mt-1 font-bold text-slate-900">{formatHM(row.workedSec)}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50">
              <div className="text-slate-500">Revenue</div>
              <div className="mt-1 font-bold text-slate-900">
                {formatMoneyExact(row.revenueTotal, symbol, currency)}
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <div className="text-xs font-semibold text-slate-600">
                Punches ({row.punchCount})
              </div>
              {canAdd && !adding && !hasOpenPunch && (
                <button
                  type="button"
                  onClick={() => setAdding(true)}
                  className="px-2 py-1 rounded-lg text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  + Add punch
                </button>
              )}
            </div>
            {row.sessions.length === 0 ? (
              <div className="text-xs text-slate-400 p-3 rounded-xl bg-slate-50 text-center">
                No punches on this day.
              </div>
            ) : (
              <ul className="space-y-1">
                {row.sessions.map((s, i) => (
                  <li key={s.sessionId} className="text-xs p-2 rounded-lg bg-slate-50 text-slate-700 flex flex-wrap items-center gap-1.5">
                    <span>
                      #{i + 1}: {time(s.inAt)} → {s.outAt ? time(s.outAt) : 'still punched in'}
                      {s.breakReason ? ` · ${s.breakReason}` : ''}
                    </span>
                    <SourceBadge source={s.source} operatorName={s.operatorName} />
                  </li>
                ))}
              </ul>
            )}
            {canAdd && hasOpenPunch && (
              <div className="mt-1.5 text-[11px] text-rose-600">
                Fix the missing punch-out for this day before adding more punches.
              </div>
            )}
            {canAdd && adding && addPunchEndpoint && (
              <div className="mt-2">
                <AddPastPunchForm
                  key={date}
                  orgId={orgId}
                  endpoint={addPunchEndpoint}
                  dateKey={date}
                  timezone={timezone}
                  onDone={() => setAdding(false)}
                />
              </div>
            )}
          </div>

          <div>
            <div className="text-xs font-semibold text-slate-600 mb-1.5">
              Revenue entries ({data.entries.length})
            </div>
            <RevenueList
              entries={data.entries}
              symbol={symbol}
              currency={currency}
              canWrite={false}
              onEdit={() => {}}
              onDelete={() => {}}
            />
          </div>
        </>
      )}
    </div>
  );
}
