'use client';

import React, { useState } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { useToast } from '@/components/Providers';
import { Modal } from '@/components/ui/BadgesAndModal';
import { NumberInput } from '@/components/ui/NumberInput';

const CURRENCIES = [
  { value: 'INR|₹|Asia/Kolkata', label: 'INR (₹)' },
  { value: 'USD|$|America/Chicago', label: 'USD ($)' },
  { value: 'EUR|€|Europe/Berlin', label: 'EUR (€)' },
  { value: 'GBP|£|Europe/London', label: 'GBP (£)' },
];

export function CreateOrgModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (orgId: string, orgName: string) => void;
}) {
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [currencyChoice, setCurrencyChoice] = useState(CURRENCIES[0].value);
  const [dailyTargetHours, setDailyTargetHours] = useState(8);
  const [monthlyTargetHours, setMonthlyTargetHours] = useState(176);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Organization name is required', 'error');
      return;
    }

    const [currency, symbol, timezone] = currencyChoice.split('|');
    setLoading(true);
    try {
      const res = await apiFetch<{
        organization: { id: string; name: string };
      }>('/api/orgs', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          location: location.trim() || 'Remote',
          currency,
          symbol,
          timezone,
          dailyTargetHours,
          monthlyTargetHours,
          workingDaysPerMonth: 22,
        }),
      });
      showToast(`Created organization: ${res.organization.name}`);
      setName('');
      setLocation('');
      onCreated(res.organization.id, res.organization.name);
      onClose();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to create organization',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }

  const fieldClass =
    'w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500';

  return (
    <Modal open={open} onClose={onClose} maxWidth="max-w-lg" labelledBy="create-org-title">
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h2 id="create-org-title" className="text-sm font-bold text-slate-900">
            Create New Organization
          </h2>
          <p className="text-xs text-slate-500">
            Set up a separate company workspace with its own currency &amp; policies.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <X aria-hidden="true" className="w-4 h-4" />
        </button>
      </div>
      <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs">
        <div>
          <label htmlFor="org-name" className="block font-semibold text-slate-700 mb-1">
            Organization Name *
          </label>
          <input
            id="org-name"
            name="name"
            required
            autoComplete="organization"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Meridian Labs Pvt Ltd…"
            className={fieldClass}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="org-location" className="block font-semibold text-slate-700 mb-1">
              Location
            </label>
            <input
              id="org-location"
              name="location"
              autoComplete="off"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Jaipur, IN…"
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="org-currency" className="block font-semibold text-slate-700 mb-1">
              Currency &amp; Region
            </label>
            <select
              id="org-currency"
              name="currency"
              value={currencyChoice}
              onChange={(e) => setCurrencyChoice(e.target.value)}
              className={`${fieldClass} text-slate-700`}
            >
              {CURRENCIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="org-daily" className="block font-semibold text-slate-700 mb-1">
              Daily Target Hours
            </label>
            <NumberInput
              id="org-daily"
              name="dailyTargetHours"
              step="0.5"
              min={1}
              max={24}
              value={dailyTargetHours}
              onValueChange={setDailyTargetHours}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="org-monthly" className="block font-semibold text-slate-700 mb-1">
              Monthly Target Hours
            </label>
            <NumberInput
              id="org-monthly"
              name="monthlyTargetHours"
              min={1}
              max={744}
              inputMode="numeric"
              value={monthlyTargetHours}
              onValueChange={setMonthlyTargetHours}
              className={fieldClass}
            />
          </div>
        </div>
        <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
          >
            {loading ? 'Creating…' : 'Create Workspace'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
