'use client';

import React from 'react';
import { Modal } from './BadgesAndModal';

/**
 * Confirmation step for destructive actions. Cancel receives initial focus
 * so pressing Enter never confirms by accident.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description?: React.ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      role="alertdialog"
      labelledBy="confirm-dialog-title"
      maxWidth="max-w-sm"
    >
      <div className="p-5 space-y-2">
        <h2 id="confirm-dialog-title" className="text-sm font-bold text-slate-900">
          {title}
        </h2>
        {description && <p className="text-xs text-slate-600">{description}</p>}
      </div>
      <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
        <button
          type="button"
          data-autofocus
          onClick={onCancel}
          className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2"
        >
          {busy ? 'Working…' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
