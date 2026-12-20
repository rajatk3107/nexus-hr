'use client';

import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { useToast } from '@/components/Providers';
import type { BreakReasonOption } from '@/components/modals/PunchOutReasonModal';

/**
 * Add one punch (in time + out time) to a past day. Times are the org's
 * wall-clock times; the server converts them and rejects overlaps.
 */
export function AddPastPunchForm({
  orgId,
  endpoint,
  dateKey,
  timezone,
  onDone,
}: {
  orgId: string;
  endpoint: string;
  dateKey: string;
  timezone: string;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const { showToast } = useToast();
  const [inTime, setInTime] = useState('09:00');
  const [outTime, setOutTime] = useState('18:00');
  const [endsNextDay, setEndsNextDay] = useState(false);
  const [breakReason, setBreakReason] = useState<BreakReasonOption>('End of Shift');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () =>
      apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          date: dateKey,
          inTime,
          outTime,
          endsNextDay,
          breakReason,
          note: note.trim(),
        }),
      }),
    onSuccess: () => {
      showToast(`Punch ${inTime} → ${outTime} added`);
      // The day view, the drawer's month figures and lists all change.
      qc.invalidateQueries({ queryKey: ['org', orgId] });
      onDone();
    },
    onError: (e) => setFormError(e instanceof Error ? e.message : 'Could not add this punch'),
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!inTime || !outTime) {
      setFormError('Enter both a punch-in and a punch-out time.');
      return;
    }
    if (!endsNextDay && outTime <= inTime) {
      setFormError('Punch-out must be after punch-in. For a night shift, tick "Ends next day".');
      return;
    }
    if (!note.trim()) {
      setFormError('Add a note saying where these times came from.');
      return;
    }
    save.mutate();
  }

  const field =
    'w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500';

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-label="Add punch"
      className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/40 space-y-2.5 text-xs"
    >
      {formError && (
        <div role="alert" className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-medium">
          {formError}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="block font-semibold text-slate-700 mb-1">Punch in</span>
          <input
            type="time"
            required
            value={inTime}
            onChange={(e) => setInTime(e.target.value)}
            className={`${field} font-semibold`}
          />
        </label>
        <label className="block">
          <span className="block font-semibold text-slate-700 mb-1">Punch out</span>
          <input
            type="time"
            required
            value={outTime}
            onChange={(e) => setOutTime(e.target.value)}
            className={`${field} font-semibold`}
          />
        </label>
      </div>
      <label className="inline-flex items-center gap-2 text-slate-600 cursor-pointer">
        <input
          type="checkbox"
          checked={endsNextDay}
          onChange={(e) => setEndsNextDay(e.target.checked)}
          className="rounded border-slate-300 text-indigo-600"
        />
        Ends next day (night shift)
      </label>
      <label className="block">
        <span className="block font-semibold text-slate-700 mb-1">After punching out</span>
        <select
          value={breakReason}
          onChange={(e) => setBreakReason(e.target.value as BreakReasonOption)}
          className={field}
        >
          <option value="End of Shift">Went home (end of shift)</option>
          <option value="Lunch Break">Lunch break</option>
          <option value="Quick Break">Quick break</option>
          <option value="Stepping Out">Stepped out</option>
        </select>
      </label>
      <label className="block">
        <span className="block font-semibold text-slate-700 mb-1">Note *</span>
        <input
          type="text"
          required
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. From the paper register"
          className={field}
        />
      </label>
      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="text-[11px] text-slate-500">Times in {timezone}</span>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onDone}
            className="px-3 py-1.5 rounded-lg font-semibold text-slate-600 hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={save.isPending}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold"
          >
            {save.isPending ? 'Saving…' : 'Save punch'}
          </button>
        </div>
      </div>
    </form>
  );
}
