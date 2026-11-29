'use client';

import React, { useState } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { useToast } from '@/components/Providers';
import { Modal } from '@/components/ui/BadgesAndModal';
import { addDaysToDateKey, zonedDateTimeToUtc } from '@/lib/domain/attendance';
import type { BreakReasonOption } from './PunchOutReasonModal';

export interface MissingPunchTarget {
  dayId: string;
  employeeName: string;
  dateKey: string;
  sessionId: string;
  inAt: string | null;
}

export function MissingPunchModal(props: {
  open: boolean;
  orgId: string;
  timezone: string;
  target: MissingPunchTarget | null;
  onClose: () => void;
  onResolved: () => void;
}) {
  if (!props.open || !props.target) return null;
  return (
    <MissingPunchModalInner
      key={props.target.dayId}
      orgId={props.orgId}
      timezone={props.timezone}
      target={props.target}
      onClose={props.onClose}
      onResolved={props.onResolved}
    />
  );
}

function MissingPunchModalInner({
  orgId,
  timezone,
  target,
  onClose,
  onResolved,
}: {
  orgId: string;
  timezone: string;
  target: MissingPunchTarget;
  onClose: () => void;
  onResolved: () => void;
}) {
  const { showToast } = useToast();
  const [outTime, setOutTime] = useState('18:00');
  const [endsNextDay, setEndsNextDay] = useState(false);
  const [breakReason, setBreakReason] = useState<BreakReasonOption>('End of Shift');
  const [correctionNote, setCorrectionNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const inLabel = target.inAt
    ? new Date(target.inAt).toLocaleTimeString(undefined, {
        timeZone: timezone,
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Unknown';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!correctionNote.trim()) {
      setFormError('Add a note explaining how the punch-out time was verified.');
      return;
    }

    let outDate: Date;
    try {
      // The time is the org's local wall-clock time, whatever the admin's
      // own browser timezone is.
      const outDateKey = endsNextDay ? addDaysToDateKey(target.dateKey, 1) : target.dateKey;
      outDate = zonedDateTimeToUtc(outDateKey, outTime, timezone);
    } catch {
      setFormError('Enter a valid punch-out time.');
      return;
    }

    if (target.inAt && outDate.getTime() <= new Date(target.inAt).getTime()) {
      setFormError(
        `Punch-out must be after the clock-in at ${inLabel}. For a night shift, tick "Ends next day".`
      );
      return;
    }
    if (outDate.getTime() > Date.now()) {
      setFormError('Punch-out time cannot be in the future.');
      return;
    }

    setSaving(true);
    try {
      await apiFetch(`/api/orgs/${orgId}/attendance/${target.dayId}/correct`, {
        method: 'PATCH',
        body: JSON.stringify({
          sessionId: target.sessionId,
          outAt: outDate.toISOString(),
          breakReason,
          correctionNote: correctionNote.trim(),
        }),
      });
      showToast(`Resolved missing punch-out for ${target.employeeName}`);
      onResolved();
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Failed to resolve missing punch'
      );
    } finally {
      setSaving(false);
    }
  }

  const fieldClass =
    'w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500';

  return (
    <Modal open onClose={onClose} maxWidth="max-w-md" labelledBy="missing-punch-title">
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h2 id="missing-punch-title" className="text-sm font-bold text-slate-900">
            Resolve Missing Punch-Out
          </h2>
          <p className="text-xs text-slate-500">
            {target.employeeName} · {target.dateKey} (clocked in at {inLabel}, {timezone})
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

      <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs" noValidate>
        {formError && (
          <div
            role="alert"
            className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium"
          >
            {formError}
          </div>
        )}

        <div>
          <label htmlFor="missing-out-time" className="block font-semibold text-slate-700 mb-1">
            Actual Punch-Out Time ({timezone})
          </label>
          <input
            id="missing-out-time"
            name="outTime"
            type="time"
            required
            value={outTime}
            onChange={(e) => setOutTime(e.target.value)}
            className={`${fieldClass} font-semibold`}
          />
          <label className="mt-2 inline-flex items-center gap-2 text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={endsNextDay}
              onChange={(e) => setEndsNextDay(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500"
            />
            Ends next day (night shift)
          </label>
        </div>

        <div>
          <label htmlFor="missing-reason" className="block font-semibold text-slate-700 mb-1">
            Break / Shift End Reason
          </label>
          <select
            id="missing-reason"
            name="breakReason"
            value={breakReason}
            onChange={(e) => setBreakReason(e.target.value as BreakReasonOption)}
            className={`${fieldClass} font-medium text-slate-700`}
          >
            <option value="End of Shift">End of Shift</option>
            <option value="Lunch Break">Lunch Break</option>
            <option value="Quick Break">Quick Break</option>
            <option value="Stepping Out">Stepping Out</option>
          </select>
        </div>

        <div>
          <label htmlFor="missing-note" className="block font-semibold text-slate-700 mb-1">
            Admin Correction Note *
          </label>
          <textarea
            id="missing-note"
            name="correctionNote"
            rows={2}
            required
            maxLength={500}
            value={correctionNote}
            onChange={(e) => setCorrectionNote(e.target.value)}
            placeholder="e.g. Confirmed 18:00 finish with team lead…"
            className={fieldClass}
          />
        </div>

        <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl font-semibold text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
          >
            {saving ? 'Saving…' : 'Save Correction'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
