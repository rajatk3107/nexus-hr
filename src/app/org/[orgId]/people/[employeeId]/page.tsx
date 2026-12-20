'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, LogIn, LogOut, Pencil } from 'lucide-react';
import { apiFetch, downloadFile } from '@/lib/api-client';
import { formatHM, formatHMS, getDateKeyInTimezone } from '@/lib/domain/attendance';
import {
  computeLiveBreakSec,
  computeLiveWorkedSec,
  useLiveTicker,
} from '@/hooks/useLiveTicker';
import { canRevealKyc } from '@/lib/kyc-roles';
import { can } from '@/lib/permissions';
import { useOrg } from '@/components/layout/OrgContext';
import { useToast } from '@/components/Providers';
import { StatusBadge } from '@/components/ui/BadgesAndModal';
import { PageShimmerSkeleton } from '@/components/ui/Skeleton';
import { QueryErrorState } from '@/components/ui/QueryErrorState';
import { EmployeeRevenueSection } from '@/components/revenue/EmployeeRevenueSection';
import {
  EmployeeSalaryModal,
  type EditableEmployee,
} from '@/components/modals/EmployeeSalaryModal';
import {
  MissingPunchModal,
  type MissingPunchTarget,
} from '@/components/modals/MissingPunchModal';
import {
  PunchOutReasonModal,
  type BreakReasonOption,
} from '@/components/modals/PunchOutReasonModal';
import type { EmployeeDetailResponse } from '@/components/drawers/employee/types';
import { HoursTab } from '@/components/drawers/employee/HoursTab';
import { SalaryTab } from '@/components/drawers/employee/SalaryTab';
import { DocumentsTab } from '@/components/drawers/employee/DocumentsTab';

type TabId = 'hours' | 'revenue' | 'salary' | 'documents';

