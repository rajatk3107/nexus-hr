'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { useOrg } from '@/components/layout/OrgContext';
import { useToast } from '@/components/Providers';
import { RoleBadge } from '@/components/ui/BadgesAndModal';
import { NumberInput } from '@/components/ui/NumberInput';
import { can } from '@/lib/permissions';
import { CURRENCY_SYMBOLS, type SupportedCurrency } from '@/lib/domain/salary';

export default function OrgsPage() {
  const { org, membership, memberships, switchOrg, openCreateOrgModal } =
    useOrg();
  const { showToast } = useToast();
  const qc = useQueryClient();

  const [dailyTarget, setDailyTarget] = useState(org.dailyTargetHours);
  const [monthlyTarget, setMonthlyTarget] = useState(org.monthlyTargetHours);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [savingPlacement, setSavingPlacement] = useState(false);
  const placement = org.punchButtonPlacement ?? 'BESIDE_NAME';
  const [savingCurrency, setSavingCurrency] = useState(false);

  async function handleSavePolicy(e: React.FormEvent) {
    e.preventDefault();
    setSavingPolicy(true);
    try {
      await apiFetch(`/api/orgs/${org.id}/policy`, {
        method: 'PATCH',
        body: JSON.stringify({
          dailyTargetHours: dailyTarget,
          monthlyTargetHours: monthlyTarget,
        }),
      });
      await qc.invalidateQueries({ queryKey: ['auth', 'me'] });
      showToast(
        `Updated work policy to ${dailyTarget}h/day, ${monthlyTarget}h/month`
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to update policy',
        'error'
      );
    } finally {
      setSavingPolicy(false);
    }
  }

  async function handlePlacementChange(
    next: 'BESIDE_NAME' | 'INSIDE_EMPLOYEE'
  ) {
    if (next === placement) return;
    setSavingPlacement(true);
    try {
      await apiFetch(`/api/orgs/${org.id}/policy`, {
        method: 'PATCH',
        body: JSON.stringify({ punchButtonPlacement: next }),
      });
      await qc.invalidateQueries({ queryKey: ['auth', 'me'] });
      showToast(
        next === 'BESIDE_NAME'
          ? 'Punch buttons now sit beside each name'
          : 'Punch buttons now appear only inside the employee'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to update setting',
        'error'
      );
    } finally {
      setSavingPlacement(false);
    }
  }

  async function handleCurrencyChange(next: SupportedCurrency) {
    if (next === org.currency) return;
    setSavingCurrency(true);
    try {
      await apiFetch(`/api/orgs/${org.id}/policy`, {
        method: 'PATCH',
        body: JSON.stringify({ currency: next }),
      });
      await qc.invalidateQueries({ queryKey: ['auth', 'me'] });
      await qc.invalidateQueries({ queryKey: ['org', org.id] });
      showToast(`Currency changed to ${next} (${CURRENCY_SYMBOLS[next]})`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to update currency',
        'error'
      );
    } finally {
      setSavingCurrency(false);
    }
  }

  const adminOrgs = memberships.filter((m) => m.role !== 'PUNCH_OPERATOR');

  return (
    <div className="space-y-5">
      {/* Workspaces List */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Your Companies ({adminOrgs.length})
            </h2>
            <p className="text-xs text-slate-500">
              Each company keeps its own team, currency, working hours, and logins.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateOrgModal}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" /> Add Company
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {adminOrgs.map((m) => {
            const o = m.organization;
            const active = o.id === org.id;
            return (
              <button
                key={o.id}
                type="button"
                onClick={() => switchOrg(o.id)}
                className={`p-3.5 rounded-xl border text-left transition ${
                  active
                    ? 'border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-500'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 truncate">
                      {o.name}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {o.location} · {o.timezone} · {o.currency} ({o.symbol})
                    </div>
                  </div>
                  <RoleBadge role={m.role} />
                </div>
                <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
                  <span>
                    Target: {o.dailyTargetHours}h/day · {o.monthlyTargetHours}
                    h/mo
                  </span>
                  {active && (
                    <span className="font-bold text-indigo-600">Active</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Policies & Preferences */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Work Policy */}
        <form
          onSubmit={handleSavePolicy}
          className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 h-fit"
        >
          <h3 className="text-sm font-bold text-slate-900">
            Working Hours — {org.name}
          </h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label htmlFor="policy-daily" className="block text-slate-600 font-semibold mb-1">
                Hours in a normal day
              </label>
              <NumberInput
                id="policy-daily"
                name="dailyTargetHours"
                step="0.5"
                min={1}
                max={24}
                value={dailyTarget}
                onValueChange={setDailyTarget}
                className="w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              />
            </div>
            <div>
              <label htmlFor="policy-monthly" className="block text-slate-600 font-semibold mb-1">
                Monthly goal (hours)
              </label>
              <NumberInput
                id="policy-monthly"
                name="monthlyTargetHours"
                min={1}
                max={744}
                inputMode="numeric"
                value={monthlyTarget}
                onValueChange={setMonthlyTarget}
                className="w-full min-h-[40px] px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={savingPolicy}
            className="w-full min-h-[40px] py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold transition disabled:opacity-60"
          >
            {savingPolicy ? 'Saving…' : 'Save working hours'}
          </button>
        </form>

        {can(membership.role, 'managePolicy') && (
          <fieldset
            disabled={savingPlacement}
            className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 h-fit"
          >
            <legend className="sr-only">Punch buttons</legend>
            <h3 className="text-sm font-bold text-slate-900">Punch buttons</h3>
            <p className="text-[11px] text-slate-500">
              Where the Punch in / Punch out buttons appear on the Punch Desk.
            </p>
            {(
              [
                { value: 'BESIDE_NAME', label: 'Beside each name' },
                { value: 'INSIDE_EMPLOYEE', label: 'Only inside the employee' },
              ] as const
            ).map((opt) => (
              <label
                key={opt.value}
                className="flex items-center gap-2 text-xs font-medium text-slate-700"
              >
                <input
                  type="radio"
                  name="punchButtonPlacement"
                  value={opt.value}
                  checked={placement === opt.value}
                  onChange={() => handlePlacementChange(opt.value)}
                />
                {opt.label}
              </label>
            ))}
          </fieldset>
        )}

        {can(membership.role, 'managePolicy') && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 h-fit">
            <h3 className="text-sm font-bold text-slate-900">
              <label htmlFor="org-currency">Currency</label>
            </h3>
            <p className="text-[11px] text-slate-500">
              Used for salaries and revenue in {org.name}. Amounts are not converted.
            </p>
            <select
              id="org-currency"
              value={org.currency}
              disabled={savingCurrency}
              onChange={(e) => handleCurrencyChange(e.target.value as SupportedCurrency)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              {(
                [
                  ['INR', 'Indian Rupee'],
                  ['USD', 'US Dollar'],
                  ['EUR', 'Euro'],
                  ['GBP', 'British Pound'],
                ] as const
              ).map(([code, name]) => (
                <option key={code} value={code}>
                  {CURRENCY_SYMBOLS[code]} {name} ({code})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div>
          <div className="font-bold text-slate-900">Looking for Team members &amp; logins?</div>
          <div className="text-slate-500">
            Account logins and roles now live inside the Team &amp; Docs tab.
          </div>
        </div>
        <Link
          href={`/org/${org.id}/people`}
          className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold shrink-0 text-center"
        >
          Open Team &amp; Docs &rarr;
        </Link>
      </div>
    </div>
  );
}
