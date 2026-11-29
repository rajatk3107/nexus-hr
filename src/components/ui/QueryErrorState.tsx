'use client';

import React from 'react';
import { AlertCircle, RotateCw } from 'lucide-react';

/** Shown instead of an endless skeleton when a query fails. */
export function QueryErrorState({
  title = 'Something went wrong',
  error,
  onRetry,
}: {
  title?: string;
  error: unknown;
  onRetry?: () => void;
}) {
  const message =
    error instanceof Error && error.message
      ? error.message
      : 'Check your connection and try again.';
  return (
    <div
      role="alert"
      className="bg-white border border-rose-200 rounded-2xl p-6 text-center space-y-3"
    >
      <AlertCircle aria-hidden="true" className="w-8 h-8 text-rose-500 mx-auto" />
      <div>
        <h2 className="text-sm font-bold text-slate-900">{title}</h2>
        <p className="mt-1 text-xs text-slate-500 break-words">{message}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
        >
          <RotateCw aria-hidden="true" className="w-3.5 h-3.5" /> Try Again
        </button>
      )}
    </div>
  );
}
