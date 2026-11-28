'use client';

import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import {
  computeSalary,
  formatMoney,
  type SalaryDeduction,
  type SalaryEarning,
} from '@/lib/domain/salary';
import { useToast } from '@/components/Providers';
import { Modal } from '@/components/ui/BadgesAndModal';
import type { OrgSummary } from '@/hooks/useAuth';
import type { OrgRole } from '@/models/OrganizationMembership';

export interface EditableEmployee {
  id: string;
  code: string;
  name: string;
  email: string;
  roleTitle: string;
  department: string;
  dailyTargetHours: number;
  monthlyTargetHours: number;
  salary: {
    taxRegime: string;
    earnings: SalaryEarning[];
    deductions: SalaryDeduction[];
  };
}

export function EmployeeSalaryModal(props: {
  open: boolean;
  org: OrgSummary;
  userRole: OrgRole;
  employee: EditableEmployee | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  if (!props.open) return null;
  return (
    <EmployeeSalaryModalInner
      key={`${props.org.id}-${props.employee?.id ?? 'new'}`}
      {...props}
    />
  );
}

function EmployeeSalaryModalInner({
  open,
  org,
  userRole,
  employee,
  onClose,
  onSaved,
}: {
  open: boolean;
  org: OrgSummary;
  userRole: OrgRole;
  employee: EditableEmployee | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { showToast } = useToast();
  const isEdit = Boolean(employee);
  const canEditProfile = userRole === 'SUPER_ADMIN' || userRole === 'HR_ADMIN';
  const canEditSalary =
    userRole === 'SUPER_ADMIN' ||
    userRole === 'PAYROLL_ADMIN' ||
    (!isEdit && userRole === 'HR_ADMIN');

  const regimes =
    org.currency === 'INR'
      ? ['New Regime (FY 26-27)', 'Old Regime (80C + HRA)', 'Contractor (10% TDS 194J)']
      : ['Federal Standard', 'Federal Standard + TX', 'Federal + CA State', '1099 Contractor'];

  const isINR = org.currency === 'INR';
  const prefix = org.name.slice(0, 3).toUpperCase() || 'EMP';

  const [name, setName] = useState(employee?.name ?? '');
  const [code, setCode] = useState(
    () => employee?.code ?? `${prefix}-${Math.floor(110 + Math.random() * 880)}`
  );
  const [roleTitle, setRoleTitle] = useState(employee?.roleTitle ?? '');
  const [department, setDepartment] = useState(
    employee?.department ?? 'Engineering'
  );
  const [email, setEmail] = useState(employee?.email ?? '');
  const [dailyTargetHours, setDailyTargetHours] = useState(
    employee?.dailyTargetHours ?? org.dailyTargetHours
  );
  const [monthlyTargetHours, setMonthlyTargetHours] = useState(
    employee?.monthlyTargetHours ?? org.monthlyTargetHours
  );
  const [taxRegime, setTaxRegime] = useState(
    employee?.salary.taxRegime || regimes[0]
  );
  const [earnings, setEarnings] = useState<SalaryEarning[]>(() =>
    employee
      ? employee.salary.earnings.map((x) => ({ ...x }))
      : isINR
      ? [
          { id: 'e1', name: 'Basic Salary', amount: 60000 },
          { id: 'e2', name: 'House Rent Allowance (HRA)', amount: 24000 },
          { id: 'e3', name: 'Special Allowance', amount: 16000 },
        ]
      : [
          { id: 'e1', name: 'Base Monthly Salary', amount: 8500 },
          { id: 'e2', name: 'Remote Office Stipend', amount: 300 },
        ]
  );
  const [deductions, setDeductions] = useState<SalaryDeduction[]>(() =>
    employee
      ? employee.salary.deductions.map((x) => ({ ...x }))
      : isINR
      ? [
          { id: 'd1', name: 'EPF (Employee Share)', mode: 'fixed', value: 1800 },
          { id: 'd2', name: 'Professional Tax', mode: 'fixed', value: 200 },
          { id: 'd3', name: 'Income Tax (TDS)', mode: 'percent', value: 10 },
        ]
      : [
          { id: 'd1', name: 'Federal Income Tax', mode: 'percent', value: 18 },
          {
            id: 'd2',
            name: 'FICA (Social Security & Medicare)',
            mode: 'percent',
            value: 7.65,
          },
        ]
  );
  const [saving, setSaving] = useState(false);

  const calc = computeSalary({ earnings, deductions });

  function addCustomEarning() {
    setEarnings((prev) => [
      ...prev,
      { id: `e-${Date.now()}`, name: 'Custom Allowance', amount: 0 },
    ]);
  }

  function addCustomDeduction() {
    setDeductions((prev) => [
      ...prev,
      { id: `d-${Date.now()}`, name: 'Custom Deduction', mode: 'fixed', value: 0 },
    ]);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Employee full name is required', 'error');
      return;
    }

    const cleanEarnings = earnings.filter((x) => x.name.trim());
    const cleanDeductions = deductions.filter((x) => x.name.trim());
    if (canEditSalary && cleanEarnings.length === 0) {
      showToast('At least one earning component is required', 'error');
      return;
    }

    setSaving(true);
    try {
      if (isEdit && employee) {
        const payload: Record<string, unknown> = {};
        if (canEditProfile) {
          payload.name = name.trim();
          payload.code = code.trim();
          payload.roleTitle = roleTitle.trim() || 'Team Member';
          payload.department = department.trim() || 'General';
          payload.email = email.trim();
          payload.dailyTargetHours = dailyTargetHours;
          payload.monthlyTargetHours = monthlyTargetHours;
        }
        if (canEditSalary) {
          payload.salary = {
            taxRegime,
            earnings: cleanEarnings,
            deductions: cleanDeductions,
          };
        }
        await apiFetch(`/api/orgs/${org.id}/employees/${employee.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showToast(`Updated ${name.trim()}'s profile & salary`);
      } else {
        await apiFetch(`/api/orgs/${org.id}/employees`, {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            code: code.trim(),
            roleTitle: roleTitle.trim() || 'Team Member',
            department: department.trim() || 'General',
            email:
              email.trim() ||
              `${name.trim().toLowerCase().replace(/\s+/g, '.')}@company.com`,
            dailyTargetHours,
            monthlyTargetHours,
            salary: {
              taxRegime,
              earnings: cleanEarnings,
              deductions: cleanDeductions,
            },
          }),
        });
        showToast(`Added ${name.trim()} to ${org.name}`);
      }
      onSaved();
      onClose();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to save employee',
        'error'
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose}>
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-900 truncate">
            {isEdit
              ? `Edit Employee & Salary — ${employee?.name}`
              : `Add Employee to ${org.name}`}
          </h3>
          <p className="text-xs text-slate-500 truncate">
            Configure profile, hour targets, custom salary components &amp; taxation (
            {org.currency})
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <form onSubmit={handleSave} className="flex flex-col flex-1 overflow-hidden">
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {/* Profile & Targets */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Full Name *
              </label>
              <input
                required
                disabled={!canEditProfile}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Ananya Rao"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Employee Code *
              </label>
              <input
                required
                disabled={!canEditProfile}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="APX-105"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Job Title *
              </label>
              <input
                required
                disabled={!canEditProfile}
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                placeholder="e.g. Frontend Engineer"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Department
              </label>
              <input
                disabled={!canEditProfile}
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Work Email *
              </label>
              <input
                type="email"
                required
                disabled={!canEditProfile}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 disabled:opacity-60"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Daily Target (h)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={1}
                  max={24}
                  disabled={!canEditProfile}
                  value={dailyTargetHours}
                  onChange={(e) =>
                    setDailyTargetHours(Number(e.target.value) || 8)
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Monthly Target (h)
                </label>
                <input
                  type="number"
                  min={1}
                  max={744}
                  disabled={!canEditProfile}
                  value={monthlyTargetHours}
                  onChange={(e) =>
                    setMonthlyTargetHours(Number(e.target.value) || 176)
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 disabled:opacity-60"
                />
              </div>
            </div>
          </div>

          {/* Earnings Builder */}
          <div className="border border-slate-200 rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-900">
                Monthly Earnings Components
              </span>
              {canEditSalary && (
                <button
                  type="button"
                  onClick={addCustomEarning}
                  className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-semibold hover:bg-indigo-100 flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Custom Earning
                </button>
              )}
            </div>
            <div className="space-y-2">
              {earnings.map((e, idx) => (
                <div key={e.id} className="flex items-center gap-2">
                  <input
                    disabled={!canEditSalary}
                    value={e.name}
                    onChange={(ev) => {
                      const val = ev.target.value;
                      setEarnings((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, name: val } : item
                        )
                      );
                    }}
                    placeholder="Component name"
                    aria-label="Earning name"
                    className="flex-1 min-w-0 px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50 disabled:opacity-60"
                  />
                  <div className="relative w-28 sm:w-32 shrink-0">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 font-semibold">
                      {org.symbol}
                    </span>
                    <input
                      type="number"
                      min={0}
                      disabled={!canEditSalary}
                      value={e.amount}
                      onChange={(ev) => {
                        const val = Number(ev.target.value) || 0;
                        setEarnings((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, amount: val } : item
                          )
                        );
                      }}
                      aria-label="Earning amount"
                      className="w-full pl-6 pr-2 py-1.5 border border-slate-200 rounded-lg text-right font-semibold disabled:opacity-60"
                    />
                  </div>
                  {canEditSalary && (
                    <button
                      type="button"
                      onClick={() =>
                        setEarnings((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="p-1.5 text-slate-400 hover:text-rose-600"
                      aria-label="Remove earning"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Taxation & Deductions Builder */}
          <div className="border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="font-bold text-slate-900">
                Taxes &amp; Custom Deductions
              </span>
              <div className="flex items-center gap-2 flex-wrap">
                <select
                  disabled={!canEditSalary}
                  value={taxRegime}
                  onChange={(ev) => setTaxRegime(ev.target.value)}
                  className="px-2.5 py-1 border border-slate-200 rounded-lg bg-slate-50 font-medium text-slate-700 disabled:opacity-60"
                >
                  {regimes.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                  {!regimes.includes(taxRegime) && (
                    <option value={taxRegime}>{taxRegime}</option>
                  )}
                </select>
                {canEditSalary && (
                  <button
                    type="button"
                    onClick={addCustomDeduction}
                    className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-semibold hover:bg-rose-100 flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" /> Custom Tax/Ded
                  </button>
                )}
              </div>
            </div>
            <div className="space-y-2">
              {deductions.map((ded, idx) => (
                <div
                  key={ded.id}
                  className="flex items-center gap-2 flex-wrap sm:flex-nowrap"
                >
                  <input
                    disabled={!canEditSalary}
                    value={ded.name}
                    onChange={(ev) => {
                      const val = ev.target.value;
                      setDeductions((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, name: val } : item
                        )
                      );
                    }}
                    placeholder="Tax or deduction label"
                    aria-label="Deduction name"
                    className="flex-1 min-w-[130px] px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50 disabled:opacity-60"
                  />
                  <select
                    disabled={!canEditSalary}
                    value={ded.mode}
                    onChange={(ev) => {
                      const mode = ev.target.value as 'fixed' | 'percent';
                      setDeductions((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, mode } : item
                        )
                      );
                    }}
                    aria-label="Deduction mode"
                    className="px-2 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-700 font-medium disabled:opacity-60"
                  >
                    <option value="fixed">Fixed ({org.symbol})</option>
                    <option value="percent">% of Gross</option>
                  </select>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    disabled={!canEditSalary}
                    value={ded.value}
                    onChange={(ev) => {
                      const val = Number(ev.target.value) || 0;
                      setDeductions((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, value: val } : item
                        )
                      );
                    }}
                    aria-label="Deduction value"
                    className="w-24 px-2.5 py-1.5 border border-slate-200 rounded-lg text-right font-semibold disabled:opacity-60"
                  />
                  {canEditSalary && (
                    <button
                      type="button"
                      onClick={() =>
                        setDeductions((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="p-1.5 text-slate-400 hover:text-rose-600"
                      aria-label="Remove deduction"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Live Calculation Summary */}
          <div
            data-testid="salary-live-preview"
            className="bg-slate-900 text-white rounded-2xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3"
          >
            <div>
              <div className="text-[10px] text-slate-400 uppercase">
                Gross Monthly
              </div>
              <div className="text-sm font-bold mt-0.5">
                {formatMoney(calc.gross, org.symbol, org.currency)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 uppercase">
                Deductions / Tax
              </div>
              <div className="text-sm font-bold text-rose-300 mt-0.5">
                -{formatMoney(calc.totalDeductions, org.symbol, org.currency)}{' '}
                <span className="text-[10px] font-normal">
                  ({calc.effectiveTaxRate.toFixed(1)}% tax)
                </span>
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 uppercase">
                Net Take-Home
              </div>
              <div
                data-testid="salary-preview-net"
                className="text-sm font-bold text-emerald-400 mt-0.5"
              >
                {formatMoney(calc.net, org.symbol, org.currency)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 uppercase">
                Annual CTC
              </div>
              <div className="text-sm font-bold text-indigo-300 mt-0.5">
                {formatMoney(calc.annualCTC, org.symbol, org.currency)}
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-200"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold shadow-sm"
          >
            {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Add Employee'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
