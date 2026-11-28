'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { apiFetch, downloadFile } from '@/lib/api-client';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import { formatMoney, type SalaryResult } from '@/lib/domain/salary';
import { useOrg } from '@/components/layout/OrgContext';
import { useToast } from '@/components/Providers';

interface MeSalaryResponse {
  employee: {
    id: string;
    code: string;
    name: string;
    roleTitle: string;
    department: string;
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
}

export default function MeSalaryPage() {
  const { org } = useOrg();
  const { showToast } = useToast();
  const currentMonth = getDateKeyInTimezone(org.timezone).slice(0, 7);

  const { data, isLoading } = useQuery({
    queryKey: ['org', org.id, 'me', 'salary'],
    queryFn: () => apiFetch<MeSalaryResponse>(`/api/orgs/${org.id}/me/salary`),
  });

  if (isLoading || !data) {
    return (
      <div className="space-y-4">
        <div className="h-44 bg-slate-900/10 rounded-2xl animate-pulse" />
        <div className="h-52 bg-white border border-slate-200 rounded-2xl animate-pulse" />
      </div>
    );
  }

  const c = data.computedSalary;

  async function handleDownloadPayslip() {
    if (!data) return;
    try {
      await downloadFile(
        `/api/orgs/${org.id}/exports/payslip/${data.employee.id}.pdf?month=${currentMonth}`,
        `payslip-${data.employee.code}-${currentMonth}.pdf`
      );
      showToast('Payslip PDF downloaded');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to download payslip',
        'error'
      );
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-slate-900 text-white rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs text-slate-400">Net Monthly Take-Home</div>
            <div className="text-3xl font-bold mt-1">
              {formatMoney(c.net, org.symbol, org.currency)}
            </div>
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
        <div className="grid grid-cols-3 gap-2 pt-3 border-t border-white/10 text-xs">
          <div>
            <span className="text-slate-400 block">Gross</span>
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
