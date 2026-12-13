'use client';

import React, { useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { useToast } from '@/components/Providers';
import type { ManagerOption, TeamEmployee } from './types';

/** One-click manager assignment for a single employee row. */
export function ManagerSelect({
  orgId,
  employee,
  managers,
  onChanged,
}: {
  orgId: string;
  employee: TeamEmployee;
  managers: ManagerOption[];
  onChanged: () => void;
}) {
  const { showToast } = useToast();
  const [saving, setSaving] = useState(false);
  const current = employee.manager?.userId ?? '';
  const currentMissing =
    Boolean(employee.manager) && !managers.some((m) => m.userId === current);

  async function change(next: string) {
    if (next === current) return;
    setSaving(true);
    try {
      await apiFetch(`/api/orgs/${orgId}/employees/${employee.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ managerUserId: next || null }),
      });
      const name = managers.find((m) => m.userId === next)?.name;
      showToast(name ? `${employee.name} now reports to ${name}` : `${employee.name} has no manager`);
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not change manager', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <select
      aria-label={`Manager for ${employee.name}`}
      value={current}
      disabled={saving}
      onChange={(e) => change(e.target.value)}
      className="max-w-[160px] text-xs bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60"
    >
      <option value="">No manager</option>
      {currentMissing && employee.manager && (
        <option value={current}>
          {employee.manager.name}
          {employee.manager.active ? '' : ' (inactive)'}
        </option>
      )}
      {managers.map((m) => (
        <option key={m.userId} value={m.userId}>
          {m.name}
        </option>
      ))}
    </select>
  );
}