export default function EmployeeDetailPage() {
  const params = useParams<{ orgId: string; employeeId: string }>();
  const employeeId = params?.employeeId;
  const { org, membership } = useOrg();
  const { showToast } = useToast();
  const qc = useQueryClient();

  const [tab, setTab] = useState<TabId>('hours');
  const [reasonOpen, setReasonOpen] = useState(false);
  const [editEmp, setEditEmp] = useState<EditableEmployee | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [missingTarget, setMissingTarget] = useState<MissingPunchTarget | null>(null);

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
    mutationFn: (args: { kind: 'in' } | { kind: 'out'; reason: BreakReasonOption }) =>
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
      showToast(args.kind === 'in' ? 'Clocked in!' : 'Clocked out!');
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

  if (isError && !data) {
    return (
      <QueryErrorState
        title="Could not load team member"
        error={error}
        onRetry={() => refetch()}
      />
    );
  }

  if (isLoading || !data) {
    return <PageShimmerSkeleton />;
  }

  const userRole = membership.role;
  const canPunch = can(userRole, 'punchOthers');
  const canEdit = can(userRole, 'editProfile') || can(userRole, 'editSalary');
  const canDownloadPayslip = can(userRole, 'downloadPayslip');
  const canCorrectAttendance = can(userRole, 'correctAttendance');
  const canDownloadKyc = canRevealKyc(userRole);

  const todayWorked = computeLiveWorkedSec(data.live.sessions, nowMs);
  const todayBreak = computeLiveBreakSec(data.live.sessions, nowMs);
  const monthWorkedHrs =
    (data.monthMetrics.priorMonthWorkedSec + todayWorked) / 3600;
  const monthBreakHrs =
    (data.monthMetrics.priorMonthBreakSec + todayBreak) / 3600;

  const tabs: Array<{ id: TabId; label: string }> = [
    { id: 'hours', label: 'Hours' },
    ...(can(userRole, 'readRevenue') ? [{ id: 'revenue' as const, label: 'Sales / Revenue' }] : []),
    { id: 'salary', label: 'Salary & Slip' },
    ...(canDownloadKyc || can(userRole, 'editProfile')
      ? [{ id: 'documents' as const, label: 'ID documents' }]
      : []),
  ];
  const activeTab = tabs.some((t) => t.id === tab) ? tab : 'hours';

  async function handlePayslipDownload() {
    if (!data) return;
    try {
      await downloadFile(
        `/api/orgs/${org.id}/exports/payslip/${data.employee.id}.pdf?month=${data.month}`,
        `payslip-${data.employee.code}-${data.month}.pdf`
      );
      showToast(`Downloaded PDF payslip for ${data.employee.name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Download failed', 'error');
    }
  }

  function refreshAll() {
    qc.invalidateQueries({ queryKey: ['org', org.id] });
    qc.invalidateQueries({ queryKey: ['day-history', org.id] });
    qc.invalidateQueries({ queryKey: ['revenue', org.id] });
  }

  return (
    <div className="max-w-5xl space-y-5">
      <Link
        href={`/org/${org.id}/people`}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:underline"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Team &amp; Docs
      </Link>

      {/* Spacious Hero Profile Card */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div
            className={`w-16 h-16 rounded-full ${data.employee.avatarColor} text-lg font-bold flex items-center justify-center shrink-0`}
          >
            {data.employee.avatarInitials}
          </div>
          <div className="min-w-0 space-y-1">
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 truncate">
              {data.employee.name}
            </h2>
            <div className="text-sm text-slate-600 truncate">
              {data.employee.roleTitle} · ID {data.employee.code} · {data.employee.department}
            </div>
            <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
              <StatusBadge status={data.live.status} reason={data.live.lastBreakReason} />
              <span className="text-xs font-mono font-bold text-slate-900">
                {formatHMS(todayWorked)}
              </span>
              <span className="text-xs text-slate-500">
                ({formatHM(todayWorked)} of {data.employee.dailyTargetHours}h normal day)
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canPunch &&
            data.employee.isActive &&
            (isWorking ? (
              <button
                type="button"
                disabled={punchMutation.isPending}
                onClick={() => setReasonOpen(true)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
              >
                <LogOut className="w-4 h-4" /> Take break / Clock out
              </button>
            ) : (
              <button
                type="button"
                disabled={punchMutation.isPending}
                onClick={() => punchMutation.mutate({ kind: 'in' })}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
              >
                <LogIn className="w-4 h-4" /> Clock In
              </button>
            ))}
          {canEdit && (
            <button
              type="button"
              onClick={() => {
                setEditEmp(data.employee);
                setEditOpen(true);
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <Pencil className="w-3.5 h-3.5" /> Edit details
            </button>
          )}
        </div>
      </section>

      {/* Clean Tabs */}
      <div role="tablist" aria-label="Team member details" className="flex flex-wrap gap-1 border-b border-slate-200">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-3 text-sm font-bold border-b-2 transition ${
              activeTab === t.id
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Panel */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        {activeTab === 'hours' && (
          <HoursTab
            data={data}
            org={org}
            monthWorkedHrs={monthWorkedHrs}
            monthBreakHrs={monthBreakHrs}
            canCorrectAttendance={canCorrectAttendance}
            onResolveMissing={(target) => setMissingTarget(target)}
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
            onEdit={() => {
              setEditEmp(data.employee);
              setEditOpen(true);
            }}
          />
        )}
      </section>

      <PunchOutReasonModal
        open={reasonOpen}
        employeeName={data.employee.name}
        loading={punchMutation.isPending}
        onClose={() => setReasonOpen(false)}
        onSelect={(reason) => {
          setReasonOpen(false);
          punchMutation.mutate({ kind: 'out', reason });
        }}
      />

      <EmployeeSalaryModal
        open={editOpen}
        org={org}
        userRole={userRole}
        employee={editEmp}
        onClose={() => setEditOpen(false)}
        onSaved={refreshAll}
      />

      <MissingPunchModal
        open={Boolean(missingTarget)}
        orgId={org.id}
        timezone={org.timezone}
        target={missingTarget}
        onClose={() => setMissingTarget(null)}
        onResolved={() => {
          setMissingTarget(null);
          refreshAll();
        }}
      />
    </div>
  );
}
