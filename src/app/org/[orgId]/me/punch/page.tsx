'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogIn, LogOut } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import {
  formatHM,
  formatHMS,
  formatTimeInTimezone,
} from '@/lib/domain/attendance';
import {
  computeLiveBreakSec,
  computeLiveWorkedSec,
  useLiveTicker,
} from '@/hooks/useLiveTicker';
import { useOrg } from '@/components/layout/OrgContext';
import { useToast } from '@/components/Providers';
import { SourceBadge, StatusBadge } from '@/components/ui/BadgesAndModal';
import {
  PunchOutReasonModal,
  type BreakReasonOption,
} from '@/components/modals/PunchOutReasonModal';

export interface MeAttendanceResponse {
  employee: {
    id: string;
    code: string;
    name: string;
    roleTitle: string;
    department: string;
    avatarInitials: string;
    avatarColor: string;
    dailyTargetHours: number;
    monthlyTargetHours: number;
  };
  todayKey: string;
  month: string;
  live: {
    status: 'working' | 'break' | 'out';
    workedTodaySec: number;
    breakTodaySec: number;
    activeSessionStart: string | null;
    lastBreakReason: string | null;
    todayPunchCount: number;
    sessions: Array<{
      sessionId: string;
      inAt: string;
      outAt: string | null;
      workedSec: number;
      breakReason: string | null;
      breakDurationSec: number;
      source: string;
      operatorName: string | null;
    }>;
  };
  monthMetrics: {
    daysPresentMonth: number;
    daysAbsentMonth: number;
    priorMonthWorkedSec: number;
    priorMonthBreakSec: number;
    monthWorkedSec: number;
    monthBreakSec: number;
  };
  dailyLogs: Array<{
    dayId: string;
    dateKey: string;
    dayStatus: string;
    punches: number;
    totalWorkedSec: number;
    totalUnavailableSec: number;
    missingPunchFlag: boolean;
    correctionNote: string | null;
  }>;
}

