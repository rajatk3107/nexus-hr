'use client';

import React from 'react';
import { Download } from 'lucide-react';
import { downloadFile } from '@/lib/api-client';
import type { OrgSummary } from '@/hooks/useAuth';
import type { EmployeeDetailResponse } from './types';

type DocKey = 'aadhaarCard' | 'panCard';

/** Aadhaar and PAN numbers, with card downloads for roles allowed to see them. */
export function DocumentsTab({
  data,
  org,
  canDownload,
  canEdit,
  onEdit,
}: {
  data: EmployeeDetailResponse;
  org: OrgSummary;
  canDownload: boolean;
  canEdit: boolean;
  onEdit: () => void;
}) {
  const kyc = data.employee.kyc;
  const docs: Array<{ label: string; number?: string; key: DocKey }> = [
    { label: 'Aadhaar', number: kyc?.aadhaarNumber, key: 'aadhaarCard' },
    { label: 'PAN', number: kyc?.panNumber, key: 'panCard' },
  ];

  return (
    <div className="space-y-3 text-xs">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {docs.map((d) => {
          const card = kyc?.[d.key];
          return (
            <div key={d.key} className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500">{d.label}</div>
              <div className="font-mono font-semibold text-slate-900">
                {d.number || 'Not provided'}
              </div>
              {!card ? (
                <div className="text-[11px] text-slate-400">No card uploaded</div>
              ) : canDownload ? (
                <button
                  type="button"
                  onClick={() =>
                    downloadFile(
                      `/api/orgs/${org.id}/employees/${data.employee.id}/kyc/${d.key}`,
                      card.fileName || d.key
                    )
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline"
                >
                  <Download aria-hidden="true" className="w-3.5 h-3.5" />
                  <span className="truncate max-w-[160px]">Download {card.fileName}</span>
                </button>
              ) : (
                <div className="text-[11px] text-slate-500">Card on file</div>
              )}
            </div>
          );
        })}
      </div>
      {canEdit && (
        <button
          type="button"
          onClick={onEdit}
          className="text-[11px] font-semibold text-indigo-600 hover:underline"
        >
          Update ID documents
        </button>
      )}
    </div>
  );
}
