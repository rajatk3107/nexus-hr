'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, UserPlus, Users } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { can } from '@/lib/permissions';
import { formatHM } from '@/lib/domain/attendance';
import { formatMoney, type SalaryResult } from '@/lib/domain/salary';
import {
  computeLiveBreakSec,
  computeLiveWorkedSec,
  useLiveTicker,
} from '@/hooks/useLiveTicker';
import { useOrg } from '@/components/layout/OrgContext';
import { StatusBadge } from '@/components/ui/BadgesAndModal';
import { PageShimmerSkeleton } from '@/components/ui/Skeleton';
import { QueryErrorState } from '@/components/ui/QueryErrorState';
import { EmployeeOverviewDrawer } from '@/components/drawers/EmployeeOverviewDrawer';
import {
  EmployeeSalaryModal,
  type EditableEmployee,
} from '@/components/modals/EmployeeSalaryModal';
import {
  MissingPunchModal,
  type MissingPunchTarget,
} from '@/components/modals/MissingPunchModal';
import { ManagerSelect } from '@/components/managers/ManagerSelect';
import { ManagersPanel } from '@/components/managers/ManagersPanel';
import type { ManagerOption } from '@/components/managers/types';
import { TeamLoginsPanel } from '@/components/team/TeamLoginsPanel';

interface EmployeeListItem extends EditableEmployee {
  avatarInitials: string;
  avatarColor: string;
  isActive: boolean;
  manager?: { userId: string; name: string; active: boolean } | null;
  computedSalary: SalaryResult;
  live: {
    status: 'working' | 'break' | 'out';
    lastBreakReason: string | null;
    todayPunchCount: number;
    sessions: Array<{
      sessionId: string;
      inAt: string;
      outAt: string | null;
      workedSec: number;
      breakReason: string | null;
      breakDurationSec: number;
    }>;
  };
  monthMetrics: {
    daysPresentMonth: number;
    daysAbsentMonth: number;
    priorMonthWorkedSec: number;
    priorMonthBreakSec: number;
    monthWorkedSec: number;
    monthBreakSec: number;
    hasMissingPunch: boolean;
  };
}

function managerLabel(manager: EmployeeListItem['manager']): string {
  if (!manager) return 'No manager';
  return manager.active ? manager.name : 'No active manager';
}

