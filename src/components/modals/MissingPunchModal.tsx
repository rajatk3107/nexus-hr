'use client';

import React, { useState } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { useToast } from '@/components/Providers';
import { Modal } from '@/components/ui/BadgesAndModal';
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
  const [breakReason, setBreakReason] = useState<BreakReasonOption>('End of Shift');
  const [correctionNote, setCorrectionNote] = useState(
    'Verified shift end time with employee'
  );
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!correctionNote.trim()) {
      showToast('Correction note is required', 'error');
      return;
    }

    let outDate = new Date(`${target.dateKey}T${outTime}:00`);
    if (isNaN(outDate.getTime()) && target.inAt) {
      const inD = new Date(target.inAt);
      outDate = new Date(inD.getTime() + 8 * 3600 * 1000);
    }
    if (target.inAt && outDate.getTime() <= new Date(target.inAt).getTime()) {
      const inD = new Date(target.inAt);
      outDate = new Date(inD.getTime() + 8 * 3600 * 1000);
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
      showToast(
        err instanceof Error ? err.message : 'Failed to resolve missing punch',
        'error'
      );
    } finally {
      setSaving(false);
    }
  }

  const inLabel = target.inAt
    ? new Date(target.inAt).toLocaleTimeString('en-US', {
        timeZone: timezone,
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      })
    : 'Unknown';

  return (
    <Modal open={true} onClose={onClose} maxWidth="max-w-md">
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Resolve Missing Punch-Out
          </h3>
          <p className="text-xs text-slate-500">
            {target.employeeName} · {target.dateKey} (Clocked in at {inLabel})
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

      <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            Actual Punch-Out Time ({target.dateKey})
          </label>
          <input
            type="time"
            required
            value={outTime}
            onChange={(e) => setOutTime(e.target.value)}
            className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-semibold"
          />
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            Break / Shift End Reason
          </label>
          <select
            value={breakReason}
            onChange={(e) => setBreakReason(e.target.value as BreakReasonOption)}
            className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-medium"
          >
            <option value="End of Shift">End of Shift</option>
            <option value="Lunch Break">Lunch Break</option>
            <option value="Quick Break">Quick Break</option>
            <option value="Stepping Out">Stepping Out</option>
          </select>
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            Admin Correction Note *
          </label>
          <textarea
            rows={2}
            required
            value={correctionNote}
            onChange={(e) => setCorrectionNote(e.target.value)}
            placeholder="Reason for manual correction..."
            className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
          />
        </div>

        <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl font-semibold text-slate-600 hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold"
          >
            {saving ? 'Saving...' : 'Save Correction'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
