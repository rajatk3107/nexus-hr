'use client';

import React from 'react';
import { cn } from '@/lib/utils';

export function StatusBadge({
  status,
  reason,
}: {
  status: 'working' | 'break' | 'out';
  reason?: string | null;
}) {
  if (status === 'working') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 live-dot" />
        Working
      </span>
    );
  }
  if (status === 'break') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
        {reason || 'On Break'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
      <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
      Clocked Out
    </span>
  );
}

export function RoleBadge({ role }: { role: string }) {
  const styles: Record<string, string> = {
    SUPER_ADMIN: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    HR_ADMIN: 'bg-sky-50 text-sky-700 border-sky-200',
    PAYROLL_ADMIN: 'bg-violet-50 text-violet-700 border-violet-200',
    EMPLOYEE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    PUNCH_OPERATOR: 'bg-amber-50 text-amber-800 border-amber-200',
  };
  const labels: Record<string, string> = {
    SUPER_ADMIN: 'Super Admin',
    HR_ADMIN: 'HR Admin',
    PAYROLL_ADMIN: 'Payroll Admin',
    EMPLOYEE: 'Employee',
    PUNCH_OPERATOR: 'Punch Desk',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border whitespace-nowrap',
        styles[role] || 'bg-slate-100 text-slate-700 border-slate-200'
      )}
    >
      {labels[role] || role}
    </span>
  );
}

export function SourceBadge({
  source,
  operatorName,
}: {
  source?: string | null;
  operatorName?: string | null;
}) {
  if (source === 'DESK') {
    return (
      <span
        title={operatorName ? `Punched by ${operatorName}` : 'Punched via Desk'}
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-semibold"
      >
        via Desk{operatorName ? ` (${operatorName.split(' ')[0]})` : ''}
      </span>
    );
  }
  if (source === 'ADMIN_CORRECTION') {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold">
        Admin Corrected
      </span>
    );
  }
  return null;
}

export function Modal({
  open,
  onClose,
  children,
  maxWidth = 'max-w-[760px]',
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-end md:items-center justify-center md:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={cn(
          'w-full bg-white flex flex-col overflow-hidden shadow-2xl',
          'rounded-t-[20px] md:rounded-2xl max-h-[92vh] md:max-h-[90vh]',
          maxWidth
        )}
      >
        {children}
      </div>
    </div>
  );
}
