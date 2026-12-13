'use client';

import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Download, LogIn, LogOut, X } from 'lucide-react';
import { apiFetch, downloadFile } from '@/lib/api-client';
import { formatHM, formatHMS, formatTimeInTimezone, getDateKeyInTimezone } from '@/lib/domain/attendance';
import { formatMoney, type SalaryResult } from '@/lib/domain/salary';
import {
  computeLiveBreakSec,
  computeLiveWorkedSec,
  useLiveTicker,
} from '@/hooks/useLiveTicker';
import { Modal, SourceBadge, StatusBadge } from '@/components/ui/BadgesAndModal';
import { QueryErrorState } from '@/components/ui/QueryErrorState';
import { canRevealKyc } from '@/lib/kyc-roles';
import { can } from '@/lib/permissions';
import { useToast } from '@/components/Providers';
import { EmployeeRevenueSection } from '@/components/revenue/EmployeeRevenueSection';
import { EmployeeDayView } from '@/components/history/EmployeeDayView';
import {
  PunchOutReasonModal,
  type BreakReasonOption,
} from '@/components/modals/PunchOutReasonModal';
import type { OrgSummary } from '@/hooks/useAuth';
import type { OrgRole } from '@/models/OrganizationMembership';
import type { EditableEmployee } from '@/components/modals/EmployeeSalaryModal';
import type { MissingPunchTarget } from '@/components/modals/MissingPunchModal';

interface EmployeeDetailResponse {
  employee: EditableEmployee & {
    avatarInitials: string;
    avatarColor: string;
    isActive: boolean;
    computedSalary: SalaryResult;
  };
  live: {
    status: 'working' | 'break' | 'out';
    workedTodaySec: number;
    breakTodaySec: number;
    lastBreakReason: string | null;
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
  month: string;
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
    sessions: Array<{
      sessionId: string;
      inAt: string;
      outAt: string | null;
    }>;
  }>;
}

