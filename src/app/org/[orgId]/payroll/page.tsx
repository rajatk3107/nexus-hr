'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, SlidersHorizontal } from 'lucide-react';
import { apiFetch, downloadFile } from '@/lib/api-client';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import { formatMoney, type SalaryResult } from '@/lib/domain/salary';
import { useOrg } from '@/components/layout/OrgContext';
import { useToast } from '@/components/Providers';
import {
  EmployeeSalaryModal,
  type EditableEmployee,
} from '@/components/modals/EmployeeSalaryModal';

interface PayrollEmployee extends EditableEmployee {
  avatarInitials: string;
  avatarColor: string;
  computedSalary: SalaryResult;
}

export default function PayrollPage() {
  const { org, membership } = useOrg();
  const { showToast } = useToast();
  const qc = useQueryClient();

  const currentMonth = getDateKeyInTimezone(org.timezone).slice(0, 7);
  const [editingEmp, setEditingEmp] = useState<EditableEmployee | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['org', org.id, 'employees'],
    queryFn: () =>
      apiFetch<{ employees: PayrollEmployee[] }>(
        `/api/orgs/${org.id}/employees`
      ),
  });

  const canEditSalary =
    membership.role === 'SUPER_ADMIN' || membership.role === 'PAYROLL_ADMIN';
  const canDownloadPayslip =
    membership.role === 'SUPER_ADMIN' || membership.role === 'PAYROLL_ADMIN';

  async function handlePayslip(emp: PayrollEmployee) {
    try {
      await downloadFile(
        `/api/orgs/${org.id}/exports/payslip/${emp.id}.pdf?month=${currentMonth}`,
        `payslip-${emp.code}-${currentMonth}.pdf`
      );
      showToast(`Downloaded payslip for ${emp.name}`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to download PDF',
        'error'
      );
    }
  }

  if (isLoading || !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-24 bg-white border border-slate-200 rounded-2xl animate-pulse"
            />
          ))}
        </div>
        <div className="h-56 bg-white border border-slate-200 rounded-2xl animate-pulse" />
      </div>
    );
  }

  const sums = data.employees.reduce(
    (a, e) => {
      a.gross += e.computedSalary.gross;
      a.ded += e.computedSalary.totalDeductions;
      a.net += e.computedSalary.net;
      a.tax += e.computedSalary.totalTaxOnly;
      return a;
    },
    { gross: 0, ded: 0, net: 0, tax: 0 }
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">Monthly Gross</div>
          <div className="text-xl font-bold text-slate-900 mt-1">
            {formatMoney(sums.gross, org.symbol, org.currency)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {data.employees.length} employees
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">Total Deductions</div>
          <div className="text-xl font-bold text-rose-600 mt-1">
            {formatMoney(sums.ded, org.symbol, org.currency)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Tax + Statutory
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">Est. Tax Withheld</div>
          <div className="text-xl font-bold text-amber-600 mt-1">
            {formatMoney(sums.tax, org.symbol, org.currency)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {sums.gross ? ((sums.tax / sums.gross) * 100).toFixed(1) : 0}% eff.
            rate
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">Net Take-Home</div>
          <div className="text-xl font-bold text-emerald-700 mt-1">
            {formatMoney(sums.net, org.symbol, org.currency)}
          </div>
          <div className="text-[11px] text-emerald-600 mt-0.5">
            Ready for payout
          </div>
        </div>
      </div>

      <div className="space-y-3">
        {data.employees.map((emp) => {
          const c = emp.computedSalary;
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
                      {emp.roleTitle} ·{' '}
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
                      {formatMoney(
                        c.totalDeductions,
                        org.symbol,
                        org.currency
                      )}
                    </span>
                  </div>
                  {c.computedDeductions.map((item) => (
                    <div
                      key={item.id}
                      className="flex justify-between text-slate-600"
                    >
                      <span>
                        {item.name}{' '}
                        {item.mode === 'percent' && (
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
                          org.currency
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                <span className="text-slate-500">
                  Annual CTC:{' '}
                  <strong className="text-slate-800">
                    {formatMoney(c.annualCTC, org.symbol, org.currency)}
                  </strong>{' '}
                  · Eff. Tax:{' '}
                  <strong className="text-amber-700">
                    {c.effectiveTaxRate.toFixed(1)}%
                  </strong>
                </span>
                <span className="text-sm font-bold text-emerald-700">
                  Net Monthly: {formatMoney(c.net, org.symbol, org.currency)}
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
        onSaved={() => qc.invalidateQueries({ queryKey: ['org', org.id] })}
      />
    </div>
  );
}