export default function PeoplePage() {
  const { org, membership } = useOrg();
  const qc = useQueryClient();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [managerFilter, setManagerFilter] = useState('all');
  const [drawerEmpId, setDrawerEmpId] = useState<string | null>(null);
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<EditableEmployee | null>(null);
  const [managersOpen, setManagersOpen] = useState(false);
  const [peopleTab, setPeopleTab] = useState<'roster' | 'logins'>('roster');
  const [missingTarget, setMissingTarget] = useState<MissingPunchTarget | null>(
    null
  );

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['org', org.id, 'employees'],
    queryFn: () =>
      apiFetch<{ employees: EmployeeListItem[] }>(
        `/api/orgs/${org.id}/employees`
      ),
    refetchInterval: 12000,
  });

  const hasActive = Boolean(
    data?.employees.some(
      (e) => e.live.status === 'working' || e.live.status === 'break'
    )
  );
  const nowMs = useLiveTicker(hasActive);

  const departments = useMemo(() => {
    const set = new Set((data?.employees || []).map((e) => e.department));
    return ['all', ...Array.from(set)];
  }, [data?.employees]);


  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (data?.employees || []).filter((emp) => {
      const matchQ =
        !q ||
        emp.name.toLowerCase().includes(q) ||
        emp.roleTitle.toLowerCase().includes(q) ||
        emp.code.toLowerCase().includes(q);
      const matchS = statusFilter === 'all' || emp.live.status === statusFilter;
      const matchD = deptFilter === 'all' || emp.department === deptFilter;
      const matchM =
        managerFilter === 'all' ||
        (managerFilter === 'none'
          ? !emp.manager
          : emp.manager?.userId === managerFilter);
      return matchQ && matchS && matchD && matchM;
    });
  }, [data?.employees, searchQuery, statusFilter, deptFilter, managerFilter]);

  const canAdd = can(membership.role, 'editProfile');
  const canEdit =
    can(membership.role, 'editProfile') || can(membership.role, 'editSalary');
  const editLabel = can(membership.role, 'editSalary')
    ? 'Edit Salary'
    : 'Edit Profile';
  const showManager =
    can(membership.role, 'assignManager') ||
    can(membership.role, 'viewPayrollPage');
  const canAssignManager = can(membership.role, 'assignManager');
  const canManageMembers = can(membership.role, 'manageMembers');

  const { data: managersData } = useQuery({
    queryKey: ['org', org.id, 'managers'],
    queryFn: () =>
      apiFetch<{ managers: ManagerOption[] }>(`/api/orgs/${org.id}/managers`),
    enabled: canAssignManager,
  });
  const managers = managersData?.managers ?? [];

  // Filter options: every active manager plus anyone still referenced by a row.
  const managerOptions = (() => {
    const seen = new Map<string, string>(managers.map((m) => [m.userId, m.name]));
    for (const e of data?.employees || []) {
      if (e.manager && !seen.has(e.manager.userId)) seen.set(e.manager.userId, e.manager.name);
    }
    return Array.from(seen, ([userId, name]) => ({ userId, name }));
  })();

  function managerCell(emp: EmployeeListItem) {
    return canAssignManager ? (
      <ManagerSelect
        orgId={org.id}
        employee={emp}
        managers={managers}
        onChanged={refreshAll}
      />
    ) : (
      managerLabel(emp.manager)
    );
  }

  function refreshAll() {
    qc.invalidateQueries({ queryKey: ['org', org.id] });
  }

  return (
    <div className="space-y-4">
      {canManageMembers && (
        <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1">
          <button
            type="button"
            onClick={() => setPeopleTab('roster')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
              peopleTab === 'roster'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Staff Profiles &amp; KYC
          </button>
          <button
            type="button"
            onClick={() => setPeopleTab('logins')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
              peopleTab === 'logins'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Team Members &amp; Logins
          </button>
        </div>
      )}

      {canManageMembers && peopleTab === 'logins' ? (
        <TeamLoginsPanel orgId={org.id} orgName={org.name} />
      ) : (
        <>
          {/* Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="relative flex-1 min-w-[180px]">
            <Search aria-hidden="true" className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              name="employee-search"
              aria-label="Search employees"
              autoComplete="off"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, role, ID…"
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <option value="all">Everyone</option>
            <option value="working">At work now</option>
            <option value="break">On a break</option>
            <option value="out">Not in yet</option>
          </select>
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            aria-label="Filter by department"
            className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            {departments.map((d) => (
              <option key={d} value={d}>
                {d === 'all' ? 'All Depts' : d}
              </option>
            ))}
          </select>
          {showManager && (
            <select
              value={managerFilter}
              onChange={(e) => setManagerFilter(e.target.value)}
              aria-label="Filter by manager"
              className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <option value="all">All Managers</option>
              <option value="none">No manager</option>
              {managerOptions.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {canAssignManager && (
            <button
              type="button"
              onClick={() => setManagersOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Users aria-hidden="true" className="w-3.5 h-3.5" /> Managers
            </button>
          )}
          {canAdd && (
            <button
              type="button"
              onClick={() => {
                setEditingEmp(null);
                setEmpModalOpen(true);
              }}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <UserPlus aria-hidden="true" className="w-3.5 h-3.5" /> Add a person
            </button>
          )}
        </div>
      </div>

      {isError && !data ? (
        <QueryErrorState
          title="Could not load employees"
          error={error}
          onRetry={() => refetch()}
        />
      ) : isLoading ? (
        <PageShimmerSkeleton />
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-800">
            {(data?.employees.length ?? 0) === 0
              ? `No employees in ${org.name} yet`
              : 'No employees match these filters'}
          </p>
          <p className="text-xs text-slate-500">
            {(data?.employees.length ?? 0) === 0
              ? canAdd
                ? 'Use Add Employee to create the first profile.'
                : 'Ask an HR Admin to add employee profiles.'
              : 'Try a different search term, status or department.'}
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3.5 px-4">Person</th>
                  {showManager && <th className="py-3.5 px-4">Manager</th>}
                  <th className="py-3.5 px-4">Right now</th>
                  <th className="py-3.5 px-4">Hours (Today / Month)</th>
                  <th className="py-3.5 px-4">Monthly Pay</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((emp) => {
                  const workedToday = computeLiveWorkedSec(
                    emp.live.sessions,
                    nowMs
                  );
                  const monthWorkedHrs = (
                    (emp.monthMetrics.priorMonthWorkedSec + workedToday) /
                    3600
                  ).toFixed(1);

                  return (
                    <tr key={emp.id} className="hover:bg-slate-50/80 transition">
                      <td className="py-3.5 px-4">
                        <Link
                          href={`/org/${org.id}/people/${emp.id}`}
                          className="flex items-center gap-3 text-left rounded-lg min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 group"
                        >
                          <div
                            aria-hidden="true"
                            className={`w-10 h-10 rounded-full ${emp.avatarColor} font-bold flex items-center justify-center shrink-0`}
                          >
                            {emp.avatarInitials}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900 group-hover:text-indigo-700 truncate">
                              {emp.name}
                            </div>
                            <div className="text-xs text-slate-500">
                              {emp.roleTitle} · {emp.code}
                            </div>
                          </div>
                        </Link>
                      </td>
                      {showManager && (
                        <td className="py-3 px-4 text-slate-600">
                          {managerCell(emp)}
                        </td>
                      )}
                      <td className="py-3 px-4">
                        <StatusBadge
                          status={emp.live.status}
                          reason={emp.live.lastBreakReason}
                        />
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">
                          {formatHM(workedToday)}{' '}
                          <span className="text-slate-400 font-normal">
                            / {emp.dailyTargetHours}h
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {monthWorkedHrs}h / {emp.monthlyTargetHours}h mo ·{' '}
                          {emp.monthMetrics.daysPresentMonth}d present
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">
                          {formatMoney(
                            emp.computedSalary.net,
                            org.symbol,
                            org.currency
                          )}{' '}
                          <span className="text-[10px] text-emerald-600 font-medium">
                            net
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Gross{' '}
                          {formatMoney(
                            emp.computedSalary.gross,
                            org.symbol,
                            org.currency
                          )}{' '}
                          · Tax {emp.computedSalary.effectiveTaxRate.toFixed(1)}%
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            href={`/org/${org.id}/people/${emp.id}`}
                            className="min-h-[36px] inline-flex items-center px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold"
                          >
                            Open
                          </Link>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingEmp(emp);
                                setEmpModalOpen(true);
                              }}
                              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold"
                            >
                              {editLabel}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card Stack */}
          <div className="md:hidden space-y-3">
            {filtered.map((emp) => {
              const workedToday = computeLiveWorkedSec(emp.live.sessions, nowMs);
              const breakToday = computeLiveBreakSec(emp.live.sessions, nowMs);

              return (
                <div
                  key={emp.id}
                  className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-full ${emp.avatarColor} text-xs font-bold flex items-center justify-center shrink-0`}
                      >
                        {emp.avatarInitials}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 truncate">
                          {emp.name}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {emp.roleTitle} · {emp.department}
                        </div>
                        {showManager && (
                          <div className="mt-1 text-[11px] text-slate-500 truncate">
                            {managerCell(emp)}
                          </div>
                        )}
                      </div>
                    </div>
                    <StatusBadge
                      status={emp.live.status}
                      reason={emp.live.lastBreakReason}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-2.5 rounded-xl">
                    <div>
                      <div className="text-[10px] text-slate-400 uppercase font-semibold">
                        Today Worked
                      </div>
                      <div className="font-bold text-slate-800">
                        {formatHM(workedToday)} / {emp.dailyTargetHours}h
                      </div>
                      <div className="text-[10px] text-amber-600">
                        {formatHM(breakToday)} away
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400 uppercase font-semibold">
                        Net Monthly
                      </div>
                      <div className="font-bold text-emerald-700">
                        {formatMoney(
                          emp.computedSalary.net,
                          org.symbol,
                          org.currency
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        Gross{' '}
                        {formatMoney(
                          emp.computedSalary.gross,
                          org.symbol,
                          org.currency
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Link
                      href={`/org/${org.id}/people/${emp.id}`}
                      className="flex-1 min-h-[40px] flex items-center justify-center py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold"
                    >
                      Open Profile
                    </Link>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingEmp(emp);
                          setEmpModalOpen(true);
                        }}
                        className="flex-1 min-h-[40px] py-2 rounded-xl bg-indigo-50 text-indigo-700 text-xs font-semibold"
                      >
                        {editLabel}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
        </>
      )}

      {canAssignManager && (
        <ManagersPanel
          open={managersOpen}
          onClose={() => setManagersOpen(false)}
          orgId={org.id}
          orgName={org.name}
          managers={managers}
          employees={data?.employees ?? []}
          canAddManager={can(membership.role, 'manageMembers')}
          onChanged={refreshAll}
        />
      )}

      <EmployeeOverviewDrawer
        employeeId={drawerEmpId}
        org={org}
        userRole={membership.role}
        onClose={() => setDrawerEmpId(null)}
        onEditSalary={(emp) => {
          setEditingEmp(emp);
          setEmpModalOpen(true);
        }}
        onResolveMissing={(target) => setMissingTarget(target)}
      />

      <EmployeeSalaryModal
        open={empModalOpen}
        org={org}
        userRole={membership.role}
        employee={editingEmp}
        onClose={() => setEmpModalOpen(false)}
        onSaved={refreshAll}
      />

      <MissingPunchModal
        open={Boolean(missingTarget)}
        orgId={org.id}
        timezone={org.timezone}
        target={missingTarget}
        onClose={() => setMissingTarget(null)}
        onResolved={refreshAll}
      />
    </div>
  );
}
