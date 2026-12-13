'use client';

import React from 'react';
import { Download } from 'lucide-react';
import { formatMoney } from '@/lib/domain/salary';
import type { OrgSummary } from '@/hooks/useAuth';
import type { EmployeeDetailResponse } from './types';

/** Monthly pay in plain words, plus the payslip download. */
export function SalaryTab({
  data,
  org,
  canDownloadPayslip,
  onDownloadPayslip,
}: {
  data: EmployeeDetailResponse;
  org: OrgSummary;
  canDownloadPayslip: boolean;
  onDownloadPayslip: () => void;
}) {
  const s = data.employee.computedSalary;
  const money = (n: number) => formatMoney(n, org.symbol, org.currency);

  return (
    <div className="space-y-3 text-xs">
      <div className="p-4 rounded-2xl bg-slate-900 text-white">
        <div className="text-slate-400">Take-home pay per month</div>
        <div className="mt-1 text-2xl font-bold text-emerald-400">{money(s.net)}</div>
      </div>
      <dl className="grid grid-cols-2 gap-2">
        <div className="p-3 rounded-xl border border-slate-200">
          <dt className="text-slate-500">Before deductions</dt>
          <dd className="mt-0.5 text-base font-bold text-slate-900">{money(s.gross)}</dd>
        </div>
        <div className="p-3 rounded-xl border border-slate-200">
          <dt className="text-slate-500">Deductions &amp; tax</dt>
          <dd className="mt-0.5 text-base font-bold text-slate-900">
            {money(s.totalDeductions)}
            <span className="text-xs font-normal text-slate-400"> ({s.effectiveTaxRate.toFixed(1)}%)</span>
          </dd>
        </div>
      </dl>
      <div className="text-[11px] text-slate-500">Tax regime: {data.employee.salary.taxRegime}</div>
      {canDownloadPayslip && (
        <button
          type="button"
          onClick={onDownloadPayslip}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 font-semibold text-slate-700"
        >
          <Download aria-hidden="true" className="w-3.5 h-3.5" /> Download PDF payslip ({data.month})
        </button>
      )}
    </div>
  );
}
