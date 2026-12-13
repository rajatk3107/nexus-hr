'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { formatMoneyExact, formatRevenueWhen } from '@/lib/domain/salary';
import { useToast } from '@/components/Providers';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { RevenueEntryForm } from './RevenueEntryForm';
import { RevenueList } from './RevenueList';
import type { RevenueEntryDTO } from '@/lib/services/revenue.service';

/** One employee's revenue for a month, with add/edit/delete for writers. */
export function EmployeeRevenueSection({
  orgId,
  employeeId,
  month,
  todayKey,
  timezone,
  symbol,
  currency,
  canWrite,
}: {
  orgId: string;
  employeeId: string;
  month: string;
  todayKey: string;
  timezone?: string;
  symbol: string;
  currency: string;
  canWrite: boolean;
}) {
  const qc = useQueryClient();
  const { showToast } = useToast();
  const [formEntry, setFormEntry] = useState<RevenueEntryDTO | 'new' | null>(null);
  const [deleting, setDeleting] = useState<RevenueEntryDTO | null>(null);
  const [busy, setBusy] = useState(false);

  const { data, isError } = useQuery({
    queryKey: ['revenue', orgId, 'employee', employeeId, month],
    queryFn: () =>
      apiFetch<{ entries: RevenueEntryDTO[]; total: number }>(
        `/api/orgs/${orgId}/revenue?employeeId=${employeeId}&month=${month}`
      ),
  });

  function refresh() {
    qc.invalidateQueries({ queryKey: ['revenue', orgId] });
    qc.invalidateQueries({ queryKey: ['day-history', orgId] });
    qc.invalidateQueries({ queryKey: ['org', orgId, 'employee-day'] });
    setFormEntry(null);
  }

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    try {
      await apiFetch(`/api/orgs/${orgId}/revenue/${deleting.id}`, { method: 'DELETE' });
      showToast('Revenue deleted');
      setDeleting(null);
      refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete', 'error');
    } finally {
      setBusy(false);
    }
  }

  const defaultDate = todayKey.startsWith(month) ? todayKey : `${month}-01`;

  return (
    <div>
      <div className="flex items-center justify-between mb-2.5">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Revenue ({month}) · {formatMoneyExact(data?.total ?? 0, symbol, currency)}
        </h4>
        {canWrite && formEntry === null && (
          <button
            type="button"
            onClick={() => setFormEntry('new')}
            className="text-[11px] font-semibold text-indigo-600 hover:underline"
          >
            + Add revenue
          </button>
        )}
      </div>
      <div className="space-y-2">
        {formEntry !== null && (
          <RevenueEntryForm
            orgId={orgId}
            employeeId={employeeId}
            defaultDateKey={defaultDate}
            todayKey={todayKey}
            timezone={timezone}
            entry={formEntry === 'new' ? undefined : formEntry}
            onSaved={refresh}
            onCancel={() => setFormEntry(null)}
          />
        )}
        {isError ? (
          <div className="text-xs text-rose-600">Could not load revenue.</div>
        ) : (
          <RevenueList
            entries={data?.entries ?? []}
            symbol={symbol}
            currency={currency}
            canWrite={canWrite}
            onEdit={setFormEntry}
            onDelete={setDeleting}
          />
        )}
      </div>
      <ConfirmDialog
        open={deleting !== null}
        title="Delete this revenue entry?"
        description={
          deleting
            ? `${formatRevenueWhen(deleting.dateKey, deleting.time)} · ${formatMoneyExact(deleting.amount, symbol, currency)}`
            : undefined
        }
        confirmLabel="Delete"
        busy={busy}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
