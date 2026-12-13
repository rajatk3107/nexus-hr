'use client';

import React from 'react';
import { LogIn, LogOut, X } from 'lucide-react';
import { formatTimeInTimezone } from '@/lib/domain/attendance';
import { Modal, StatusBadge } from '@/components/ui/BadgesAndModal';

export interface DeskRosterItem {
  id: string;
  code: string;
  name: string;
  department: string;
  avatarInitials: string;
  avatarColor: string;
  status: 'working' | 'break' | 'out';
  todayPunchCount: number;
  activeSessionStart: string | null;
  lastBreakReason: string | null;
  todaySessions: Array<{
    inAt: string;
    outAt: string | null;
    breakReason: string | null;
  }>;
}

/**
 * Small panel for the Punch Desk when punch buttons live inside the employee.
 * Used by every desk user (including Punch Operators), so it shows only what
 * the roster already exposes: no salary, revenue or KYC.
 */
export function DeskPunchPanel({
  employee,
  timezone,
  onClose,
  onPunchIn,
  onPunchOut,
  pending,
}: {
  employee: DeskRosterItem | null;
  timezone: string;
  onClose: () => void;
  onPunchIn: (e: DeskRosterItem) => void;
  onPunchOut: (e: DeskRosterItem) => void;
  pending: boolean;
}) {
  return (
    <Modal
      open={Boolean(employee)}
      onClose={onClose}
      maxWidth="max-w-md"
      labelledBy="desk-punch-panel-title"
    >
      {employee && (
        <div className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-10 h-10 rounded-full ${employee.avatarColor} text-xs font-bold flex items-center justify-center shrink-0`}
              >
                {employee.avatarInitials}
              </div>
              <div className="min-w-0">
                <h2
                  id="desk-punch-panel-title"
                  className="text-sm font-bold text-slate-900 truncate"
                >
                  {employee.name}
                </h2>
                <div className="text-[11px] text-slate-500 truncate">
                  {employee.code} · {employee.department}
                </div>
              </div>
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

          <StatusBadge status={employee.status} reason={employee.lastBreakReason} />

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
              Today&apos;s punches
            </h3>
            {employee.todaySessions.length === 0 ? (
              <div className="text-xs text-slate-400 p-3 rounded-xl bg-slate-50 text-center">
                No punches yet today.
              </div>
            ) : (
              <ul className="space-y-1.5">
                {employee.todaySessions.map((s, i) => (
                  <li
                    key={`${s.inAt}-${i}`}
                    className="p-2.5 rounded-xl border border-slate-200 text-xs"
                  >
                    <div className="font-semibold text-slate-900">
                      {formatTimeInTimezone(s.inAt, timezone)} →{' '}
                      {s.outAt ? (
                        formatTimeInTimezone(s.outAt, timezone)
                      ) : (
                        <span className="text-emerald-600">Active</span>
                      )}
                    </div>
                    {s.breakReason && (
                      <div className="text-[11px] text-amber-700 mt-0.5">
                        {s.breakReason}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {employee.status === 'working' ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => onPunchOut(employee)}
              className="w-full px-3.5 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-1.5 transition"
            >
              <LogOut aria-hidden="true" className="w-4 h-4" /> Punch out
            </button>
          ) : (
            <button
              type="button"
              disabled={pending}
              onClick={() => onPunchIn(employee)}
              className="w-full px-3.5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-1.5 transition"
            >
              <LogIn aria-hidden="true" className="w-4 h-4" /> Punch in
            </button>
          )}
        </div>
      )}
    </Modal>
  );
}
