'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { useToast } from '@/components/Providers';
import { Modal } from '@/components/ui/BadgesAndModal';
import type { ManagerOption, TeamEmployee } from './types';

/** Every manager with their team; pick several employees at once; add a manager. */
export function ManagersPanel({
  open,
  onClose,
  orgId,
  orgName,
  managers,
  employees,
  canAddManager,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  orgId: string;
  orgName: string;
  managers: ManagerOption[];
  employees: TeamEmployee[];
  canAddManager: boolean;
  onChanged: () => void;
}) {
  const unassigned = employees.filter((e) => e.isActive && !e.manager);

  return (
    <Modal open={open} onClose={onClose} maxWidth="max-w-xl" labelledBy="managers-panel-title">
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h2 id="managers-panel-title" className="text-sm font-bold text-slate-900">
            Managers &amp; their teams
          </h2>
          <p className="text-[11px] text-slate-500">
            {managers.length} manager{managers.length === 1 ? '' : 's'} in {orgName} ·{' '}
            {unassigned.length} employee{unassigned.length === 1 ? '' : 's'} without a manager
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X aria-hidden="true" className="w-4 h-4" />
        </button>
      </div>

      <div className="p-5 space-y-3 max-h-[70vh] overflow-y-auto">
        {canAddManager && (
          <p className="text-[11px] text-slate-500">
            Need a new manager? Use{' '}
            <Link
              href={`/org/${orgId}/orgs`}
              onClick={onClose}
              className="font-semibold text-indigo-600 hover:underline"
            >
              Add team member
            </Link>{' '}
            on Orgs &amp; Admins and choose Manager.
          </p>
        )}

        {managers.length === 0 && (
          <p className="text-xs text-slate-500 text-center py-4">
            No managers yet.
            {canAddManager ? ' Add one with Add team member.' : ' Ask a Super Admin to add a manager.'}
          </p>
        )}

        {managers.map((m) => (
          <ManagerTeamCard
            key={m.userId}
            orgId={orgId}
            manager={m}
            employees={employees}
            onChanged={onChanged}
          />
        ))}
      </div>
    </Modal>
  );
}

function ManagerTeamCard({
  orgId,
  manager,
  employees,
  onChanged,
}: {
  orgId: string;
  manager: ManagerOption;
  employees: TeamEmployee[];
  onChanged: () => void;
}) {
  const { showToast } = useToast();
  const team = employees.filter((e) => e.manager?.userId === manager.userId);
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  function startEditing() {
    setPicked(new Set(team.map((e) => e.id)));
    setEditing(true);
  }

  function toggle(id: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function save() {
    setSaving(true);
    try {
      await apiFetch(`/api/orgs/${orgId}/managers/${manager.userId}/team`, {
        method: 'PUT',
        body: JSON.stringify({ employeeIds: [...picked] }),
      });
      showToast(`${manager.name}'s team saved (${picked.size})`);
      setEditing(false);
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save team', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="group"
      aria-label={manager.name}
      className="p-3.5 rounded-xl border border-slate-200 space-y-2.5 text-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="font-bold text-slate-900 truncate">{manager.name}</div>
          <div className="text-[11px] text-slate-500 truncate">
            {manager.email} · {team.length} employee{team.length === 1 ? '' : 's'}
          </div>
        </div>
        {!editing && (
          <button
            type="button"
            onClick={startEditing}
            className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold shrink-0"
          >
            Choose employees
          </button>
        )}
      </div>

      {!editing ? (
        team.length === 0 ? (
          <div className="text-[11px] text-slate-400">No employees yet.</div>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {team.map((e) => (
              <li key={e.id} className="px-2 py-1 rounded-full bg-slate-100 text-slate-700">
                {e.name}
              </li>
            ))}
          </ul>
        )
      ) : (
        <div className="space-y-2">
          <ul className="max-h-60 overflow-y-auto divide-y divide-slate-100 border border-slate-100 rounded-lg">
            {employees
              .filter((e) => e.isActive)
              .map((e) => {
                const other =
                  e.manager && e.manager.userId !== manager.userId ? e.manager.name : null;
                const checked = picked.has(e.id);
                return (
                  <li key={e.id}>
                    <label className="flex items-center gap-2 px-2.5 py-2 hover:bg-slate-50 cursor-pointer">
                      <input type="checkbox" checked={checked} onChange={() => toggle(e.id)} />
                      <span className="font-medium text-slate-800">{e.name}</span>
                      <span className="text-slate-400">{e.code}</span>
                      {other && (
                        <span className={`ml-auto text-[11px] ${checked ? 'text-amber-700' : 'text-slate-400'}`}>
                          {checked ? `moves from ${other}` : `with ${other}`}
                        </span>
                      )}
                    </label>
                  </li>
                );
              })}
          </ul>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-3 py-1.5 rounded-lg text-slate-600 hover:bg-slate-100 font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold disabled:opacity-60"
            >
              {saving ? 'Saving…' : `Save team (${picked.size})`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
