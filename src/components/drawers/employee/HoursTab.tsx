'use client';

import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import { EmployeeDayView } from '@/components/history/EmployeeDayView';
import type { MissingPunchTarget } from '@/components/modals/MissingPunchModal';
import type { OrgSummary } from '@/hooks/useAuth';
import type { EmployeeDetailResponse } from './types';

/** Pick-a-day view, this month's totals, and the daily log with fixes. */
export function HoursTab({
  data,
  org,
  monthWorkedHrs,
  monthBreakHrs,
  canCorrectAttendance,
  onResolveMissing,
}: {
  data: EmployeeDetailResponse;
  org: OrgSummary;
  monthWorkedHrs: number;
  monthBreakHrs: number;
  canCorrectAttendance: boolean;
  onResolveMissing: (target: MissingPunchTarget) => void;
}) {
  const target = data.employee.monthlyTargetHours;
  const left = target - monthWorkedHrs;

  return (
    <div className="space-y-5">
      <EmployeeDayView
        key={data.employee.id}
        orgId={org.id}
        subjectKey={data.employee.id}
        endpoint={`/api/orgs/${org.id}/employees/${data.employee.id}/day`}
        timezone={org.timezone}
        todayKey={getDateKeyInTimezone(org.timezone)}
        symbol={org.symbol}
        currency={org.currency}
        addPunchEndpoint={
          canCorrectAttendance
            ? `/api/orgs/${org.id}/employees/${data.employee.id}/day/punches`
            : undefined
        }
      />

      <div>
        <h4 className="text-xs font-semibold text-slate-600 mb-1.5">This month ({data.month})</h4>
        <div className="grid grid-cols-3 gap-2 text-xs">
          <div className="p-2.5 rounded-xl border border-slate-200">
            <div className="text-slate-500">Days present</div>
            <div className="mt-0.5 text-base font-bold text-slate-900">
              {data.monthMetrics.daysPresentMonth}
            </div>
          </div>
          <div className="p-2.5 rounded-xl border border-slate-200">
            <div className="text-slate-500">Hours worked</div>
            <div className="mt-0.5 text-base font-bold text-slate-900">
              {monthWorkedHrs.toFixed(1)}
              <span className="text-xs font-normal text-slate-400"> / {target}h</span>
            </div>
            <div className={`text-[11px] ${left > 0 ? 'text-slate-500' : 'text-emerald-600'}`}>
              {left > 0 ? `${left.toFixed(1)}h to go` : `${Math.abs(left).toFixed(1)}h extra`}
            </div>
          </div>
          <div className="p-2.5 rounded-xl border border-slate-200">
            <div className="text-slate-500">Breaks</div>
            <div className="mt-0.5 text-base font-bold text-slate-900">
              {monthBreakHrs.toFixed(1)}h
            </div>
          </div>
        </div>
      </div>

      <div>
        <h4 className="text-xs font-semibold text-slate-600 mb-1.5">Earlier days</h4>
        {data.dailyLogs.length === 0 ? (
          <div className="text-xs text-slate-400 p-3 rounded-xl bg-slate-50 text-center">
            No earlier days this month.
          </div>
        ) : (
          <ul className="space-y-1.5">
            {data.dailyLogs.map((l) => {
              const open = l.sessions.find((s) => !s.outAt);
              return (
                <li
                  key={l.dayId}
                  className={`p-2.5 rounded-xl flex items-center justify-between gap-2 text-xs ${
                    l.missingPunchFlag ? 'bg-rose-50 border border-rose-200' : 'bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                      {l.dateKey}
                      {l.missingPunchFlag && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded">
                          <AlertTriangle aria-hidden="true" className="w-3 h-3" /> Forgot to punch out
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {l.punches} punches
                      {l.correctionNote ? ` · ${l.correctionNote}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-semibold text-slate-900">
                      {(l.totalWorkedSec / 3600).toFixed(1)}h
                    </span>
                    {l.missingPunchFlag && canCorrectAttendance && (
                      <button
                        type="button"
                        onClick={() =>
                          onResolveMissing({
                            dayId: l.dayId,
                            employeeName: data.employee.name,
                            dateKey: l.dateKey,
                            sessionId: open?.sessionId || l.sessions[0]?.sessionId || '',
                            inAt: open?.inAt || l.sessions[0]?.inAt || null,
                          })
                        }
                        className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-semibold hover:bg-rose-700"
                      >
                        Fix punch-out
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
