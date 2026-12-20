'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import {
  computeLiveBreakSec,
  computeLiveWorkedSec,
  useLiveTicker,
} from '@/hooks/useLiveTicker';
import { formatMoney } from '@/lib/domain/salary';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import { EmployeeDayView } from '@/components/history/EmployeeDayView';
import { useOrg } from '@/components/layout/OrgContext';
import { PageShimmerSkeleton } from '@/components/ui/Skeleton';
import { QueryErrorState } from '@/components/ui/QueryErrorState';
import type { MeAttendanceResponse } from '../punch/page';

export default function MeLogsPage() {
  const { org } = useOrg();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['org', org.id, 'me', 'attendance'],
    queryFn: () =>
      apiFetch<MeAttendanceResponse>(`/api/orgs/${org.id}/me/attendance`),
    refetchInterval: 12000,
  });

  const nowMs = useLiveTicker(
    Boolean(data?.live.status === 'working' || data?.live.status === 'break')
  );

  if (isError && !data) {
    return (
      <QueryErrorState
        title="Could not load your hours"
        error={error}
        onRetry={() => refetch()}
      />
    );
  }

  if (isLoading || !data) {
    return <PageShimmerSkeleton />;
  }

  const todayWorked = computeLiveWorkedSec(data.live.sessions, nowMs);
  const todayBreak = computeLiveBreakSec(data.live.sessions, nowMs);
  const monthWorkedHrs =
    (data.monthMetrics.priorMonthWorkedSec + todayWorked) / 3600;
  const monthBreakHrs =
    (data.monthMetrics.priorMonthBreakSec + todayBreak) / 3600;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500 font-medium">Days Worked</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {data.monthMetrics.daysPresentMonth}
          </div>
          <div className="text-xs text-slate-400">
            {data.monthMetrics.daysAbsentMonth} days off / leave
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500 font-medium">Hours This Month</div>
          <div className="text-2xl font-bold text-indigo-700 mt-1">
            {monthWorkedHrs.toFixed(1)}h
          </div>
          <div className="text-xs text-slate-400">
            Goal {data.employee.monthlyTargetHours}h
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500 font-medium">Break Hours</div>
          <div className="text-2xl font-bold text-amber-600 mt-1">
            {monthBreakHrs.toFixed(1)}h
          </div>
          <div className="text-xs text-slate-400">
            Lunch &amp; breaks
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500 font-medium">Average Per Day</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">
            {(
              monthWorkedHrs /
              Math.max(1, data.monthMetrics.daysPresentMonth)
            ).toFixed(1)}
            h
          </div>
          <div className="text-xs text-slate-400">
            Normal day {data.employee.dailyTargetHours}h
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
        <div className="text-xs font-medium text-slate-500">Sales brought in this month</div>
        <div className="text-lg font-bold text-slate-900">
          {formatMoney(data.monthRevenue ?? 0, org.symbol, org.currency)}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-900">Look up a day</h3>
        <EmployeeDayView
          orgId={org.id}
          subjectKey="me"
          endpoint={`/api/orgs/${org.id}/me/day`}
          timezone={org.timezone}
          todayKey={getDateKeyInTimezone(org.timezone)}
          symbol={org.symbol}
          currency={org.currency}
        />
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-900">
          Recent Daily Punch History ({data.month})
        </h3>
        {data.dailyLogs.length === 0 ? (
          <div className="text-xs text-slate-400 py-6 text-center bg-slate-50 rounded-xl">
            No prior days recorded this month yet.
          </div>
        ) : (
          <div className="space-y-2">
            {data.dailyLogs.map((log) => {
              const workedHrs = log.totalWorkedSec / 3600;
              const unavailHrs = log.totalUnavailableSec / 3600;
              const diff = workedHrs - data.employee.dailyTargetHours;
              const statusText = log.missingPunchFlag
                ? 'Missing Punch-Out'
                : log.dayStatus === 'LEAVE'
                ? 'Paid Leave'
                : diff >= 0
                ? 'Met Target'
                : `Shortfall ${diff.toFixed(1)}h`;

              return (
                <div
                  key={log.dayId}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                    log.missingPunchFlag
                      ? 'bg-rose-50 border-rose-200'
                      : 'bg-slate-50 border-slate-100'
                  }`}
                >
                  <div>
                    <div className="font-bold text-slate-900 flex items-center gap-1.5">
                      <span>{log.dateKey}</span>
                      {log.missingPunchFlag && (
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {log.punches} punches · {unavailHrs.toFixed(1)}h
                      unavailable
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-bold text-slate-900">
                      {workedHrs.toFixed(1)}h worked
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Revenue{' '}
                      {formatMoney(log.revenue ?? 0, org.symbol, org.currency)}
                    </div>
                    <div
                      className={`text-[11px] font-semibold ${
                        log.missingPunchFlag || statusText.includes('Shortfall')
                          ? 'text-rose-600'
                          : statusText.includes('Leave')
                          ? 'text-slate-500'
                          : 'text-emerald-600'
                      }`}
                    >
                      {statusText}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
