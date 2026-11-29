'use client';

import React from 'react';
import { Utensils, Coffee, DoorOpen, Moon, X } from 'lucide-react';
import { Modal } from '@/components/ui/BadgesAndModal';

export type BreakReasonOption =
  | 'Lunch Break'
  | 'Quick Break'
  | 'Stepping Out'
  | 'End of Shift';

const REASONS: Array<{
  label: BreakReasonOption;
  desc: string;
  isEnd: boolean;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    label: 'Lunch Break',
    desc: 'Temporary break — counts as unavailable time',
    isEnd: false,
    icon: Utensils,
  },
  {
    label: 'Quick Break',
    desc: 'Coffee / short recharge break',
    isEnd: false,
    icon: Coffee,
  },
  {
    label: 'Stepping Out',
    desc: 'Personal errand or appointment',
    isEnd: false,
    icon: DoorOpen,
  },
  {
    label: 'End of Shift',
    desc: 'Done for the day — clocks out completely',
    isEnd: true,
    icon: Moon,
  },
];

export function PunchOutReasonModal({
  open,
  employeeName,
  loading,
  onClose,
  onSelect,
}: {
  open: boolean;
  employeeName?: string;
  loading?: boolean;
  onClose: () => void;
  onSelect: (reason: BreakReasonOption) => void;
}) {
  return (
    <Modal open={open} onClose={onClose} maxWidth="max-w-md" labelledBy="punch-out-reason-title">
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h2 id="punch-out-reason-title" className="text-sm font-bold text-slate-900">
            Select Punch-Out Reason{employeeName ? ` — ${employeeName}` : ''}
          </h2>
          <p className="text-xs text-slate-500">
            You can punch back in anytime today.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
          aria-label="Close"
        >
          <X aria-hidden="true" className="w-4 h-4" />
        </button>
      </div>
      <div className="p-4 space-y-2.5">
        {REASONS.map((r) => {
          const Icon = r.icon;
          return (
            <button
              key={r.label}
              type="button"
              disabled={loading}
              onClick={() => onSelect(r.label)}
              className="w-full p-3.5 rounded-xl border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 text-left flex items-center gap-3 transition disabled:opacity-60"
            >
              <div
                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                  r.isEnd
                    ? 'bg-slate-100 text-slate-700'
                    : 'bg-amber-50 text-amber-700'
                }`}
              >
                <Icon aria-hidden="true" className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-slate-900">{r.label}</div>
                <div className="text-[11px] text-slate-500">{r.desc}</div>
              </div>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}
