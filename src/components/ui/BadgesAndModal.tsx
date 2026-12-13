'use client';

import React from 'react';
import { cn } from '@/lib/utils';
import { useDialogBehavior } from '@/hooks/useDialogBehavior';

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
    MANAGER: 'bg-teal-50 text-teal-700 border-teal-200',
    EMPLOYEE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    PUNCH_OPERATOR: 'bg-amber-50 text-amber-800 border-amber-200',
  };
  const labels: Record<string, string> = {
    SUPER_ADMIN: 'Super Admin',
    HR_ADMIN: 'HR Admin',
    PAYROLL_ADMIN: 'Payroll Admin',
    MANAGER: 'Manager',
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

interface ModalProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
  /** id of the element that titles the dialog (for screen readers). */
  labelledBy?: string;
  /** Accessible name when there is no visible title element. */
  ariaLabel?: string;
  /** Set false for forms where a stray click must not discard input. */
  closeOnBackdrop?: boolean;
  /** `center` = dialog / bottom sheet, `drawer` = right-side panel. */
  variant?: 'center' | 'drawer';
  /** Use `alertdialog` for confirmations that interrupt the user. */
  role?: 'dialog' | 'alertdialog';
}

export function Modal(props: ModalProps) {
  if (!props.open) return null;
  return <ModalSurface {...props} />;
}

function ModalSurface({
  onClose,
  children,
  maxWidth = 'max-w-[760px]',
  labelledBy,
  ariaLabel,
  closeOnBackdrop = true,
  variant = 'center',
  role = 'dialog',
}: ModalProps) {
  const panelRef = React.useRef<HTMLDivElement>(null);
  useDialogBehavior(panelRef, true, onClose);

  return (
    <div
      data-testid="modal-backdrop"
      className={cn(
        'fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex overscroll-contain',
        variant === 'drawer'
          ? 'justify-end'
          : 'items-end md:items-center justify-center md:p-4'
      )}
      onClick={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : ariaLabel}
        tabIndex={-1}
        className={cn(
          'w-full bg-white flex flex-col overflow-hidden shadow-2xl focus:outline-none overscroll-contain',
          variant === 'drawer'
            ? 'h-full'
            : 'rounded-t-[20px] md:rounded-2xl max-h-[92dvh] md:max-h-[90dvh] pb-[env(safe-area-inset-bottom)] md:pb-0',
          maxWidth
        )}
      >
        {children}
      </div>
    </div>
  );
}
