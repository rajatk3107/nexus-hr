'use client';

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Lock, LogIn, LogOut, Search } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { formatHMS, formatTimeInTimezone } from '@/lib/domain/attendance';
import { useLiveTicker } from '@/hooks/useLiveTicker';
import { useOrg } from '@/components/layout/OrgContext';
import { useToast } from '@/components/Providers';
import { StatusBadge } from '@/components/ui/BadgesAndModal';
import { QueryErrorState } from '@/components/ui/QueryErrorState';
import { ShimmerBlock } from '@/components/ui/Skeleton';
import { DeskPunchPanel, type DeskRosterItem } from '@/components/drawers/DeskPunchPanel';
import {
  PunchOutReasonModal,
  type BreakReasonOption,
} from '@/components/modals/PunchOutReasonModal';

interface DeskRosterResponse {
  todayKey: string;
  organization: {
    id: string;
    name: string;
    location: string;
    timezone: string;
  };
  roster: DeskRosterItem[];
  recentActivity: Array<{
    id: string;
    employeeId: string;
    employeeName: string;
    operatorName: string;
    action: 'PUNCH_IN' | 'PUNCH_OUT';
    reason: string | null;
    timestamp: string;
  }>;
}

export default function PunchDeskPage() {
  const { org, user } = useOrg();
  const { showToast } = useToast();
  const qc = useQueryClient();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'working' | 'break' | 'out'
  >('all');
  const [punchOutEmp, setPunchOutEmp] = useState<DeskRosterItem | null>(null);
  const [inlinePickerId, setInlinePickerId] = useState<string | null>(null);
  const [panelEmpId, setPanelEmpId] = useState<string | null>(null);
  const placement = org.punchButtonPlacement ?? 'BESIDE_NAME';
  const inside = placement === 'INSIDE_EMPLOYEE';

  const queryKey = ['org', org.id, 'desk', 'roster'];

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey,
    queryFn: () =>
      apiFetch<DeskRosterResponse>(`/api/orgs/${org.id}/desk/roster`),
    refetchInterval: 12000,
    refetchOnWindowFocus: true,
  });

  // Always tick 1s on Punch Desk for the live digital clock & active timers
  const nowMs = useLiveTicker(true);

  const punchInMutation = useMutation({
    mutationFn: (emp: DeskRosterItem) =>
      apiFetch(`/api/orgs/${org.id}/desk/punch-in`, {
        method: 'POST',
        body: JSON.stringify({ employeeId: emp.id }),
      }),
    onMutate: async (emp) => {
      await qc.cancelQueries({ queryKey });
      const prev = qc.getQueryData<DeskRosterResponse>(queryKey);
      if (prev) {
        const nowIso = new Date().toISOString();
        qc.setQueryData<DeskRosterResponse>(queryKey, {
          ...prev,
          roster: prev.roster.map((r) =>
            r.id === emp.id
              ? {
                  ...r,
                  status: 'working',
                  todayPunchCount: r.todayPunchCount + 1,
                  activeSessionStart: nowIso,
                  lastBreakReason: null,
                  todaySessions: [
                    ...r.todaySessions,
                    { inAt: nowIso, outAt: null, breakReason: null },
                  ],
                }
              : r
          ),
          recentActivity: [
            {
              id: `opt-${Date.now()}`,
              employeeId: emp.id,
              employeeName: emp.name,
              operatorName: user.name,
              action: 'PUNCH_IN',
              reason: null,
              timestamp: nowIso,
            },
            ...prev.recentActivity,
          ],
        });
      }
      return { prev };
    },
    onError: (err, _emp, ctx) => {
      if (ctx?.prev) qc.setQueryData(queryKey, ctx.prev);
      showToast(
        err instanceof Error ? err.message : 'Punch in failed',
        'error'
      );
    },
    onSuccess: (_d, emp) => {
      showToast(`${emp.name} punched in via Desk`);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey });
    },
  });

  const punchOutMutation = useMutation({
    mutationFn: ({
      emp,
      reason,
    }: {
      emp: DeskRosterItem;
      reason: BreakReasonOption;
    }) =>
      apiFetch(`/api/orgs/${org.id}/desk/punch-out`, {
        method: 'POST',
        body: JSON.stringify({ employeeId: emp.id, breakReason: reason }),
      }),
    onMutate: async ({ emp, reason }) => {
      await qc.cancelQueries({ queryKey });
      const prev = qc.getQueryData<DeskRosterResponse>(queryKey);
      if (prev) {
        const nowIso = new Date().toISOString();
        const nextStatus = reason === 'End of Shift' ? 'out' : 'break';
        qc.setQueryData<DeskRosterResponse>(queryKey, {
          ...prev,
          roster: prev.roster.map((r) =>
            r.id === emp.id
              ? {
                  ...r,
                  status: nextStatus,
                  activeSessionStart: null,
                  lastBreakReason: nextStatus === 'break' ? reason : null,
                }
              : r
          ),
          recentActivity: [
            {
              id: `opt-${Date.now()}`,
              employeeId: emp.id,
              employeeName: emp.name,
              operatorName: user.name,
              action: 'PUNCH_OUT',
              reason,
              timestamp: nowIso,
            },
            ...prev.recentActivity,
          ],
        });
      }
      setPunchOutEmp(null);
      setInlinePickerId(null);
      return { prev };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(queryKey, ctx.prev);
      showToast(
        err instanceof Error ? err.message : 'Punch out failed',
        'error'
      );
    },
    onSuccess: (_d, { emp, reason }) => {
      showToast(`${emp.name} punched out (${reason})`);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey });
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.roster || []).filter((emp) => {
      const matchQ =
        !q ||
        emp.name.toLowerCase().includes(q) ||
        emp.code.toLowerCase().includes(q) ||
        emp.department.toLowerCase().includes(q);
      const matchS = statusFilter === 'all' || emp.status === statusFilter;
      return matchQ && matchS;
    });
  }, [data?.roster, search, statusFilter]);

  const liveClock = new Date(nowMs).toLocaleTimeString('en-US', {
    timeZone: org.timezone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const counts = useMemo(() => {
    const roster = data?.roster || [];
    return {
      all: roster.length,
      working: roster.filter((r) => r.status === 'working').length,
      break: roster.filter((r) => r.status === 'break').length,
      out: roster.filter((r) => r.status === 'out').length,
    };
  }, [data?.roster]);

  return (
    <div className="space-y-4">
      {/* Kiosk Header Banner */}
      <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs text-amber-300 font-semibold">
            <Lock className="w-3.5 h-3.5" />
            <span>Today-Only Punch Station · {org.name}</span>
          </div>
          <div className="mt-1.5 text-2xl sm:text-3xl font-mono font-bold tracking-tight">
            {liveClock}
          </div>
          <div className="text-xs text-slate-300 mt-1">
            Find a person below and tap the big green or amber button · Operator: {user.name}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center text-xs shrink-0">
          <div className="bg-white/10 rounded-xl px-3.5 py-2.5">
            <div className="text-emerald-300 font-bold text-lg">
              {counts.working}
            </div>
            <div className="text-[11px] text-slate-200">At work</div>
          </div>
          <div className="bg-white/10 rounded-xl px-3.5 py-2.5">
            <div className="text-amber-300 font-bold text-lg">
              {counts.break}
            </div>
            <div className="text-[11px] text-slate-200">On break</div>
          </div>
          <div className="bg-white/10 rounded-xl px-3.5 py-2.5">
            <div className="text-slate-100 font-bold text-lg">
              {counts.out}
            </div>
            <div className="text-[11px] text-slate-200">Not in</div>
          </div>
        </div>
      </div>

      {/* Filter Pills + Search */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { key: 'all', label: `Everyone (${counts.all})` },
              { key: 'working', label: `At work (${counts.working})` },
              { key: 'break', label: `On a break (${counts.break})` },
              { key: 'out', label: `Not in yet (${counts.out})` },
            ] as const
          ).map((pill) => (
            <button
              key={pill.key}
              type="button"
              onClick={() => setStatusFilter(pill.key)}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                statusFilter === pill.key
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            name="desk-search"
            aria-label="Search employees"
            autoComplete="off"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Find a person by name or ID…"
            className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          />
        </div>
      </div>

      {/* Split Grid: Employee Roster + Recent Desk Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.55fr_1fr] gap-4">
        <div className="space-y-2.5">
          {isError && !data ? (
            <QueryErrorState
              title="Could not load the roster"
              error={error}
              onRetry={() => refetch()}
            />
          ) : isLoading ? (
            <div className="space-y-2.5">
              {[1, 2, 3, 4].map((n) => (
                <ShimmerBlock
                  key={n}
                  className="h-20 bg-white border border-slate-200 rounded-2xl"
                />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-400">
              No matching employees found.
            </div>
          ) : (
            filtered.map((emp) => {
              const sessionSec = emp.activeSessionStart
                ? Math.max(
                    0,
                    Math.floor(
                      (nowMs - new Date(emp.activeSessionStart).getTime()) / 1000
                    )
                  )
                : 0;

              return (
                <div
                  key={emp.id}
                  data-testid={`desk-emp-${emp.code}`}
                  className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-11 h-11 rounded-full ${emp.avatarColor} text-sm font-bold flex items-center justify-center shrink-0`}
                      >
                        {emp.avatarInitials}
                      </div>
                      <div className="min-w-0">
                        {inside ? (
                          <button
                            type="button"
                            onClick={() => setPanelEmpId(emp.id)}
                            className="block max-w-full text-left text-base font-bold text-slate-900 truncate hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded"
                          >
                            {emp.name}
                          </button>
                        ) : (
                          <div className="text-base font-bold text-slate-900 truncate">
                            {emp.name}
                          </div>
                        )}
                        <div className="text-xs text-slate-500 truncate">
                          {emp.code} · {emp.department} · {emp.todayPunchCount}{' '}
                          punch{emp.todayPunchCount === 1 ? '' : 'es'} today
                        </div>
                        <div className="mt-1.5 flex items-center gap-2">
                          <StatusBadge
                            status={emp.status}
                            reason={emp.lastBreakReason}
                          />
                          {emp.status === 'working' && emp.activeSessionStart && (
                            <span className="text-xs font-mono font-semibold text-emerald-700">
                              {formatHMS(sessionSec)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {!inside && (
                      <div className="shrink-0">
                        {emp.status === 'working' ? (
                          <button
                            type="button"
                            disabled={
                              punchInMutation.isPending || punchOutMutation.isPending
                            }
                            onClick={() =>
                              setInlinePickerId((prev) =>
                                prev === emp.id ? null : emp.id
                              )
                            }
                            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border-2 border-amber-400 disabled:opacity-60 text-amber-900 text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-xs transition"
                          >
                            <LogOut className="w-4 h-4" /> Take a break / Punch Out
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={
                              punchInMutation.isPending || punchOutMutation.isPending
                            }
                            onClick={() => punchInMutation.mutate(emp)}
                            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-sm transition"
                          >
                            <LogIn className="w-4 h-4" />{' '}
                            {emp.status === 'break'
                              ? 'Back to Work · Punch In'
                              : 'Start Work · Punch In'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {!inside && emp.status === 'working' && inlinePickerId === emp.id && (
                    <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-amber-950">
                          Why is {emp.name.split(' ')[0]} leaving?
                        </span>
                        <button
                          type="button"
                          onClick={() => setInlinePickerId(null)}
                          className="text-xs font-semibold text-slate-600 hover:underline"
                        >
                          Cancel
                        </button>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {(
                          [
                            { reason: 'Lunch Break', label: 'Lunch Break', style: 'bg-white border-slate-200 text-slate-800 hover:border-amber-400' },
                            { reason: 'Quick Break', label: 'Quick Break', style: 'bg-white border-slate-200 text-slate-800 hover:border-amber-400' },
                            { reason: 'Stepping Out', label: 'Stepping Out', style: 'bg-white border-slate-200 text-slate-800 hover:border-amber-400' },
                            { reason: 'End of Shift', label: 'Going Home (End Shift)', style: 'bg-slate-900 border-slate-900 text-white hover:bg-slate-800' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.reason}
                            type="button"
                            disabled={punchOutMutation.isPending}
                            onClick={() =>
                              punchOutMutation.mutate({ emp, reason: opt.reason })
                            }
                            className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-bold transition disabled:opacity-60 ${opt.style}`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Recent Desk Activity Feed */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 h-fit">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Recent Desk Activity
            </h3>
            <Clock className="w-4 h-4 text-slate-400" />
          </div>
          {!data?.recentActivity.length ? (
            <div className="text-xs text-slate-400 py-6 text-center bg-slate-50 rounded-xl">
              No desk punches recorded today yet.
            </div>
          ) : (
            <div className="space-y-2 max-h-[420px] overflow-y-auto">
              {data.recentActivity.map((act) => (
                <div
                  key={act.id}
                  className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">
                      {act.employeeName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      <span
                        className={`font-semibold ${
                          act.action === 'PUNCH_IN'
                            ? 'text-emerald-700'
                            : 'text-rose-700'
                        }`}
                      >
                        {act.action === 'PUNCH_IN' ? 'Punched In' : 'Punched Out'}
                      </span>
                      {act.reason ? ` (${act.reason})` : ''} · by{' '}
                      {act.operatorName.split(' ')[0]}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-slate-500 shrink-0">
                    {formatTimeInTimezone(act.timestamp, org.timezone)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <DeskPunchPanel
        employee={
          (data?.roster || []).find((r) => r.id === panelEmpId) ?? null
        }
        timezone={org.timezone}
        pending={punchInMutation.isPending || punchOutMutation.isPending}
        onClose={() => setPanelEmpId(null)}
        onPunchIn={(emp) => {
          setPanelEmpId(null);
          punchInMutation.mutate(emp);
        }}
        onPunchOut={(emp) => {
          setPanelEmpId(null);
          setPunchOutEmp(emp);
        }}
      />

      <PunchOutReasonModal
        open={Boolean(punchOutEmp)}
        employeeName={punchOutEmp?.name}
        loading={punchOutMutation.isPending}
        onClose={() => setPunchOutEmp(null)}
        onSelect={(reason) => {
          if (punchOutEmp) {
            punchOutMutation.mutate({ emp: punchOutEmp, reason });
          }
        }}
      />
    </div>
  );
}
