'use client';

import React, { useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { useToast } from '@/components/Providers';
import type { RevenueEntryDTO } from '@/lib/services/revenue.service';

/** Current wall-clock time 'HH:MM' in the given IANA timezone. */
function nowInTimezone(timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date());
}

export function RevenueEntryForm({
  orgId,
  employeeId,
  defaultDateKey,
  todayKey,
  timezone,
  entry,
  onSaved,
  onCancel,
}: {
  orgId: string;
  employeeId: string;
  defaultDateKey: string;
  todayKey: string;
  /** Org timezone, used to default the time to "now" for today's entries. */
  timezone?: string;
  entry?: RevenueEntryDTO;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const { showToast } = useToast();
  const [dateKey, setDateKey] = useState(entry?.dateKey ?? defaultDateKey);
  const [time, setTime] = useState(
    entry ? entry.time ?? '' : defaultDateKey === todayKey && timezone ? nowInTimezone(timezone) : ''
  );
  const [amount, setAmount] = useState(entry ? String(entry.amount) : '');
  const [remark, setRemark] = useState(entry?.remark ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = Number(amount);
    if (!amount.trim() || !Number.isFinite(value) || value <= 0) {
      setError('Enter an amount greater than 0.');
      return;
    }
    if (!/^\d+(\.\d{1,2})?$/.test(amount.trim())) {
      setError('Amount can have at most 2 decimal places.');
      return;
    }
    if (!dateKey || dateKey > todayKey) {
      setError('Pick today or an earlier date.');
      return;
    }
    if (remark.length > 500) {
      setError('Remark can be at most 500 characters.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      if (entry) {
        await apiFetch(`/api/orgs/${orgId}/revenue/${entry.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ dateKey, time: time || null, amount: value, remark }),
        });
      } else {
        await apiFetch(`/api/orgs/${orgId}/revenue`, {
          method: 'POST',
          body: JSON.stringify({ employeeId, dateKey, time: time || null, amount: value, remark }),
        });
      }
      showToast(entry ? 'Revenue updated' : 'Revenue added');
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save revenue.');
    } finally {
      setSaving(false);
    }
  }

  const input =
    'w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500';

  return (
    <form
      onSubmit={submit}
      className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/40 space-y-2 text-xs"
    >
      <div className="grid grid-cols-3 gap-2">
        <label className="space-y-1">
          <span className="font-semibold text-slate-600">Date</span>
          <input
            type="date"
            value={dateKey}
            max={todayKey}
            onChange={(e) => setDateKey(e.target.value)}
            className={input}
          />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-slate-600">Time</span>
          <input
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className={input}
          />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-slate-600">Amount</span>
          <input
            type="text"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={input}
          />
        </label>
      </div>
      <label className="block space-y-1">
        <span className="font-semibold text-slate-600">Remark</span>
        <input
          type="text"
          value={remark}
          maxLength={500}
          onChange={(e) => setRemark(e.target.value)}
          className={input}
        />
      </label>
      {error && (
        <p role="alert" className="text-rose-600 font-medium">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1.5 rounded-lg text-slate-600 hover:bg-slate-100 font-semibold"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold disabled:opacity-60"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}
