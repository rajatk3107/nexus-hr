'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Calculator, Calendar, Clock, Download } from 'lucide-react';
import { apiFetch, downloadFile } from '@/lib/api-client';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import {
  formatMoney,
  getPreviousMonthKey,
  type MonthlySalaryEstimate,
  type SalaryResult,
} from '@/lib/domain/salary';
import { useOrg } from '@/components/layout/OrgContext';
import { useToast } from '@/components/Providers';
import { PageShimmerSkeleton } from '@/components/ui/Skeleton';
import { QueryErrorState } from '@/components/ui/QueryErrorState';

interface MeSalaryResponse {
  month: string;
  employee: {
    id: string;
    code: string;
    name: string;
    roleTitle: string;
    department: string;
    dailyTargetHours: number;
    monthlyOffDays: number;
  };
  salary: {
    taxRegime: string;
    earnings: Array<{ id: string; name: string; amount: number }>;
    deductions: Array<{
      id: string;
      name: string;
      mode: 'fixed' | 'percent';
      value: number;
    }>;
  };
  computedSalary: SalaryResult;
  salaryEstimate: MonthlySalaryEstimate;
}

export default function MeSalaryPage() {
  const { org } = useOrg();
  const { showToast } = useToast();
  const currentMonth = getDateKeyInTimezone(org.timezone).slice(0, 7);
  const lastMonth = getPreviousMonthKey(currentMonth);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);

  const { data, isLoading, isError, error, isFetching, refetch } = useQuery({
    queryKey: ['org', org.id, 'me', 'salary', selectedMonth],
    queryFn: () =>
      apiFetch<MeSalaryResponse>(
        `/api/orgs/${org.id}/me/salary?month=${selectedMonth}`
      ),
  });

  async function handleCalculate() {
    const res = await refetch();
    const estNet = res.data?.salaryEstimate?.estimatedNet ?? data?.salaryEstimate?.estimatedNet ?? 0;
    showToast(
      `Calculated ${selectedMonth} salary — Est. Net: ${formatMoney(
        estNet,
        org.symbol,
        org.currency
      )}`
    );
  }

  if (isError && !data) {
    return (
      <QueryErrorState
        title="Could not load your salary"
        error={error}
        onRetry={() => refetch()}
      />
    );
  }

  if (isLoading || !data) {
    return <PageShimmerSkeleton />;
  }

  const c = data.computedSalary;
  const est = data.salaryEstimate;

  async function handleDownloadPayslip() {
    if (!data) return;
    try {
      await downloadFile(
        `/api/orgs/${org.id}/exports/payslip/${data.employee.id}.pdf?month=${selectedMonth}`,
        `payslip-${data.employee.code}-${selectedMonth}.pdf`
      );
      showToast(`Payslip PDF downloaded (${selectedMonth})`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to download payslip',
        'error'
      );
    }
  }

  return (
    <div className="space-y-4">
      {/* Period Selector */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
          <Calculator className="w-4 h-4 text-indigo-600" />
          <span>Estimate Period</span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setSelectedMonth(lastMonth)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
              selectedMonth === lastMonth
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Last Month ({lastMonth})
          </button>
          <button
            type="button"
            onClick={() => setSelectedMonth(currentMonth)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
              selectedMonth === currentMonth
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            This Month ({currentMonth})
          </button>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-100 px-2.5 py-1.5 rounded-xl">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => {
                if (e.target.value) setSelectedMonth(e.target.value);
              }}
              aria-label="Select salary month"
              className="bg-transparent rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 text-xs font-semibold"
            />
          </div>
          <button
            type="button"
            disabled={isFetching}
            onClick={handleCalculate}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition disabled:opacity-60"
          >
            <Calculator className="w-3.5 h-3.5" />
            {isFetching ? 'Calculating…' : 'Calculate Salary'}
          </button>
        </div>
      </div>

      {/* Hero Net Card + Estimated Payout */}
      <div className="bg-slate-900 text-white rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs text-slate-400">
              Estimated Net Payout ({selectedMonth})
            </div>
            <div className="text-3xl font-bold mt-1 text-emerald-400">
              {formatMoney(est.estimatedNet, org.symbol, org.currency)}
            </div>
            <div className="text-[11px] text-slate-300 mt-1 flex items-center gap-2 flex-wrap">
              <span>
                {est.workedHours.toFixed(1)}h worked / {est.targetMonthHours}h
                required ({est.dailyTargetHours}h × {est.totalWorkingDays}d)
              </span>
              {est.overtimeHours > 0 ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-semibold">
                  <Clock className="w-3 h-3" />
                  Overtime: +{est.overtimeHours.toFixed(1)}h
                </span>
              ) : est.targetMonthHours - est.workedHours > 0.05 ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 font-semibold">
                  <Clock className="w-3 h-3" />
                  Shortfall: -
                  {(est.targetMonthHours - est.workedHours).toFixed(1)}h
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-semibold">
                  <Clock className="w-3 h-3" />
                  Full Attendance (100%)
                </span>
              )}
            </div>
            {est.overtimeHours > 0 && (
              <div className="text-[11px] text-indigo-300 mt-1">
                Regular:{' '}
                {formatMoney(est.regularNet, org.symbol, org.currency)}{' '}
                {est.includeOvertime
                  ? `+ OT (${est.overtimeMultiplier}x): ${formatMoney(est.overtimeNet, org.symbol, org.currency)}`
                  : '(Overtime excluded per org policy)'}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-1 rounded-lg bg-white/10 text-xs font-semibold">
              {data.salary.taxRegime}
            </span>
            <button
              type="button"
              onClick={handleDownloadPayslip}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
            >
              <Download className="w-3.5 h-3.5" /> Download PDF Payslip
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-white/10 text-xs">
          <div>
            <span className="text-slate-400 block">Base Net</span>
            <strong>{formatMoney(c.net, org.symbol, org.currency)}</strong>
          </div>
          <div>
            <span className="text-slate-400 block">Base Gross</span>
            <strong>{formatMoney(c.gross, org.symbol, org.currency)}</strong>
          </div>
          <div>
            <span className="text-slate-400 block">Deductions</span>
            <strong className="text-rose-300">
              -{formatMoney(c.totalDeductions, org.symbol, org.currency)}
            </strong>
          </div>
          <div>
            <span className="text-slate-400 block">Annual CTC</span>
            <strong>{formatMoney(c.annualCTC, org.symbol, org.currency)}</strong>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 text-xs">
          <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
            Earnings Breakdown
          </h3>
          {data.salary.earnings.map((e) => (
            <div key={e.id} className="flex justify-between py-1">
              <span className="text-slate-600">{e.name}</span>
              <span className="font-semibold text-slate-900">
                {formatMoney(e.amount, org.symbol, org.currency)}
              </span>
            </div>
          ))}
          <div className="flex justify-between pt-2 border-t border-slate-100 font-bold text-slate-900">
            <span>Total Gross</span>
            <span>{formatMoney(c.gross, org.symbol, org.currency)}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 text-xs">
          <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
            Taxes &amp; Deductions
          </h3>
          {c.computedDeductions.map((d) => (
            <div key={d.id} className="flex justify-between py-1">
              <span className="text-slate-600">
                {d.name} {d.mode === 'percent' ? `(${d.value}%)` : ''}
              </span>
              <span className="font-semibold text-rose-600">
                -{formatMoney(d.computedAmount, org.symbol, org.currency)}
              </span>
            </div>
          ))}
          <div className="flex justify-between pt-2 border-t border-slate-100 font-bold text-rose-700">
            <span>
              Total Deductions (Eff. Tax {c.effectiveTaxRate.toFixed(1)}%)
            </span>
            <span>-{formatMoney(c.totalDeductions, org.symbol, org.currency)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
