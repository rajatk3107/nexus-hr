"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Calculator,
  Clock4,
  Coffee,
  Radio,
  IndianRupee,
  UserPlus,
  UserX,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { formatHM, formatHMS } from "@/lib/domain/attendance";
import { formatMoney } from "@/lib/domain/salary";
import { can } from "@/lib/permissions";
import {
  computeLiveBreakSec,
  computeLiveWorkedSec,
  useLiveTicker,
} from "@/hooks/useLiveTicker";
import { useOrg } from "@/components/layout/OrgContext";
import { StatusBadge } from "@/components/ui/BadgesAndModal";
import { PageShimmerSkeleton } from "@/components/ui/Skeleton";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { EmployeeOverviewDrawer } from "@/components/drawers/EmployeeOverviewDrawer";
import {
  EmployeeSalaryModal,
  type EditableEmployee,
} from "@/components/modals/EmployeeSalaryModal";
import {
  MissingPunchModal,
  type MissingPunchTarget,
} from "@/components/modals/MissingPunchModal";

interface LiveFloorResponse {
  todayKey: string;
  summary: {
    totalEmployees: number;
    workingCount: number;
    breakCount: number;
    outCount: number;
    avgWorkedHours: number;
    totalWorkedTodaySec: number;
    totalUnavailableTodaySec: number;
  };
  weeklySeries: Array<{
    dateKey: string;
    day: string;
    presentPct: number;
    unavailablePct: number;
    isToday: boolean;
  }>;
  payrollSnapshot: {
    gross: number;
    net: number;
    tax: number;
  };
  missingPunchAlerts: Array<{
    dayId: string;
    employeeId: string;
    employeeName: string;
    employeeCode: string;
    dateKey: string;
    sessionId: string;
    inAt: string | null;
  }>;
  employees: Array<{
    id: string;
    code: string;
    name: string;
    roleTitle: string;
    department: string;
    avatarInitials: string;
    avatarColor: string;
    dailyTargetHours: number;
    monthlyTargetHours: number;
    live: {
      status: "working" | "break" | "out";
      workedTodaySec: number;
      breakTodaySec: number;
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
  }>;
}

export default function DashboardPage() {
  const { org, membership, user } = useOrg();
  const qc = useQueryClient();
  const firstName = user.name.split(/\s+/)[0] || user.name;
  const canPunchOthers = can(membership.role, "punchOthers");

  const [drawerEmpId, setDrawerEmpId] = useState<string | null>(null);
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<EditableEmployee | null>(null);
  const [missingTarget, setMissingTarget] = useState<MissingPunchTarget | null>(
    null,
  );

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["org", org.id, "live-floor"],
    queryFn: () =>
      apiFetch<LiveFloorResponse>(`/api/orgs/${org.id}/live-floor`),
    refetchInterval: 12000,
    refetchOnWindowFocus: true,
  });

  const canSeeRevenue = can(membership.role, "readRevenue");
  const todayKey = data?.todayKey;
  const revenueToday = useQuery({
    queryKey: ["revenue", org.id, "date", todayKey],
    queryFn: () =>
      apiFetch<{ entries: unknown[]; total: number }>(
        `/api/orgs/${org.id}/revenue?date=${todayKey}`,
      ),
    enabled: canSeeRevenue && Boolean(todayKey),
    refetchInterval: 30000,
  });

  const hasActiveTimers = Boolean(
    data?.employees.some(
      (e) => e.live.status === "working" || e.live.status === "break",
    ),
  );
  const nowMs = useLiveTicker(hasActiveTimers);

  const canAddEmployee =
    membership.role === "SUPER_ADMIN" || membership.role === "HR_ADMIN";
  const canResolveMissing =
    membership.role === "SUPER_ADMIN" || membership.role === "HR_ADMIN";

  function refreshAll() {
    qc.invalidateQueries({ queryKey: ["org", org.id] });
  }

  if (isError && !data) {
    return (
      <QueryErrorState
        title="Could not load the live floor"
        error={error}
        onRetry={() => refetch()}
      />
    );
  }

  if (isLoading || !data) {
    return <PageShimmerSkeleton />;
  }

  const totalWorkedTodaySec = data.employees.reduce(
    (acc, emp) => acc + computeLiveWorkedSec(emp.live.sessions, nowMs),
    0,
  );
  const totalUnavailableTodaySec = data.employees.reduce(
    (acc, emp) => acc + computeLiveBreakSec(emp.live.sessions, nowMs),
    0,
  );
  const avgWorkedHrs = data.employees.length
    ? totalWorkedTodaySec / 3600 / data.employees.length
    : 0;

  return (
    <div className="space-y-5">
      {/* Missing Punch-Out Alert Banner */}
      {data.missingPunchAlerts.length > 0 && (
        <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-0.5">
              <div className="text-xs font-bold uppercase tracking-wider text-rose-700">
                {data.missingPunchAlerts.length} thing{data.missingPunchAlerts.length > 1 ? "s" : ""} need{data.missingPunchAlerts.length === 1 ? "s" : ""} your attention
              </div>
              <div className="text-sm font-bold text-rose-950">
                {data.missingPunchAlerts
                  .map((a) => `${a.employeeName} forgot to punch out (${a.dateKey})`)
                  .join(", ")}
              </div>
              <div className="text-xs text-rose-800">
                Those hours won&apos;t count towards monthly pay until you add the leaving time.
              </div>
            </div>
          </div>
          {canResolveMissing && (
            <button
              type="button"
              onClick={() => {
                const first = data.missingPunchAlerts[0];
                setMissingTarget({
                  dayId: first.dayId,
                  employeeName: first.employeeName,
                  dateKey: first.dateKey,
                  sessionId: first.sessionId,
                  inAt: first.inAt,
                });
              }}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-bold shrink-0 transition"
            >
              Add the leaving time
            </button>
          )}
        </div>
      )}

      {/* Top Friendly Action Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shrink-0">
            <Radio className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm sm:text-base font-bold text-slate-900">
              Hello, {firstName} — {data.summary.workingCount} of {data.summary.totalEmployees}{" "}
              at work right now
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {data.summary.breakCount} on a break ·{" "}
              {data.summary.outCount} not in yet · Total break time today:{" "}
              {formatHM(totalUnavailableTodaySec)}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {canPunchOthers && (
            <Link
              href={`/org/${org.id}/desk`}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition shadow-sm"
            >
              Punch someone in or out
            </Link>
          )}
          {canAddEmployee && (
            <button
              type="button"
              onClick={() => {
                setEditingEmp(null);
                setEmpModalOpen(true);
              }}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition"
            >
              <UserPlus className="w-3.5 h-3.5" /> Add a person
            </button>
          )}
          <Link
            href={`/org/${org.id}/attendance`}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
          >
            Attendance &amp; Sales
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>At work now</span>
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 live-dot" />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900">
            {data.summary.workingCount}
          </div>
          <div className="mt-1 text-xs text-emerald-700 font-medium">
            {data.summary.totalEmployees
              ? Math.round(
                  (data.summary.workingCount / data.summary.totalEmployees) *
                    100,
                )
              : 0}
            % of team active
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>On a break</span>
            <Coffee className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900">
            {data.summary.breakCount}
          </div>
          <div className="mt-1 text-xs text-amber-700 font-medium">
            {formatHM(totalUnavailableTodaySec)} breaks today
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Not in yet</span>
            <UserX className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900">
            {data.summary.outCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-medium">
            Out of {data.summary.totalEmployees} people
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Avg worked today</span>
            <Clock4 className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900">
            {avgWorkedHrs.toFixed(1)}h
          </div>
          <div className="mt-1 text-xs text-indigo-600 font-medium">
            Normal day: {org.dailyTargetHours}h
          </div>
        </div>

        {canSeeRevenue && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
              <span>Sales today</span>
              <IndianRupee className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900">
              {formatMoney(
                revenueToday.data?.total ?? 0,
                org.symbol,
                org.currency,
              )}
            </div>
            <div className="mt-1 text-xs text-emerald-700 font-medium">
              {revenueToday.data?.entries.length ?? 0} entries logged
            </div>
          </div>
        )}
      </div>

      {/* Split Grid: Everyone Today + Weekly Chart & Pay Snapshot */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.55fr_1fr] gap-4">
        {/* Everyone Today List */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Everyone today
              </h2>
              <p className="text-xs text-slate-500">
                Click any person to see their whole day, breaks, sales &amp; ID cards
              </p>
            </div>
            <Link
              href={`/org/${org.id}/people`}
              className="text-xs font-bold text-indigo-600 hover:underline shrink-0"
            >
              See all team
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {data.employees.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No employees in {org.name} yet. Click Add Employee to get
                started.
              </div>
            ) : (
              data.employees.map((emp) => {
                const workedSec = computeLiveWorkedSec(
                  emp.live.sessions,
                  nowMs,
                );
                const breakSec = computeLiveBreakSec(emp.live.sessions, nowMs);
                const targetSec = emp.dailyTargetHours * 3600;
                const pct = Math.min(
                  100,
                  Math.round((workedSec / targetSec) * 100),
                );

                return (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => setDrawerEmpId(emp.id)}
                    className="w-full text-left p-3.5 hover:bg-slate-50 cursor-pointer transition block"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-full ${emp.avatarColor} text-xs font-bold flex items-center justify-center shrink-0`}
                        >
                          {emp.avatarInitials}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 truncate">
                            {emp.name}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {emp.roleTitle} · {emp.live.todayPunchCount} punch
                            {emp.live.todayPunchCount === 1 ? "" : "es"}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <StatusBadge
                          status={emp.live.status}
                          reason={emp.live.lastBreakReason}
                        />
                        <div className="text-xs font-mono font-semibold text-slate-800 mt-1">
                          {formatHMS(workedSec)}
                        </div>
                      </div>
                    </div>
                    <div className="mt-2.5 flex items-center gap-3">
                      <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            pct >= 100 ? "bg-emerald-500" : "bg-indigo-600"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[11px] text-slate-500 shrink-0">
                        {pct}% of {emp.dailyTargetHours}h ·{" "}
                        <span className="text-amber-600">
                          {formatHM(breakSec)} away
                        </span>
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Weekly Attendance & Payroll Snapshot */}
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Weekly Attendance
                </h2>
                <p className="text-[11px] text-slate-500">
                  Present rate vs unavailable hours
                </p>
              </div>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                Last 5 Days
              </span>
            </div>
            <div className="flex items-end justify-between gap-2.5 h-36 pt-2">
              {data.weeklySeries.map((b) => (
                <div
                  key={b.dateKey}
                  className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end"
                >
                  <span className="text-[10px] font-semibold text-slate-600">
                    {b.presentPct}%
                  </span>
                  <div className="w-full max-w-[34px] bg-slate-100 rounded-t-lg overflow-hidden flex flex-col justify-end h-24">
                    <div
                      className="w-full bg-amber-300"
                      style={{ height: `${b.unavailablePct}%` }}
                    />
                    <div
                      className={`w-full ${
                        b.isToday ? "bg-indigo-600" : "bg-indigo-400"
                      }`}
                      style={{
                        height: `${Math.max(
                          b.presentPct > 0 ? 10 : 0,
                          b.presentPct - b.unavailablePct,
                        )}%`,
                      }}
                    />
                  </div>
                  <span
                    className={`text-[11px] ${
                      b.isToday ? "font-bold text-indigo-600" : "text-slate-500"
                    }`}
                  >
                    {b.day}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500" />
                Worked Hours
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-300" />
                Unavailable / Breaks
              </span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-bold text-slate-900">
                This Month&apos;s Pay Snapshot
              </h3>
              <Link
                href={`/org/${org.id}/payroll`}
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                Open Pay &amp; Payslips
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-2.5 mt-3">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <div className="text-xs text-slate-500">Full Gross Pay</div>
                <div className="text-base font-bold text-slate-900 mt-0.5">
                  {formatMoney(
                    data.payrollSnapshot.gross,
                    org.symbol,
                    org.currency,
                  )}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-100">
                <div className="text-xs text-emerald-700">
                  Take-Home Pay
                </div>
                <div className="text-base font-bold text-emerald-800 mt-0.5">
                  {formatMoney(
                    data.payrollSnapshot.net,
                    org.symbol,
                    org.currency,
                  )}
                </div>
              </div>
            </div>
            <div className="mt-2.5 text-xs text-slate-500 flex justify-between px-1">
              <span>Est. tax withheld</span>
              <span className="font-semibold text-slate-700">
                {formatMoney(
                  data.payrollSnapshot.tax,
                  org.symbol,
                  org.currency,
                )}
              </span>
            </div>
            <Link
              href={`/org/${org.id}/payroll`}
              className="mt-3 w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition"
            >
              <Calculator className="w-3.5 h-3.5" />
              Calculate Monthly Salary
            </Link>
          </div>
        </div>
      </div>

      {/* Drawers & Modals */}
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