export function EmployeeOverviewDrawer({
  employeeId,
  org,
  userRole,
  onClose,
  onEditSalary,
  onResolveMissing,
}: {
  employeeId: string | null;
  org: OrgSummary;
  userRole: OrgRole;
  onClose: () => void;
  onEditSalary: (emp: EditableEmployee) => void;
  onResolveMissing: (target: MissingPunchTarget) => void;
}) {
  const { showToast } = useToast();
  const qc = useQueryClient();
  const [reasonOpen, setReasonOpen] = React.useState(false);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['org', org.id, 'employee', employeeId],
    queryFn: () =>
      apiFetch<EmployeeDetailResponse>(
        `/api/orgs/${org.id}/employees/${employeeId}`
      ),
    enabled: Boolean(employeeId),
    refetchInterval: 12000,
  });

  const punchMutation = useMutation({
    mutationFn: (
      args: { kind: 'in' } | { kind: 'out'; reason: BreakReasonOption }
    ) =>
      apiFetch(
        `/api/orgs/${org.id}/desk/${args.kind === 'in' ? 'punch-in' : 'punch-out'}`,
        {
          method: 'POST',
          body: JSON.stringify(
            args.kind === 'in'
              ? { employeeId }
              : { employeeId, breakReason: args.reason }
          ),
        }
      ),
    onSuccess: (_d, args) => {
      showToast(args.kind === 'in' ? 'Punched in' : 'Punched out');
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Punch failed', 'error');
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['org', org.id, 'employee', employeeId] });
      qc.invalidateQueries({ queryKey: ['org', org.id] });
    },
  });

  const isWorking = data?.live.status === 'working';
  const isBreak = data?.live.status === 'break';
  const nowMs = useLiveTicker(Boolean(employeeId && (isWorking || isBreak)));

  if (!employeeId) return null;

  const canPunch = can(userRole, 'punchOthers');
  const canEdit = can(userRole, 'editProfile') || can(userRole, 'editSalary');
  const canDownloadPayslip = can(userRole, 'downloadPayslip');
  const canCorrectAttendance = can(userRole, 'correctAttendance');
  const canDownloadKyc = canRevealKyc(userRole);

  const todayWorked = data
    ? computeLiveWorkedSec(data.live.sessions, nowMs)
    : 0;
  const todayBreak = data ? computeLiveBreakSec(data.live.sessions, nowMs) : 0;

  const monthWorkedHrs = data
    ? (data.monthMetrics.priorMonthWorkedSec + todayWorked) / 3600
    : 0;
  const monthBreakHrs = data
    ? (data.monthMetrics.priorMonthBreakSec + todayBreak) / 3600
    : 0;
  const shortfall = data
    ? data.employee.monthlyTargetHours - monthWorkedHrs
    : 0;

  async function handlePayslipDownload() {
    if (!data) return;
    try {
      await downloadFile(
        `/api/orgs/${org.id}/exports/payslip/${data.employee.id}.pdf?month=${data.month}`,
        `payslip-${data.employee.code}-${data.month}.pdf`
      );
      showToast('Payslip PDF downloaded');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Download failed',
        'error'
      );
    }
  }

  return (
    <>
    <Modal
      open
      onClose={onClose}
      variant="drawer"
      maxWidth="max-w-[560px]"
      labelledBy={data ? 'employee-drawer-title' : undefined}
      ariaLabel="Employee overview"
    >
        {isError && !data ? (
          <div className="p-6 space-y-4">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                aria-label="Close drawer"
              >
                <X aria-hidden="true" className="w-5 h-5" />
              </button>
            </div>
            <QueryErrorState
              title="Could not load employee"
              error={error}
              onRetry={() => refetch()}
            />
          </div>
        ) : isLoading || !data ? (
          <div className="p-6 space-y-4" role="status" aria-label="Loading employee">
            <div className="flex justify-between items-center">
              <div className="h-6 w-48 bg-slate-100 rounded animate-pulse motion-reduce:animate-none" />
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                aria-label="Close drawer"
              >
                <X aria-hidden="true" className="w-5 h-5" />
              </button>
            </div>
            <div className="h-24 bg-slate-100 rounded-2xl animate-pulse motion-reduce:animate-none" />
            <div className="h-40 bg-slate-100 rounded-2xl animate-pulse motion-reduce:animate-none" />
          </div>
        ) : (
          <>
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-full ${data.employee.avatarColor} text-sm font-bold flex items-center justify-center shrink-0`}
                >
                  {data.employee.avatarInitials}
                </div>
                <div className="min-w-0">
                  <h2
                    id="employee-drawer-title"
                    className="text-sm font-bold text-slate-900 truncate"
                  >
                    {data.employee.name}
                  </h2>
                  <div className="text-xs text-slate-500 truncate">
                    {data.employee.roleTitle} · {data.employee.code}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close drawer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Live Status Banner */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3">
                <div>
                  <StatusBadge
                    status={data.live.status}
                    reason={data.live.lastBreakReason}
                  />
                  <div className="mt-2 text-2xl font-mono font-bold text-slate-900">
                    {formatHMS(todayWorked)}
                  </div>
                  <div className="text-xs text-slate-500">
                    Worked today vs {data.employee.dailyTargetHours}h target ·{' '}
                    {data.employee.monthlyOffDays ?? 4} off days/mo ·{' '}
                    <span className="text-amber-700 font-medium">
                      {formatHM(todayBreak)} unavailable
                    </span>
                  </div>
                </div>
                <div className="flex flex-col gap-2 shrink-0">
                  {canPunch &&
                    data.employee.isActive &&
                    (isWorking ? (
                      <button
                        type="button"
                        disabled={punchMutation.isPending}
                        onClick={() => setReasonOpen(true)}
                        className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                      >
                        <LogOut aria-hidden="true" className="w-3.5 h-3.5" /> Punch out
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={punchMutation.isPending}
                        onClick={() => punchMutation.mutate({ kind: 'in' })}
                        className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                      >
                        <LogIn aria-hidden="true" className="w-3.5 h-3.5" /> Punch in
                      </button>
                    ))}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => onEditSalary(data.employee)}
                      className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                    >
                      {can(userRole, 'editSalary') ? 'Edit Salary' : 'Edit Profile'}
                    </button>
                  )}
                </div>
              </div>

              {/* Monthly Attendance Overview Metrics */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                  Monthly Overview ({data.month})
                </h4>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-3 rounded-xl border border-slate-200">
                    <div className="text-slate-500">Days Present / Absent</div>
                    <div className="text-base font-bold text-slate-900 mt-0.5">
                      {data.monthMetrics.daysPresentMonth}d{' '}
                      <span className="text-xs font-normal text-rose-600">
                        / {data.monthMetrics.daysAbsentMonth}d off
                      </span>
                    </div>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200">
                    <div className="text-slate-500">Worked vs Target</div>
                    <div className="text-base font-bold text-indigo-700 mt-0.5">
                      {monthWorkedHrs.toFixed(1)}h{' '}
                      <span className="text-xs font-normal text-slate-400">
                        / {data.employee.monthlyTargetHours}h
                      </span>
                    </div>
                  </div>
                  <div className="p-3 rounded-xl border border-amber-200 bg-amber-50/50">
                    <div className="text-amber-700">Unavailable / Break Hrs</div>
                    <div className="text-base font-bold text-amber-900 mt-0.5">
                      {monthBreakHrs.toFixed(1)} hrs
                    </div>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200">
                    <div className="text-slate-500">Remaining / Shortfall</div>
                    <div
                      className={`text-base font-bold mt-0.5 ${
                        shortfall > 0 ? 'text-rose-600' : 'text-emerald-600'
                      }`}
                    >
                      {shortfall > 0
                        ? `${shortfall.toFixed(1)}h left`
                        : `+${Math.abs(shortfall).toFixed(1)}h surplus`}
                    </div>
                  </div>
                </div>
              </div>

              {/* Today's Multi-Session Timeline */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                  Today&apos;s Multi-Punch Sessions ({data.live.sessions.length})
                </h4>
                {data.live.sessions.length === 0 ? (
                  <div className="text-xs text-slate-400 p-4 rounded-xl bg-slate-50 text-center">
                    Employee has not punched in today.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {data.live.sessions.map((s, i) => (
                      <div
                        key={s.sessionId}
                        className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                            <span>
                              Session #{i + 1}:{' '}
                              {formatTimeInTimezone(s.inAt, org.timezone)} →{' '}
                              {s.outAt ? (
                                formatTimeInTimezone(s.outAt, org.timezone)
                              ) : (
                                <span className="text-emerald-600">Active</span>
                              )}
                            </span>
                            <SourceBadge
                              source={s.source}
                              operatorName={s.operatorName}
                            />
                          </div>
                          {s.breakReason && (
                            <div className="text-[11px] text-amber-700 mt-0.5">
                              {s.breakReason}
                              {s.breakDurationSec
                                ? ` (${formatHM(s.breakDurationSec)})`
                                : ''}
                            </div>
                          )}
                        </div>
                        <span className="font-mono font-bold text-slate-800 shrink-0">
                          {s.outAt ? formatHM(s.workedSec) : 'Live'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Salary Summary */}
              <div className="p-4 rounded-2xl bg-slate-900 text-white text-xs space-y-2">
                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-400 truncate">
                    Monthly Compensation ({data.employee.salary.taxRegime})
                  </span>
                  <span className="text-emerald-400 font-bold text-sm shrink-0">
                    Net{' '}
                    {formatMoney(
                      data.employee.computedSalary.net,
                      org.symbol,
                      org.currency
                    )}
                  </span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>
                    Gross:{' '}
                    {formatMoney(
                      data.employee.computedSalary.gross,
                      org.symbol,
                      org.currency
                    )}
                  </span>
                  <span>
                    Ded/Tax: -
                    {formatMoney(
                      data.employee.computedSalary.totalDeductions,
                      org.symbol,
                      org.currency
                    )}{' '}
                    ({data.employee.computedSalary.effectiveTaxRate.toFixed(1)}
                    %)
                  </span>
                </div>
                {canDownloadPayslip && (
                  <div className="pt-2 border-t border-white/10 flex justify-end">
                    <button
                      type="button"
                      onClick={handlePayslipDownload}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold transition"
                    >
                      <Download className="w-3.5 h-3.5" /> Download PDF Payslip
                    </button>
                  </div>
                )}
              </div>

              {can(userRole, 'readRevenue') && (
                <EmployeeRevenueSection
                  orgId={org.id}
                  employeeId={data.employee.id}
                  month={data.month}
                  todayKey={getDateKeyInTimezone(org.timezone)}
                  timezone={org.timezone}
                  symbol={org.symbol}
                  currency={org.currency}
                  canWrite={can(userRole, 'writeRevenue')}
                />
              )}

              {can(userRole, 'viewDayHistory') && (
                <div>
                  <h3 className="text-sm font-bold text-slate-900 mb-2">Day history</h3>
                  <EmployeeDayView
                    key={data.employee.id}
                    orgId={org.id}
                    subjectKey={data.employee.id}
                    endpoint={`/api/orgs/${org.id}/employees/${data.employee.id}/day`}
                    timezone={org.timezone}
                    todayKey={getDateKeyInTimezone(org.timezone)}
                    symbol={org.symbol}
                    currency={org.currency}
                  />
                </div>
              )}

              {/* KYC & Identity Documents */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    KYC &amp; Identity Documents
                  </h4>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => onEditSalary(data.employee)}
                      className="text-[11px] font-semibold text-indigo-600 hover:underline"
                    >
                      Update KYC
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Aadhaar
                    </div>
                    <div className="font-mono font-semibold text-slate-900">
                      {data.employee.kyc?.aadhaarNumber || 'Not provided'}
                    </div>
                    {data.employee.kyc?.aadhaarCard && !canDownloadKyc ? (
                      <div className="text-[11px] text-slate-500">
                        Card on file
                      </div>
                    ) : data.employee.kyc?.aadhaarCard ? (
                      <button
                        type="button"
                        onClick={() =>
                          downloadFile(
                            `/api/orgs/${org.id}/employees/${data.employee.id}/kyc/aadhaarCard`,
                            data.employee.kyc?.aadhaarCard?.fileName ||
                              'aadhaar-card'
                          )
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span className="truncate max-w-[160px]">
                          Download {data.employee.kyc.aadhaarCard.fileName}
                        </span>
                      </button>
                    ) : (
                      <div className="text-[11px] text-slate-400">
                        No card uploaded
                      </div>
                    )}
                  </div>

                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-500">
                      PAN
                    </div>
                    <div className="font-mono font-semibold text-slate-900">
                      {data.employee.kyc?.panNumber || 'Not provided'}
                    </div>
                    {data.employee.kyc?.panCard && !canDownloadKyc ? (
                      <div className="text-[11px] text-slate-500">
                        Card on file
                      </div>
                    ) : data.employee.kyc?.panCard ? (
                      <button
                        type="button"
                        onClick={() =>
                          downloadFile(
                            `/api/orgs/${org.id}/employees/${data.employee.id}/kyc/panCard`,
                            data.employee.kyc?.panCard?.fileName || 'pan-card'
                          )
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span className="truncate max-w-[160px]">
                          Download {data.employee.kyc.panCard.fileName}
                        </span>
                      </button>
                    ) : (
                      <div className="text-[11px] text-slate-400">
                        No card uploaded
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Daily Punch Log */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                  Recent Daily Logs
                </h4>
                {data.dailyLogs.length === 0 ? (
                  <div className="text-xs text-slate-400 p-4 rounded-xl bg-slate-50 text-center">
                    No prior days logged this month.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {data.dailyLogs.map((l) => {
                      const openSess = l.sessions.find((s) => !s.outAt);
                      return (
                        <div
                          key={l.dayId}
                          className={`p-2.5 rounded-xl flex items-center justify-between gap-2 text-xs ${
                            l.missingPunchFlag
                              ? 'bg-rose-50 border border-rose-200'
                              : 'bg-slate-50'
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-slate-800">
                                {l.dateKey}
                              </span>
                              {l.missingPunchFlag && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded">
                                  <AlertTriangle className="w-3 h-3" /> Missing Out
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {l.punches} punches ·{' '}
                              {(l.totalUnavailableSec / 3600).toFixed(1)}h away
                              {l.correctionNote ? ` · ${l.correctionNote}` : ''}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="font-semibold text-slate-900">
                              {(l.totalWorkedSec / 3600).toFixed(1)}h
                            </span>
                            {l.missingPunchFlag && canCorrectAttendance ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onResolveMissing({
                                    dayId: l.dayId,
                                    employeeName: data.employee.name,
                                    dateKey: l.dateKey,
                                    sessionId:
                                      openSess?.sessionId ||
                                      l.sessions[0]?.sessionId ||
                                      '',
                                    inAt:
                                      openSess?.inAt ||
                                      l.sessions[0]?.inAt ||
                                      null,
                                  })
                                }
                                className="ml-2 px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-semibold hover:bg-rose-700"
                              >
                                Resolve
                              </button>
                            ) : (
                              <span className="ml-1.5 text-[11px] font-semibold text-slate-500">
                                {l.dayStatus}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
    </Modal>
      <PunchOutReasonModal
        open={reasonOpen}
        employeeName={data?.employee.name}
        loading={punchMutation.isPending}
        onClose={() => setReasonOpen(false)}
        onSelect={(reason) => {
          setReasonOpen(false);
          punchMutation.mutate({ kind: 'out', reason });
        }}
      />
    </>
  );
}
