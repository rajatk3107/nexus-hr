'use client';

import React, { useState } from 'react';
import { UserPlus, X } from 'lucide-react';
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
  const [adding, setAdding] = useState(false);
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
        {canAddManager &&
          (adding ? (
            <AddManagerForm
              orgId={orgId}
              onDone={() => {
                setAdding(false);
                onChanged();
              }}
              onCancel={() => setAdding(false)}
            />
          ) : (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="w-full py-2 rounded-xl border border-dashed border-indigo-300 text-indigo-700 hover:bg-indigo-50 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <UserPlus aria-hidden="true" className="w-3.5 h-3.5" /> Add manager
            </button>
          ))}

        {managers.length === 0 && (
          <p className="text-xs text-slate-500 text-center py-4">
            No managers yet.
            {canAddManager ? ' Add one above.' : ' Ask the Owner to add a manager.'}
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

function AddManagerForm({
  orgId,
  onDone,
  onCancel,
}: {
  orgId: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiFetch(`/api/orgs/${orgId}/members`, {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          ...(password ? { password } : {}),
          role: 'MANAGER',
        }),
      });
      showToast(`${name.trim()} added as a manager`);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add manager');
    } finally {
      setSaving(false);
    }
  }

  const field =
    'w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500';

  return (
    <form onSubmit={submit} className="p-3.5 rounded-xl border border-indigo-200 bg-indigo-50/40 space-y-2 text-xs">
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1">
          <span className="font-semibold text-slate-600">Name</span>
          <input required value={name} onChange={(e) => setName(e.target.value)} className={field} />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-slate-600">Email</span>
          <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
        </label>
      </div>
      <label className="block space-y-1">
        <span className="font-semibold text-slate-600">Password (only for a new login)</span>
        <input
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={field}
        />
      </label>
      {error && (
        <p role="alert" className="text-rose-600 font-medium">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="px-3 py-1.5 rounded-lg text-slate-600 hover:bg-slate-100 font-semibold">
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold disabled:opacity-60"
        >
          {saving ? 'Adding…' : 'Create manager'}
        </button>
      </div>
    </form>
  );
}