export default function MePunchPage() {
  const { org } = useOrg();
  const { showToast } = useToast();
  const qc = useQueryClient();
  const [punchOutOpen, setPunchOutOpen] = useState(false);

  const queryKey = ['org', org.id, 'me', 'attendance'];

  const { data, isLoading, isError, error } = useQuery({
    queryKey,
    queryFn: () =>
      apiFetch<MeAttendanceResponse>(`/api/orgs/${org.id}/me/attendance`),
    refetchInterval: 12000,
  });

  const isWorking = data?.live.status === 'working';
  const isBreak = data?.live.status === 'break';
  const nowMs = useLiveTicker(Boolean(isWorking || isBreak));

  const punchInMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/orgs/${org.id}/me/punch-in`, { method: 'POST' }),
    onMutate: async () => {
      await qc.cancelQueries({ queryKey });
      const prev = qc.getQueryData<MeAttendanceResponse>(queryKey);
      if (prev) {
        const nowIso = new Date().toISOString();
        qc.setQueryData<MeAttendanceResponse>(queryKey, {
          ...prev,
          live: {
            ...prev.live,
            status: 'working',
            activeSessionStart: nowIso,
            lastBreakReason: null,
            todayPunchCount: prev.live.todayPunchCount + 1,
            sessions: [
              ...prev.live.sessions,
              {
                sessionId: `optimistic-${Date.now()}`,
                inAt: nowIso,
                outAt: null,
                workedSec: 0,
                breakReason: null,
                breakDurationSec: 0,
                source: 'SELF',
                operatorName: null,
              },
            ],
          },
        });
      }
      return { prev };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(queryKey, ctx.prev);
      showToast(
        err instanceof Error ? err.message : 'Punch in failed',
        'error'
      );
    },
    onSuccess: () => {
      showToast('Punched in! Shift timer started.');
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey });
    },
  });

  const punchOutMutation = useMutation({
    mutationFn: (breakReason: BreakReasonOption) =>
      apiFetch(`/api/orgs/${org.id}/me/punch-out`, {
        method: 'POST',
        body: JSON.stringify({ breakReason }),
      }),
    onMutate: async (breakReason) => {
      await qc.cancelQueries({ queryKey });
      const prev = qc.getQueryData<MeAttendanceResponse>(queryKey);
      if (prev) {
        const nowIso = new Date().toISOString();
        const nextStatus = breakReason === 'End of Shift' ? 'out' : 'break';
        const updatedSessions = prev.live.sessions.map((s) => {
          if (s.outAt !== null) return s;
          const worked = Math.max(
            1,
            Math.floor((Date.now() - new Date(s.inAt).getTime()) / 1000)
          );
          return { ...s, outAt: nowIso, workedSec: worked, breakReason };
        });
        qc.setQueryData<MeAttendanceResponse>(queryKey, {
          ...prev,
          live: {
            ...prev.live,
            status: nextStatus,
            activeSessionStart: null,
            lastBreakReason: nextStatus === 'break' ? breakReason : null,
            sessions: updatedSessions,
          },
        });
      }
      setPunchOutOpen(false);
      return { prev };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(queryKey, ctx.prev);
      showToast(
        err instanceof Error ? err.message : 'Punch out failed',
        'error'
      );
    },
    onSuccess: (_d, reason) => {
      showToast(`Punched out (${reason})`);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey });
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-56 bg-white border border-slate-200 rounded-2xl animate-pulse" />
        <div className="h-44 bg-white border border-slate-200 rounded-2xl animate-pulse" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-500">
        {error instanceof Error
          ? error.message
          : 'No employee profile linked to your account in this organization.'}
      </div>
    );
  }

  const emp = data.employee;
  const workedSec = computeLiveWorkedSec(data.live.sessions, nowMs);
  const breakSec = computeLiveBreakSec(data.live.sessions, nowMs);
  const targetSec = emp.dailyTargetHours * 3600;
  const remainingSec = Math.max(0, targetSec - workedSec);
  const overtimeSec = Math.max(0, workedSec - targetSec);
  const pct = Math.min(100, Math.round((workedSec / targetSec) * 100));

  return (
    <div className="space-y-4">
      {/* Primary Multi-Punch Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Today&apos;s Shift Timer
              </span>
              <StatusBadge
                status={data.live.status}
                reason={data.live.lastBreakReason}
              />
            </div>
            <div className="mt-2 text-4xl font-mono font-bold tracking-tight text-slate-900">
              {formatHMS(workedSec)}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Target: <strong>{emp.dailyTargetHours}h 00m</strong> ·{' '}
              {overtimeSec > 0 ? (
                <span className="text-emerald-600 font-semibold">
                  Overtime +{formatHM(overtimeSec)}
                </span>
              ) : (
                <span>
                  Remaining:{' '}
                  <strong className="text-indigo-600">
                    {formatHM(remainingSec)}
                  </strong>
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2 min-w-[180px]">
            {data.live.status === 'working' ? (
              <button
                type="button"
                disabled={
                  punchInMutation.isPending || punchOutMutation.isPending
                }
                onClick={() => setPunchOutOpen(true)}
                className="w-full py-3 px-5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition"
              >
                <LogOut className="w-4 h-4" /> Punch Out
              </button>
            ) : (
              <button
                type="button"
                disabled={
                  punchInMutation.isPending || punchOutMutation.isPending
                }
                onClick={() => punchInMutation.mutate()}
                className="w-full py-3 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition"
              >
                <LogIn className="w-4 h-4" />{' '}
                {data.live.sessions.length > 0
                  ? 'Punch Back In'
                  : 'Punch In Now'}
              </button>
            )}
            <span className="text-[11px] text-center text-slate-400">
              Supports multiple punch-ins per day
            </span>
          </div>
        </div>

        {/* Progress Bar */}
        <div>
          <div className="flex justify-between text-xs font-semibold mb-1.5">
            <span className="text-slate-700">Daily Work Goal ({pct}%)</span>
            <span className="text-amber-600">
              Unavailable / Breaks: {formatHM(breakSec)}
            </span>
          </div>
          <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                pct >= 100 ? 'bg-emerald-500' : 'bg-indigo-600'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {/* Quick Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
            <div className="text-slate-400">Sessions Today</div>
            <div className="text-base font-bold text-slate-900 mt-0.5">
              {data.live.sessions.length}
            </div>
          </div>
          <div className="bg-amber-50/70 rounded-xl p-3 border border-amber-100">
            <div className="text-amber-700">Unavailable Today</div>
            <div className="text-base font-bold text-amber-900 mt-0.5">
              {formatHM(breakSec)}
            </div>
          </div>
          <div className="bg-indigo-50/70 rounded-xl p-3 border border-indigo-100">
            <div className="text-indigo-700">Month Progress</div>
            <div className="text-base font-bold text-indigo-900 mt-0.5">
              {(
                (data.monthMetrics.priorMonthWorkedSec + workedSec) /
                3600
              ).toFixed(1)}
              h / {emp.monthlyTargetHours}h
            </div>
          </div>
        </div>
      </div>

      {/* Today's Multi-Punch Session Log */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            Today&apos;s Punch Timeline
          </h3>
          <span className="text-xs text-slate-500">
            Live Sync with Admin View
          </span>
        </div>
        {data.live.sessions.length === 0 ? (
          <div className="text-xs text-slate-400 py-6 text-center bg-slate-50 rounded-xl">
            No punches recorded yet today. Tap <strong>Punch In Now</strong> to
            start your shift.
          </div>
        ) : (
          <div className="space-y-2.5">
            {data.live.sessions.map((s, idx) => (
              <div
                key={s.sessionId}
                className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-full font-bold flex items-center justify-center text-[11px] shrink-0 ${
                      s.outAt
                        ? 'bg-slate-200 text-slate-700'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                      <span>
                        {formatTimeInTimezone(s.inAt, org.timezone)} →{' '}
                        {s.outAt ? (
                          formatTimeInTimezone(s.outAt, org.timezone)
                        ) : (
                          <span className="text-emerald-600">Active Now</span>
                        )}
                      </span>
                      <SourceBadge
                        source={s.source}
                        operatorName={s.operatorName}
                      />
                    </div>
                    {s.breakReason ? (
                      <div className="text-[11px] text-amber-700">
                        Reason: {s.breakReason}
                        {s.breakDurationSec
                          ? ` · Away ${formatHM(s.breakDurationSec)}`
                          : ''}
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-400">
                        Currently clocked in
                      </div>
                    )}
                  </div>
                </div>
                <div className="font-mono font-bold text-slate-800 shrink-0">
                  {s.outAt ? formatHM(s.workedSec) : 'Running'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <PunchOutReasonModal
        open={punchOutOpen}
        loading={punchOutMutation.isPending}
        onClose={() => setPunchOutOpen(false)}
        onSelect={(reason) => punchOutMutation.mutate(reason)}
      />
    </div>
  );
}
