'use client';

import React, { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ApiClientError, apiFetch } from '@/lib/api-client';
import { useToast } from '@/components/Providers';
import { Modal } from '@/components/ui/BadgesAndModal';
import { SAMPLE_CSV } from '@/lib/imports/samples';
import type {
  ConflictMode,
  ImportPreview,
  ImportResult,
} from '@/lib/services/import.service';

type Kind = 'punches' | 'revenue';

export function UploadHistoryModal(props: {
  open: boolean;
  onClose: () => void;
  orgId: string;
  onImported: () => void;
}) {
  if (!props.open) return null;
  return <UploadHistoryInner {...props} />;
}

function UploadHistoryInner({
  onClose,
  orgId,
  onImported,
}: {
  onClose: () => void;
  orgId: string;
  onImported: () => void;
}) {
  const { showToast } = useToast();
  const [kind, setKind] = useState<Kind>('punches');
  const [csv, setCsv] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [conflictMode, setConflictMode] = useState<ConflictMode | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savingRef = useRef(false);
  const seqRef = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);

  const endpoint = (k: Kind) => `/api/orgs/${orgId}/imports/${k}`;

  function reset(clearInput = false) {
    seqRef.current += 1; // ignore any preview still in flight
    setCsv(null);
    setPreview(null);
    setConflictMode(null);
    setError(null);
    setLoading(false);
    if (clearInput && fileRef.current) fileRef.current.value = '';
  }

  function changeKind(next: Kind) {
    if (next === kind) return;
    setKind(next);
    reset(true);
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    reset();
    if (!file) return;
    const seq = seqRef.current;
    setLoading(true);
    try {
      const text = await file.text();
      const result = await apiFetch<ImportPreview>(endpoint(kind), {
        method: 'POST',
        body: JSON.stringify({ csv: text, mode: 'preview' }),
      });
      if (seq !== seqRef.current) return;
      setCsv(text);
      setPreview(result);
    } catch (err) {
      if (seq !== seqRef.current) return;
      setError(err instanceof Error ? err.message : 'Could not read the file');
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }

  function downloadSample() {
    const blob = new Blob([SAMPLE_CSV[kind]], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sample-${kind}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const conflictCount = preview?.conflicts.length ?? 0;
  const needsChoice = conflictCount > 0;
  const canSave =
    !!preview &&
    csv !== null &&
    preview.ready.employeeDays > 0 &&
    (!needsChoice || conflictMode !== null) &&
    !saving;

  async function save() {
    if (savingRef.current || !canSave || !preview || csv === null) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const result = await apiFetch<ImportResult>(endpoint(kind), {
        method: 'POST',
        body: JSON.stringify({
          csv,
          mode: 'commit',
          ...(needsChoice && conflictMode ? { conflictMode } : {}),
        }),
      });
      showToast(
        `Saved ${result.savedRows} rows for ${result.savedEmployeeDays} employee-days`
      );
      onImported();
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'CONFLICT_CHOICE_REQUIRED') {
        // Data changed since the preview: refresh it so the skip/replace
        // question shows again, and drop the stale choice.
        setConflictMode(null);
        try {
          const fresh = await apiFetch<ImportPreview>(endpoint(kind), {
            method: 'POST',
            body: JSON.stringify({ csv, mode: 'preview' }),
          });
          setPreview(fresh);
          setError('Some days changed while you were reviewing. Please choose again.');
        } catch (e2) {
          setError(e2 instanceof Error ? e2.message : 'Could not refresh the preview');
        }
      } else {
        setError(err instanceof Error ? err.message : 'Could not save');
      }
      savingRef.current = false;
      setSaving(false);
    }
  }

  const noun = kind === 'punches' ? 'punches' : 'revenue';
  const btn =
    'px-3.5 py-2 rounded-xl text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500';

  return (
    <Modal open onClose={onClose} maxWidth="max-w-xl" labelledBy="upload-history-title">
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
        <h2 id="upload-history-title" className="text-sm font-bold text-slate-900">
          Upload history
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <X aria-hidden="true" className="w-4 h-4" />
        </button>
      </div>

      <div className="p-5 space-y-4 text-xs overflow-y-auto">
        <fieldset className="flex gap-4">
          <legend className="sr-only">What are you uploading?</legend>
          {(['punches', 'revenue'] as const).map((k) => (
            <label key={k} className="inline-flex items-center gap-2 font-semibold text-slate-700">
              <input
                type="radio"
                name="upload-kind"
                checked={kind === k}
                onChange={() => changeKind(k)}
                disabled={saving}
              />
              {k === 'punches' ? 'Punches' : 'Revenue'}
            </label>
          ))}
        </fieldset>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={downloadSample}
            className={`${btn} bg-indigo-50 text-indigo-700 border border-indigo-100`}
          >
            Download sample CSV
          </button>
          <label className="font-semibold text-slate-700">
            <span className="sr-only">CSV file</span>
            <input
              ref={fileRef}
              type="file"
              aria-label="CSV file"
              accept=".csv,text/csv"
              onChange={onFile}
              disabled={saving}
            />
          </label>
        </div>

        {loading && <p className="text-slate-500">Checking file…</p>}

        {error && (
          <div
            role="alert"
            className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium"
          >
            {error}
          </div>
        )}

        {preview && (
          <div className="space-y-3">
            <p className="font-semibold text-slate-900">
              {preview.ready.rows} rows ready to save
            </p>

            {preview.errors.length > 0 && (
              <ul className="space-y-1 text-rose-700 max-h-40 overflow-y-auto">
                {preview.errors.map((e, i) => (
                  <li key={i}>
                    Row {e.row}: {e.message}
                  </li>
                ))}
              </ul>
            )}

            {preview.heldBack.length > 0 && (
              <div>
                <p className="font-semibold text-amber-700">
                  Not saved because of errors above:
                </p>
                <ul className="text-slate-600 max-h-32 overflow-y-auto">
                  {preview.heldBack.map((h) => (
                    <li key={`${h.employeeCode}-${h.dateKey}`}>
                      {h.employeeCode} · {h.dateKey}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {needsChoice && (
              <fieldset className="space-y-2 p-3 rounded-xl bg-amber-50 border border-amber-200">
                <legend className="font-semibold text-slate-900 px-1">
                  {conflictCount} employee-days already have {noun}. What should happen to all of them?
                </legend>
                <label className="flex items-center gap-2 text-slate-700">
                  <input
                    type="radio"
                    name="conflict-mode"
                    checked={conflictMode === 'skip'}
                    onChange={() => setConflictMode('skip')}
                  />
                  Skip all {conflictCount} — keep what&apos;s already saved
                </label>
                <label className="flex items-center gap-2 text-slate-700">
                  <input
                    type="radio"
                    name="conflict-mode"
                    checked={conflictMode === 'replace'}
                    onChange={() => setConflictMode('replace')}
                  />
                  Replace all {conflictCount} with the file
                </label>
              </fieldset>
            )}
          </div>
        )}
      </div>

      <div className="px-5 py-3 border-t border-slate-200 flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className={`${btn} text-slate-600 hover:bg-slate-100`}
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={save}
          disabled={!canSave}
          className={`${btn} bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 disabled:cursor-not-allowed`}
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </Modal>
  );
}
