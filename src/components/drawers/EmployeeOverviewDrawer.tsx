'use client';

import React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, LogIn, LogOut, X } from 'lucide-react';
import { apiFetch, downloadFile } from '@/lib/api-client';
import { formatHMS } from '@/lib/domain/attendance';
import {
  computeLiveBreakSec,
  computeLiveWorkedSec,
  useLiveTicker,
} from '@/hooks/useLiveTicker';
import { Modal, StatusBadge } from '@/components/ui/BadgesAndModal';
import { QueryErrorState } from '@/components/ui/QueryErrorState';
import { canRevealKyc } from '@/lib/kyc-roles';
import { can } from '@/lib/permissions';
import { useToast } from '@/components/Providers';
import { EmployeeRevenueSection } from '@/components/revenue/EmployeeRevenueSection';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import {
  PunchOutReasonModal,
  type BreakReasonOption,
} from '@/components/modals/PunchOutReasonModal';
import type { OrgSummary } from '@/hooks/useAuth';
import type { OrgRole } from '@/models/OrganizationMembership';
import type { EditableEmployee } from '@/components/modals/EmployeeSalaryModal';
import type { MissingPunchTarget } from '@/components/modals/MissingPunchModal';
import type { EmployeeDetailResponse } from './employee/types';
import { HoursTab } from './employee/HoursTab';
import { SalaryTab } from './employee/SalaryTab';
import { DocumentsTab } from './employee/DocumentsTab';

type TabId = 'hours' | 'revenue' | 'salary' | 'documents';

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
  // Remember the chosen tab per employee; a newly opened employee starts on Hours.
  const [tabState, setTabState] = React.useState<{ id: string | null; tab: TabId }>({
    id: employeeId,
    tab: 'hours',
  });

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
  const tabs: Array<{ id: TabId; label: string }> = [
    { id: 'hours', label: 'Hours' },
    ...(can(userRole, 'readRevenue') ? [{ id: 'revenue' as const, label: 'Revenue' }] : []),
    { id: 'salary', label: 'Salary' },
    ...(canDownloadKyc || can(userRole, 'editProfile')
      ? [{ id: 'documents' as const, label: 'ID documents' }]
      : []),
  ];
  const chosen = tabState.id === employeeId ? tabState.tab : 'hours';
  const activeTab = tabs.some((t) => t.id === chosen) ? chosen : 'hours';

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
            <div className="px-5 pt-4 pb-3 border-b border-slate-200 space-y-3 shrink-0">
              <div className="flex items-center justify-between gap-3">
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

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0 text-xs">
                  <StatusBadge status={data.live.status} reason={data.live.lastBreakReason} />
                  <span className="font-mono font-bold text-slate-900">{formatHMS(todayWorked)}</span>
                  <span className="text-slate-500 truncate">
                    today · target {data.employee.dailyTargetHours}h
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {canPunch &&
                    data.employee.isActive &&
                    (isWorking ? (
                      <button
                        type="button"
                        disabled={punchMutation.isPending}
                        onClick={() => setReasonOpen(true)}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <LogOut aria-hidden="true" className="w-3.5 h-3.5" /> Punch out
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={punchMutation.isPending}
                        onClick={() => punchMutation.mutate({ kind: 'in' })}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <LogIn aria-hidden="true" className="w-3.5 h-3.5" /> Punch in
                      </button>
                    ))}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => onEditSalary(data.employee)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                    >
                      Edit
                    </button>
                  )}
                  <Link
                    href={`/org/${org.id}/people/${data.employee.id}`}
                    onClick={onClose}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <ExternalLink aria-hidden="true" className="w-3 h-3" /> Full page
                  </Link>
                </div>
              </div>

              <div role="tablist" aria-label="Employee details" className="flex gap-1 -mb-3">
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    id={`employee-tab-${t.id}`}
                    aria-selected={activeTab === t.id}
                    aria-controls="employee-tabpanel"
                    onClick={() => setTabState({ id: employeeId, tab: t.id })}
                    className={`px-3 py-2 text-xs font-semibold border-b-2 transition ${
                      activeTab === t.id
                        ? 'border-indigo-600 text-indigo-700'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div
              id="employee-tabpanel"
              role="tabpanel"
              aria-labelledby={`employee-tab-${activeTab}`}
              className="flex-1 overflow-y-auto p-5"
            >
              {activeTab === 'hours' && (
                <HoursTab
                  data={data}
                  org={org}
                  monthWorkedHrs={monthWorkedHrs}
                  monthBreakHrs={monthBreakHrs}
                  canCorrectAttendance={canCorrectAttendance}
                  onResolveMissing={onResolveMissing}
                />
              )}
              {activeTab === 'revenue' && (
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
              {activeTab === 'salary' && (
                <SalaryTab
                  data={data}
                  org={org}
                  canDownloadPayslip={canDownloadPayslip}
                  onDownloadPayslip={handlePayslipDownload}
                />
              )}
              {activeTab === 'documents' && (
                <DocumentsTab
                  data={data}
                  org={org}
                  canDownload={canDownloadKyc}
                  canEdit={can(userRole, 'editProfile')}
                  onEdit={() => onEditSalary(data.employee)}
                />
              )}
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
