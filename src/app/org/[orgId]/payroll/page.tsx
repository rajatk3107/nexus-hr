"use client";

import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Calculator,
  Calendar,
  Clock,
  Download,
  Save,
  SlidersHorizontal,
} from "lucide-react";
import { apiFetch, downloadFile } from "@/lib/api-client";
import { getDateKeyInTimezone } from "@/lib/domain/attendance";
import {
  formatMoney,
  getPreviousMonthKey,
  type MonthlySalaryEstimate,
  type SalaryResult,
} from "@/lib/domain/salary";
import { useOrg } from "@/components/layout/OrgContext";
import { useToast } from "@/components/Providers";
import { PageShimmerSkeleton } from "@/components/ui/Skeleton";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import {
  EmployeeSalaryModal,
  type EditableEmployee,
} from "@/components/modals/EmployeeSalaryModal";

interface PayrollEmployee extends EditableEmployee {
  avatarInitials: string;
  avatarColor: string;
  computedSalary: SalaryResult;
  salaryEstimate: MonthlySalaryEstimate;
}

const PRESET_MULTIPLIERS = [1, 1.25, 1.5, 2];

export default function PayrollPage() {
  const { org, membership } = useOrg();
  const { showToast } = useToast();
  const qc = useQueryClient();

  const currentMonth = getDateKeyInTimezone(org.timezone).slice(0, 7);
  const lastMonth = getPreviousMonthKey(currentMonth);

  const orgIncludeOt = org.includeOvertime ?? false;
  const orgOtMult = org.overtimeMultiplier ?? 1;

  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [includeOvertime, setIncludeOvertime] = useState(orgIncludeOt);
  const [overtimeMultiplier, setOvertimeMultiplier] = useState(orgOtMult);
  const [customMode, setCustomMode] = useState(
    !PRESET_MULTIPLIERS.includes(orgOtMult),
  );
  const [savingPolicy, setSavingPolicy] = useState(false);

  const [editingEmp, setEditingEmp] = useState<EditableEmployee | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const { data, isLoading, isError, error, isFetching, refetch } = useQuery({
    queryKey: [
      "org",
      org.id,
      "employees",
      "payroll",
      selectedMonth,
      includeOvertime,
      overtimeMultiplier,
    ],
    queryFn: () =>
      apiFetch<{ month: string; employees: PayrollEmployee[] }>(
        `/api/orgs/${org.id}/employees?month=${selectedMonth}&includeOvertime=${includeOvertime}&overtimeMultiplier=${overtimeMultiplier}`,
      ),
  });

  async function handleCalculateSalary() {
    const res = await refetch();
    const list = res.data?.employees || data?.employees || [];
    const totalEstNet = list.reduce(
      (sum, emp) => sum + emp.salaryEstimate.estimatedNet,
      0
    );
    showToast(
      `Calculated ${selectedMonth} salary — Est. Net Payout: ${formatMoney(
        totalEstNet,
        org.symbol,
        org.currency
      )}`
    );
  }

  const canEditSalary =
    membership.role === "SUPER_ADMIN" || membership.role === "PAYROLL_ADMIN";
  const canDownloadPayslip =
    membership.role === "SUPER_ADMIN" || membership.role === "PAYROLL_ADMIN";
  const isSuperAdmin = membership.role === "SUPER_ADMIN";
  const policyChanged =
    includeOvertime !== orgIncludeOt || overtimeMultiplier !== orgOtMult;

  async function handleSaveOvertimePolicy() {
    setSavingPolicy(true);
    try {
      await apiFetch(`/api/orgs/${org.id}/policy`, {
        method: "PATCH",
        body: JSON.stringify({
          includeOvertime,
          overtimeMultiplier,
        }),
      });
      await qc.invalidateQueries({ queryKey: ["auth", "me"] });
      showToast(
        includeOvertime
          ? `Saved org overtime policy (${overtimeMultiplier}x normal rate)`
          : "Saved org overtime policy (excluded from salary)",
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to save overtime policy",
        "error",
      );
    } finally {
      setSavingPolicy(false);
    }
  }

  async function handlePayslip(emp: PayrollEmployee) {
    try {
      await downloadFile(
        `/api/orgs/${org.id}/exports/payslip/${emp.id}.pdf?month=${selectedMonth}`,
        `payslip-${emp.code}-${selectedMonth}.pdf`,
      );
      showToast(`Downloaded payslip for ${emp.name} (${selectedMonth})`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to download PDF",
        "error",
      );
    }
  }

  if (isError && !data) {
    return (
      <QueryErrorState
        title="Could not load payroll"
        error={error}
        onRetry={() => refetch()}
      />
    );
  }

  if (isLoading || !data) {
    return <PageShimmerSkeleton />;
  }

  const sums = data.employees.reduce(
    (a, e) => {
      a.gross += e.computedSalary.gross;
      a.ded += e.computedSalary.totalDeductions;
      a.net += e.computedSalary.net;
      a.tax += e.computedSalary.totalTaxOnly;
      a.estGross += e.salaryEstimate.estimatedGross;
      a.estNet += e.salaryEstimate.estimatedNet;
      a.totalOtHours += e.salaryEstimate.overtimeHours;
      a.totalOtNet += e.salaryEstimate.overtimeNet;
      return a;
    },
    {
      gross: 0,
      ded: 0,
      net: 0,
      tax: 0,
      estGross: 0,
      estNet: 0,
      totalOtHours: 0,
      totalOtNet: 0,
    },
  );

  return (
    <div className="space-y-4">
      {/* Guided 3-Step Salary & Overtime Calculator */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Step 1 */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-indigo-700">
              Step 1 · Which Month?
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setSelectedMonth(lastMonth)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                  selectedMonth === lastMonth
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                Last Month ({lastMonth})
              </button>
              <button
                type="button"
                onClick={() => setSelectedMonth(currentMonth)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                  selectedMonth === currentMonth
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                This Month ({currentMonth})
              </button>
              <div className="min-h-[38px] inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-100 px-2.5 py-1.5 rounded-xl">
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => {
                    if (e.target.value) setSelectedMonth(e.target.value);
                  }}
                  aria-label="Select payroll month"
                  className="bg-transparent rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 text-xs font-semibold"
                />
              </div>
            </div>
          </div>

          {/* Step 2 */}
          <div className="space-y-2 text-xs">
            <div className="text-xs font-bold text-indigo-700">
              Step 2 · Pay for Extra Hours?
            </div>
            <div className="flex flex-col gap-2">
              <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeOvertime}
                  onChange={(e) => setIncludeOvertime(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Include Overtime Hours in Salary</span>
              </label>

              {includeOvertime ? (
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-slate-500">Rate:</span>
                  <select
                    value={customMode ? "custom" : String(overtimeMultiplier)}
                    onChange={(e) => {
                      if (e.target.value === "custom") {
                        setCustomMode(true);
                      } else {
                        setCustomMode(false);
                        setOvertimeMultiplier(Number(e.target.value) || 1);
                      }
                    }}
                    aria-label="Overtime rate multiplier"
                    className="min-h-[36px] px-2.5 py-1.5 border border-slate-200 rounded-xl bg-slate-50 font-semibold text-slate-800"
                  >
                    <option value="1">1x (Same as normal rate)</option>
                    <option value="1.25">1.25x Normal Rate</option>
                    <option value="1.5">1.5x Normal Rate</option>
                    <option value="2">2x (Double normal rate)</option>
                    <option value="custom">Custom Multiple</option>
                  </select>
                  {customMode && (
                    <div className="inline-flex items-center gap-1">
                      <input
                        type="number"
                        step="0.1"
                        min={0.5}
                        max={10}
                        value={overtimeMultiplier}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setOvertimeMultiplier(
                            Number.isFinite(v) && v >= 0.5 ? v : 1,
                          );
                        }}
                        aria-label="Custom overtime multiplier"
                        className="w-20 px-2 py-1.5 border border-slate-200 rounded-xl bg-slate-50 text-right font-semibold"
                      />
                      <span className="text-slate-500 font-semibold">×</span>
                    </div>
                  )}
                </div>
              ) : (
                <span className="text-xs text-slate-400">
                  Overtime hours are shown without extra pay
                </span>
              )}
            </div>
          </div>

          {/* Step 3 */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-indigo-700">
                Step 3 · Calculate &amp; Send
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Prorated by worked days &amp; hours
              </div>
            </div>
            <button
              type="button"
              disabled={isFetching}
              onClick={handleCalculateSalary}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shrink-0 disabled:opacity-60"
            >
              <Calculator className="w-3.5 h-3.5" />
              {isFetching ? 'Calculating…' : 'Calculate Salary'}
            </button>
          </div>
        </div>

        {isSuperAdmin && policyChanged && (
          <div className="pt-3 border-t border-slate-100 flex items-center justify-end">
            <button
              type="button"
              disabled={savingPolicy}
              onClick={handleSaveOvertimePolicy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold shrink-0 disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              {savingPolicy ? "Saving…" : "Save overtime rule as company default"}
            </button>
          </div>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500 font-medium">Full Monthly Pay (Before Tax)</div>
          <div className="text-xl font-bold text-slate-900 mt-1">
            {formatMoney(sums.gross, org.symbol, org.currency)}
          </div>
          <div className="text-xs text-slate-400 mt-0.5">
            {data.employees.length} team members
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500 font-medium">Full Monthly Take-Home</div>
          <div className="text-xl font-bold text-slate-900 mt-1">
            {formatMoney(sums.net, org.symbol, org.currency)}
          </div>
          <div className="text-xs text-rose-600 mt-0.5">
            -{formatMoney(sums.ded, org.symbol, org.currency)} ded/tax
          </div>
        </div>
        <div className="bg-indigo-50/60 border border-indigo-200 rounded-2xl p-4">
          <div className="text-xs text-indigo-800 font-medium">
            Est. Gross ({selectedMonth})
          </div>
          <div className="text-xl font-bold text-indigo-900 mt-1">
            {formatMoney(sums.estGross, org.symbol, org.currency)}
          </div>
          <div className="text-[11px] text-indigo-600 mt-0.5">
            Total OT: {sums.totalOtHours.toFixed(1)}h
          </div>
        </div>
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4">
          <div className="text-xs text-emerald-800 font-medium">
            Est. Net Payout ({selectedMonth})
          </div>
          <div className="text-xl font-bold text-emerald-800 mt-1">
            {formatMoney(sums.estNet, org.symbol, org.currency)}
          </div>
          <div className="text-[11px] text-emerald-700 mt-0.5">
            {includeOvertime
              ? `Includes ${overtimeMultiplier}x OT (+${formatMoney(sums.totalOtNet, org.symbol, org.currency)})`
              : "Regular hours only (OT excluded)"}
          </div>
        </div>
      </div>

      {/* Employee Cards */}
      <div className="space-y-3">
        {data.employees.map((emp) => {
          const c = emp.computedSalary;
          const est = emp.salaryEstimate;

          return (
            <div
              key={emp.id}
              className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-9 h-9 rounded-full ${emp.avatarColor} text-xs font-bold flex items-center justify-center shrink-0`}
                  >
                    {emp.avatarInitials}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      {emp.name}
                    </div>
                    <div className="text-xs text-slate-500">
                      {emp.roleTitle} ·{" "}
                      <span className="font-medium text-indigo-600">
                        {emp.salary.taxRegime}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  {canDownloadPayslip && (
                    <button
                      type="button"
                      onClick={() => handlePayslip(emp)}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" /> PDF Payslip
                    </button>
                  )}
                  {canEditSalary && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingEmp(emp);
                        setModalOpen(true);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" /> Customize
                      Salary &amp; Tax
                    </button>
                  )}
                </div>
              </div>

              {/* Prorated Estimate Banner */}
              <div className="bg-slate-900 text-white rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="space-y-1">
                  <div className="text-[11px] text-slate-300 flex items-center gap-2 flex-wrap">
                    <span>
                      {selectedMonth}:{" "}
                      <strong>{est.workedHours.toFixed(1)}h</strong> worked /{" "}
                      {est.targetMonthHours}h required ({est.dailyTargetHours}h
                      × {est.totalWorkingDays}d)
                    </span>
                    {est.overtimeHours > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-400/30">
                        <Clock className="w-3 h-3" />
                        Overtime: +{est.overtimeHours.toFixed(1)}h
                      </span>
                    ) : est.targetMonthHours - est.workedHours > 0.05 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-rose-500/20 text-rose-300 border border-rose-400/30">
                        <Clock className="w-3 h-3" />
                        Shortfall: -
                        {(est.targetMonthHours - est.workedHours).toFixed(1)}h
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                        <Clock className="w-3 h-3" />
                        Full Attendance (100%)
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-indigo-300">
                    Normal Rate:{" "}
                    {formatMoney(est.hourlyRateNet, org.symbol, org.currency)}
                    /hr net · Regular:{" "}
                    {formatMoney(est.regularNet, org.symbol, org.currency)}
                    {est.overtimeHours > 0 &&
                      (includeOvertime
                        ? ` + OT (${overtimeMultiplier}x): ${formatMoney(est.overtimeNet, org.symbol, org.currency)}`
                        : " (OT not added to pay)")}
                  </div>
                </div>
                <div className="text-left sm:text-right shrink-0">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">
                    Estimated Net Payout
                  </div>
                  <div className="text-base font-bold text-emerald-400">
                    {formatMoney(est.estimatedNet, org.symbol, org.currency)}{" "}
                    <span className="text-[11px] font-normal text-slate-300">
                      (Gross{" "}
                      {formatMoney(
                        est.estimatedGross,
                        org.symbol,
                        org.currency,
                      )}
                      )
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="bg-slate-50 rounded-xl p-3 space-y-1.5">
                  <div className="font-semibold text-slate-700 flex justify-between border-b border-slate-200 pb-1">
                    <span>Earnings ({emp.salary.earnings.length})</span>
                    <span>
                      {formatMoney(c.gross, org.symbol, org.currency)}
                    </span>
                  </div>
                  {emp.salary.earnings.map((item) => (
                    <div
                      key={item.id}
                      className="flex justify-between text-slate-600"
                    >
                      <span>{item.name}</span>
                      <span className="font-medium text-slate-800">
                        {formatMoney(item.amount, org.symbol, org.currency)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="bg-rose-50/40 border border-rose-100 rounded-xl p-3 space-y-1.5">
                  <div className="font-semibold text-rose-800 flex justify-between border-b border-rose-200/70 pb-1">
                    <span>
                      Taxes &amp; Deductions ({emp.salary.deductions.length})
                    </span>
                    <span>
                      -
                      {formatMoney(c.totalDeductions, org.symbol, org.currency)}
                    </span>
                  </div>
                  {c.computedDeductions.map((item) => (
                    <div
                      key={item.id}
                      className="flex justify-between text-slate-600"
                    >
                      <span>
                        {item.name}{" "}
                        {item.mode === "percent" && (
                          <span className="text-[10px] text-slate-400">
                            ({item.value}%)
                          </span>
                        )}
                      </span>
                      <span className="font-medium text-rose-700">
                        -
                        {formatMoney(
                          item.computedAmount,
                          org.symbol,
                          org.currency,
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                <span className="text-slate-500">
                  Annual CTC:{" "}
                  <strong className="text-slate-800">
                    {formatMoney(c.annualCTC, org.symbol, org.currency)}
                  </strong>{" "}
                  · Eff. Tax:{" "}
                  <strong className="text-amber-700">
                    {c.effectiveTaxRate.toFixed(1)}%
                  </strong>
                </span>
                <span className="text-sm font-bold text-emerald-700">
                  Base Net Monthly:{" "}
                  {formatMoney(c.net, org.symbol, org.currency)}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <EmployeeSalaryModal
        open={modalOpen}
        org={org}
        userRole={membership.role}
        employee={editingEmp}
        onClose={() => setModalOpen(false)}
        onSaved={() => qc.invalidateQueries({ queryKey: ["org", org.id] })}
      />
    </div>
  );
}
