'use client';

import React from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { formatMoneyExact, formatRevenueWhen } from '@/lib/domain/salary';
import type { RevenueEntryDTO } from '@/lib/services/revenue.service';

export function RevenueList({
  entries,
  symbol,
  currency,
  canWrite,
  onEdit,
  onDelete,
}: {
  entries: RevenueEntryDTO[];
  symbol: string;
  currency: string;
  canWrite: boolean;
  onEdit: (e: RevenueEntryDTO) => void;
  onDelete: (e: RevenueEntryDTO) => void;
}) {
  if (entries.length === 0) {
    return (
      <div className="text-xs text-slate-400 p-3 rounded-xl bg-slate-50 text-center">
        No revenue recorded.
      </div>
    );
  }
  return (
    <ul className="space-y-1.5">
      {entries.map((e) => (
        <li
          key={e.id}
          className="p-2.5 rounded-xl bg-slate-50 flex items-center justify-between gap-2 text-xs"
        >
          <div className="min-w-0">
            <div className="font-semibold text-slate-800">
              {formatRevenueWhen(e.dateKey, e.time)} · {formatMoneyExact(e.amount, symbol, currency)}
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              {e.remark || 'No remark'} · {e.createdBy.name}
              {e.source === 'IMPORT' ? ' · Imported' : ''}
            </div>
          </div>
          {canWrite && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                aria-label={`Edit revenue ${e.dateKey}`}
                onClick={() => onEdit(e)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label={`Delete revenue ${e.dateKey}`}
                onClick={() => onDelete(e)}
                className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
