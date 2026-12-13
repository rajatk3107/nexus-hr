'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, FileText, Plus, Trash2, Upload, X } from 'lucide-react';
import { apiFetch, downloadDataUrl, downloadFile } from '@/lib/api-client';
import { canRevealKyc } from '@/lib/kyc-roles';
import { can } from '@/lib/permissions';
import {
  computeSalary,
  formatMoney,
  type SalaryDeduction,
  type SalaryEarning,
} from '@/lib/domain/salary';
import { useToast } from '@/components/Providers';
import { Modal } from '@/components/ui/BadgesAndModal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { NumberInput } from '@/components/ui/NumberInput';
import type { OrgSummary } from '@/hooks/useAuth';
import type { OrgRole } from '@/models/OrganizationMembership';

/**
 * A KYC document as seen by the UI. Documents already saved on the server
 * have no `dataUrl` (bytes are only served by the protected /kyc route);
 * a freshly attached, unsaved file carries its `dataUrl`.
 */
export interface KycDocValue {
  fileName: string;
  mimeType: string;
  dataUrl?: string;
  uploadedAt?: string | null;
}

export interface EmployeeKycValue {
  aadhaarNumber?: string;
  panNumber?: string;
  /** True when the server masked the ID numbers for this viewer. */
  isMasked?: boolean;
  aadhaarCard?: KycDocValue | null;
  panCard?: KycDocValue | null;
}

type KycDocKind = 'aadhaarCard' | 'panCard';

export interface EditableEmployee {
  id: string;
  code: string;
  name: string;
  email: string;
  roleTitle: string;
  department: string;
  dailyTargetHours: number;
  monthlyOffDays?: number;
  monthlyTargetHours: number;
  salary: {
    taxRegime: string;
    earnings: SalaryEarning[];
    deductions: SalaryDeduction[];
  };
  kyc?: EmployeeKycValue;
  manager?: { userId: string; name: string; active: boolean } | null;
}

const MAX_DOC_BYTES = 1.5 * 1024 * 1024; // 1.5 MB per file

function readFileAsDoc(file: File): Promise<KycDocValue> {
  return new Promise((resolve, reject) => {
    if (file.size > MAX_DOC_BYTES) {
      reject(new Error('File size must be 1.5 MB or smaller'));
      return;
    }
    const allowed = /^image\/(png|jpeg|jpg|webp)$|^application\/pdf$/i.test(
      file.type
    );
    if (!allowed) {
      reject(new Error('Only PNG, JPG, WEBP, or PDF files are supported'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        fileName: file.name,
        mimeType: file.type,
        dataUrl: String(reader.result || ''),
        uploadedAt: new Date().toISOString(),
      });
    };
    reader.onerror = () => reject(new Error('Failed to read selected file'));
    reader.readAsDataURL(file);
  });
}

export function EmployeeSalaryModal(props: {
  open: boolean;
  org: OrgSummary;
  userRole: OrgRole;
  employee: EditableEmployee | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  if (!props.open) return null;
  return (
    <EmployeeSalaryModalLoader
      key={`${props.org.id}-${props.employee?.id ?? 'new'}`}
      {...props}
    />
  );
}

/**
 * List views only carry masked KYC numbers. Profile editors need the real
 * values to edit them, so fetch the employee detail (decrypted server-side
 * for authorized roles) before rendering the form.
 */
function EmployeeSalaryModalLoader(props: {
  open: boolean;
  org: OrgSummary;
  userRole: OrgRole;
  employee: EditableEmployee | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { org, userRole, employee, onClose } = props;
  const needsFullKyc =
    Boolean(employee) &&
    canRevealKyc(userRole) &&
    employee?.kyc?.isMasked !== false;

  const { data, isError, error, refetch } = useQuery({
    queryKey: ['org', org.id, 'employee', employee?.id],
    queryFn: () =>
      apiFetch<{ employee: { kyc: EmployeeKycValue } }>(
        `/api/orgs/${org.id}/employees/${employee?.id}`
      ),
    enabled: needsFullKyc,
  });

  if (needsFullKyc && !data) {
    return (
      <Modal open onClose={onClose} maxWidth="max-w-md" labelledBy="employee-modal-loading-title">
        <div className="p-6 space-y-3 text-center" role={isError ? 'alert' : 'status'}>
          <h3 id="employee-modal-loading-title" className="text-sm font-bold text-slate-900">
            {isError ? 'Could not load employee' : 'Loading employee…'}
          </h3>
          {isError && (
            <>
              <p className="text-xs text-slate-500">
                {error instanceof Error ? error.message : 'Please try again.'}
              </p>
              <div className="flex justify-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => refetch()}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                >
                  Retry
                </button>
              </div>
            </>
          )}
        </div>
      </Modal>
    );
  }

  return (
    <EmployeeSalaryModalInner
      {...props}
      initialKyc={needsFullKyc ? data?.employee.kyc : employee?.kyc}
    />
  );
}

function EmployeeSalaryModalInner({
  open,
  org,
  userRole,
  employee,
  initialKyc,
  onClose,
  onSaved,
}: {
  open: boolean;
  org: OrgSummary;
  userRole: OrgRole;
  employee: EditableEmployee | null;
  initialKyc: EmployeeKycValue | undefined;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { showToast } = useToast();
  const isEdit = Boolean(employee);
  const canDownloadSavedDocs = canRevealKyc(userRole);
  const canEditProfile = can(userRole, 'editProfile');
  const canEditSalary =
    can(userRole, 'editSalary') || (!isEdit && canEditProfile);
  const canAssignManager = can(userRole, 'assignManager');

  const { data: managersData } = useQuery({
    queryKey: ['org', org.id, 'managers'],
    queryFn: () =>
      apiFetch<{ managers: Array<{ userId: string; name: string; email: string }> }>(
        `/api/orgs/${org.id}/managers`
      ),
    enabled: canAssignManager,
  });

  const regimes =
    org.currency === 'INR'
      ? ['New Regime (FY 26-27)', 'Old Regime (80C + HRA)', 'Contractor (10% TDS 194J)']
      : ['Federal Standard', 'Federal Standard + TX', 'Federal + CA State', '1099 Contractor'];

  const isINR = org.currency === 'INR';
  const prefix = org.name.slice(0, 3).toUpperCase() || 'EMP';

  const [name, setName] = useState(employee?.name ?? '');
  const [code, setCode] = useState(
    () => employee?.code ?? `${prefix}-${Math.floor(110 + Math.random() * 880)}`
  );
  const [managerUserId, setManagerUserId] = useState<string | null>(
    employee?.manager?.userId ?? null
  );
  const [roleTitle, setRoleTitle] = useState(employee?.roleTitle ?? '');
  const [department, setDepartment] = useState(
    employee?.department ?? 'Engineering'
  );
  const [email, setEmail] = useState(employee?.email ?? '');
  const [dailyTargetHours, setDailyTargetHours] = useState(
    employee?.dailyTargetHours ?? org.dailyTargetHours
  );
  const [monthlyOffDays, setMonthlyOffDays] = useState(
    employee?.monthlyOffDays ?? Math.max(0, 30 - org.workingDaysPerMonth)
  );
  const [aadhaarNumber, setAadhaarNumber] = useState(
    initialKyc?.aadhaarNumber ?? ''
  );
  const [panNumber, setPanNumber] = useState(initialKyc?.panNumber ?? '');
  const [aadhaarCard, setAadhaarCard] = useState<KycDocValue | null>(
    initialKyc?.aadhaarCard ?? null
  );
  const [panCard, setPanCard] = useState<KycDocValue | null>(
    initialKyc?.panCard ?? null
  );
  // Only send a document when the user actually replaced or removed it;
  // omitting it tells the server to keep the stored (encrypted) file.
  const [changedDocs, setChangedDocs] = useState<Record<KycDocKind, boolean>>({
    aadhaarCard: false,
    panCard: false,
  });

  function setDoc(kind: KycDocKind, doc: KycDocValue | null) {
    if (kind === 'aadhaarCard') setAadhaarCard(doc);
    else setPanCard(doc);
    setDirty(true);
    setChangedDocs((prev) => ({ ...prev, [kind]: true }));
  }

  async function downloadDoc(kind: KycDocKind, doc: KycDocValue) {
    try {
      if (doc.dataUrl) {
        await downloadDataUrl(doc.dataUrl, doc.fileName);
      } else if (employee) {
        await downloadFile(
          `/api/orgs/${org.id}/employees/${employee.id}/kyc/${kind}`,
          doc.fileName
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Download failed', 'error');
    }
  }
  const [taxRegime, setTaxRegime] = useState(
    employee?.salary.taxRegime || regimes[0]
  );
  const [earnings, setEarnings] = useState<SalaryEarning[]>(() =>
    employee
      ? employee.salary.earnings.map((x) => ({ ...x }))
      : isINR
      ? [
          { id: 'e1', name: 'Basic Salary', amount: 60000 },
          { id: 'e2', name: 'House Rent Allowance (HRA)', amount: 24000 },
          { id: 'e3', name: 'Special Allowance', amount: 16000 },
        ]
      : [
          { id: 'e1', name: 'Base Monthly Salary', amount: 8500 },
          { id: 'e2', name: 'Remote Office Stipend', amount: 300 },
        ]
  );
  const [deductions, setDeductions] = useState<SalaryDeduction[]>(() =>
    employee
      ? employee.salary.deductions.map((x) => ({ ...x }))
      : isINR
      ? [
          { id: 'd1', name: 'EPF (Employee Share)', mode: 'fixed', value: 1800 },
          { id: 'd2', name: 'Professional Tax', mode: 'fixed', value: 200 },
          { id: 'd3', name: 'Income Tax (TDS)', mode: 'percent', value: 10 },
        ]
      : [
          { id: 'd1', name: 'Federal Income Tax', mode: 'percent', value: 18 },
          {
            id: 'd2',
            name: 'FICA (Social Security & Medicare)',
            mode: 'percent',
            value: 7.65,
          },
        ]
  );
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const calc = computeSalary({ earnings, deductions });

  function addCustomEarning() {
    setDirty(true);
    setEarnings((prev) => [
      ...prev,
      { id: `e-${Date.now()}`, name: 'Custom Allowance', amount: 0 },
    ]);
  }

  function addCustomDeduction() {
    setDirty(true);
    setDeductions((prev) => [
      ...prev,
      { id: `d-${Date.now()}`, name: 'Custom Deduction', mode: 'fixed', value: 0 },
    ]);
  }

  async function handleDocUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    kind: KycDocKind
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const doc = await readFileAsDoc(file);
      setDoc(kind, doc);
      showToast(`Attached ${file.name}`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to attach file',
        'error'
      );
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Employee full name is required', 'error');
      return;
    }

    const cleanEarnings = earnings.filter((x) => x.name.trim());
    const cleanDeductions = deductions.filter((x) => x.name.trim());
    if (canEditSalary && cleanEarnings.length === 0) {
      showToast('At least one earning component is required', 'error');
      return;
    }

    const toUploadPayload = (doc: KycDocValue | null) =>
      doc && doc.dataUrl
        ? { fileName: doc.fileName, mimeType: doc.mimeType, dataUrl: doc.dataUrl }
        : null;
    const kycPayload: Record<string, unknown> = {
      aadhaarNumber: aadhaarNumber.trim(),
      panNumber: panNumber.trim().toUpperCase(),
    };
    if (!isEdit || changedDocs.aadhaarCard) {
      kycPayload.aadhaarCard = toUploadPayload(aadhaarCard);
    }
    if (!isEdit || changedDocs.panCard) {
      kycPayload.panCard = toUploadPayload(panCard);
    }

    setSaving(true);
    try {
      if (isEdit && employee) {
        const payload: Record<string, unknown> = {};
        if (canEditProfile) {
          payload.name = name.trim();
          payload.code = code.trim();
          payload.roleTitle = roleTitle.trim() || 'Team Member';
          payload.department = department.trim() || 'General';
          payload.email = email.trim();
          payload.dailyTargetHours = dailyTargetHours;
          payload.monthlyOffDays = monthlyOffDays;
          payload.kyc = kycPayload;
        }
        if (
          canAssignManager &&
          managerUserId !== (employee.manager?.userId ?? null)
        ) {
          payload.managerUserId = managerUserId;
        }
        if (canEditSalary) {
          payload.salary = {
            taxRegime,
            earnings: cleanEarnings,
            deductions: cleanDeductions,
          };
        }
        await apiFetch(`/api/orgs/${org.id}/employees/${employee.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showToast(`Updated ${name.trim()}'s profile & salary`);
      } else {
        await apiFetch(`/api/orgs/${org.id}/employees`, {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            code: code.trim(),
            roleTitle: roleTitle.trim() || 'Team Member',
            department: department.trim() || 'General',
            email: email.trim(),
            dailyTargetHours,
            monthlyOffDays,
            kyc: kycPayload,
            ...(canAssignManager ? { managerUserId } : {}),
            salary: {
              taxRegime,
              earnings: cleanEarnings,
              deductions: cleanDeductions,
            },
          }),
        });
        showToast(`Added ${name.trim()} to ${org.name}`);
      }
      onSaved();
      onClose();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to save employee',
        'error'
      );
    } finally {
      setSaving(false);
    }
  }

  function requestClose() {
    if (dirty && !saving) setConfirmDiscard(true);
    else onClose();
  }

  const fieldClass =
    'w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500';
  const titleId = 'employee-modal-title';

  return (
    <Modal
      open={open}
      onClose={requestClose}
      labelledBy={titleId}
      closeOnBackdrop={false}
    >
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
        <div className="min-w-0">
          <h2 id={titleId} className="text-sm font-bold text-slate-900 truncate">
            {isEdit
              ? `Edit Employee & Salary — ${employee?.name}`
              : `Add Employee to ${org.name}`}
          </h2>
          <p className="text-xs text-slate-500 truncate">
            Configure profile, work policy, optional KYC docs &amp; compensation (
            {org.currency})
          </p>
        </div>
        <button
          type="button"
          onClick={requestClose}
          aria-label="Close"
          className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <X aria-hidden="true" className="w-4 h-4" />
        </button>
      </div>

      <form
        onSubmit={handleSave}
        onChange={() => setDirty(true)}
        className="flex flex-col flex-1 overflow-hidden"
      >
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {/* Profile & Targets */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="emp-name" className="block font-semibold text-slate-700 mb-1">
                Full Name *
              </label>
              <input
                id="emp-name"
                name="name"
                required
                autoComplete="off"
                disabled={!canEditProfile}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Ananya Rao…"
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="emp-code" className="block font-semibold text-slate-700 mb-1">
                Employee Code *
              </label>
              <input
                id="emp-code"
                name="code"
                required
                autoComplete="off"
                spellCheck={false}
                disabled={!canEditProfile}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. APX-105…"
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="emp-title" className="block font-semibold text-slate-700 mb-1">
                Job Title *
              </label>
              <input
                id="emp-title"
                name="roleTitle"
                required
                autoComplete="off"
                disabled={!canEditProfile}
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                placeholder="e.g. Frontend Engineer…"
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="emp-dept" className="block font-semibold text-slate-700 mb-1">
                Department
              </label>
              <input
                id="emp-dept"
                name="department"
                autoComplete="off"
                disabled={!canEditProfile}
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="emp-email" className="block font-semibold text-slate-700 mb-1">
                Work Email *
              </label>
              <input
                id="emp-email"
                name="email"
                type="email"
                required
                autoComplete="off"
                spellCheck={false}
                disabled={!canEditProfile}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className={fieldClass}
              />
            </div>
            {canAssignManager && (
              <div>
                <label htmlFor="emp-manager" className="block font-semibold text-slate-700 mb-1">
                  Manager
                </label>
                <select
                  id="emp-manager"
                  name="managerUserId"
                  value={managerUserId ?? ''}
                  onChange={(e) => setManagerUserId(e.target.value || null)}
                  className={fieldClass}
                >
                  <option value="">No manager</option>
                  {employee?.manager &&
                    !(managersData?.managers ?? []).some(
                      (m) => m.userId === employee.manager!.userId
                    ) && (
                      <option value={employee.manager.userId}>
                        {employee.manager.name} (inactive)
                      </option>
                    )}
                  {(managersData?.managers ?? []).map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="emp-daily" className="block font-semibold text-slate-700 mb-1">
                  Daily Target (h)
                </label>
                <NumberInput
                  id="emp-daily"
                  name="dailyTargetHours"
                  step="0.5"
                  min={1}
                  max={24}
                  disabled={!canEditProfile}
                  value={dailyTargetHours}
                  onValueChange={setDailyTargetHours}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="emp-offdays" className="block font-semibold text-slate-700 mb-1">
                  Monthly Off (days)
                </label>
                <NumberInput
                  id="emp-offdays"
                  name="monthlyOffDays"
                  step="1"
                  min={0}
                  max={31}
                  inputMode="numeric"
                  disabled={!canEditProfile}
                  value={monthlyOffDays}
                  onValueChange={setMonthlyOffDays}
                  title="Total monthly off days including Sundays and holidays"
                  className={fieldClass}
                />
              </div>
            </div>
          </div>

          {/* Optional KYC & Identity Documents */}
          <div className="border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <span className="font-bold text-slate-900">
                  KYC &amp; Identity Documents
                </span>
                <p className="text-[11px] text-slate-500">
                  Optional — Aadhaar &amp; PAN details can be added or updated later
                </p>
              </div>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                Optional · Max 1.5 MB/file
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <KycDocField
                kind="aadhaarCard"
                numberLabel="Aadhaar Number"
                numberPlaceholder="e.g. 2345 6789 0123…"
                numberValue={aadhaarNumber}
                onNumberChange={setAadhaarNumber}
                numberInputMode="numeric"
                doc={aadhaarCard}
                docLabel="Aadhaar Card"
                editable={canEditProfile}
                canDownload={Boolean(aadhaarCard?.dataUrl) || canDownloadSavedDocs}
                onDownload={(doc) => downloadDoc('aadhaarCard', doc)}
                onRemove={() => setDoc('aadhaarCard', null)}
                onUpload={(e) => handleDocUpload(e, 'aadhaarCard')}
              />
              <KycDocField
                kind="panCard"
                numberLabel="PAN Number"
                numberPlaceholder="e.g. ABCDE1234F…"
                numberValue={panNumber}
                onNumberChange={(v) => setPanNumber(v.toUpperCase())}
                doc={panCard}
                docLabel="PAN Card"
                editable={canEditProfile}
                canDownload={Boolean(panCard?.dataUrl) || canDownloadSavedDocs}
                onDownload={(doc) => downloadDoc('panCard', doc)}
                onRemove={() => setDoc('panCard', null)}
                onUpload={(e) => handleDocUpload(e, 'panCard')}
              />
            </div>
          </div>

          {/* Earnings Builder */}
          <div className="border border-slate-200 rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-900">
                Monthly Earnings Components
              </span>
              {canEditSalary && (
                <button
                  type="button"
                  onClick={addCustomEarning}
                  className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-semibold hover:bg-indigo-100 flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Custom Earning
                </button>
              )}
            </div>
            <div className="space-y-2">
              {earnings.map((e, idx) => (
                <div key={e.id} className="flex items-center gap-2">
                  <input
                    disabled={!canEditSalary}
                    value={e.name}
                    onChange={(ev) => {
                      const val = ev.target.value;
                      setEarnings((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, name: val } : item
                        )
                      );
                    }}
                    placeholder="Component name"
                    aria-label="Earning name"
                    className="flex-1 min-w-0 px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50 disabled:opacity-60"
                  />
                  <div className="relative w-28 sm:w-32 shrink-0">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 font-semibold">
                      {org.symbol}
                    </span>
                    <NumberInput
                      min={0}
                      disabled={!canEditSalary}
                      value={e.amount}
                      onValueChange={(val) => {
                        setDirty(true);
                        setEarnings((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, amount: val } : item
                          )
                        );
                      }}
                      aria-label="Earning amount"
                      className="w-full pl-6 pr-2 py-1.5 border border-slate-200 rounded-lg text-right font-semibold disabled:opacity-60"
                    />
                  </div>
                  {canEditSalary && (
                    <button
                      type="button"
                      onClick={() => {
                        setDirty(true);
                        setEarnings((prev) => prev.filter((_, i) => i !== idx));
                      }}
                      className="p-1.5 text-slate-400 hover:text-rose-600"
                      aria-label={`Remove ${e.name || 'earning'}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Taxation & Deductions Builder */}
          <div className="border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="font-bold text-slate-900">
                Taxes &amp; Custom Deductions
              </span>
              <div className="flex items-center gap-2 flex-wrap">
                <select
                  aria-label="Tax regime"
                  disabled={!canEditSalary}
                  value={taxRegime}
                  onChange={(ev) => setTaxRegime(ev.target.value)}
                  className="px-2.5 py-1 border border-slate-200 rounded-lg bg-slate-50 font-medium text-slate-700 disabled:opacity-60"
                >
                  {regimes.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                  {!regimes.includes(taxRegime) && (
                    <option value={taxRegime}>{taxRegime}</option>
                  )}
                </select>
                {canEditSalary && (
                  <button
                    type="button"
                    onClick={addCustomDeduction}
                    className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-semibold hover:bg-rose-100 flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" /> Custom Tax/Ded
                  </button>
                )}
              </div>
            </div>
            <div className="space-y-2">
              {deductions.map((ded, idx) => (
                <div
                  key={ded.id}
                  className="flex items-center gap-2 flex-wrap sm:flex-nowrap"
                >
                  <input
                    disabled={!canEditSalary}
                    value={ded.name}
                    onChange={(ev) => {
                      const val = ev.target.value;
                      setDeductions((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, name: val } : item
                        )
                      );
                    }}
                    placeholder="Tax or deduction label"
                    aria-label="Deduction name"
                    className="flex-1 min-w-[130px] px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50 disabled:opacity-60"
                  />
                  <select
                    disabled={!canEditSalary}
                    value={ded.mode}
                    onChange={(ev) => {
                      const mode = ev.target.value as 'fixed' | 'percent';
                      setDeductions((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, mode } : item
                        )
                      );
                    }}
                    aria-label="Deduction mode"
                    className="px-2 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-700 font-medium disabled:opacity-60"
                  >
                    <option value="fixed">Fixed ({org.symbol})</option>
                    <option value="percent">% of Gross</option>
                  </select>
                  <NumberInput
                    step="0.1"
                    min={0}
                    max={ded.mode === 'percent' ? 100 : undefined}
                    disabled={!canEditSalary}
                    value={ded.value}
                    onValueChange={(val) => {
                      setDirty(true);
                      setDeductions((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, value: val } : item
                        )
                      );
                    }}
                    aria-label="Deduction value"
                    className="w-24 px-2.5 py-1.5 border border-slate-200 rounded-lg text-right font-semibold disabled:opacity-60"
                  />
                  {canEditSalary && (
                    <button
                      type="button"
                      onClick={() => {
                        setDirty(true);
                        setDeductions((prev) => prev.filter((_, i) => i !== idx));
                      }}
                      className="p-1.5 text-slate-400 hover:text-rose-600"
                      aria-label={`Remove ${ded.name || 'deduction'}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Live Calculation Summary */}
          <div
            data-testid="salary-live-preview"
            className="bg-slate-900 text-white rounded-2xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3"
          >
            <div>
              <div className="text-[10px] text-slate-400 uppercase">
                Gross Monthly
              </div>
              <div className="text-sm font-bold mt-0.5">
                {formatMoney(calc.gross, org.symbol, org.currency)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 uppercase">
                Deductions / Tax
              </div>
              <div className="text-sm font-bold text-rose-300 mt-0.5">
                -{formatMoney(calc.totalDeductions, org.symbol, org.currency)}{' '}
                <span className="text-[10px] font-normal">
                  ({calc.effectiveTaxRate.toFixed(1)}% tax)
                </span>
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 uppercase">
                Net Take-Home
              </div>
              <div
                data-testid="salary-preview-net"
                className="text-sm font-bold text-emerald-400 mt-0.5"
              >
                {formatMoney(calc.net, org.symbol, org.currency)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 uppercase">
                Annual CTC
              </div>
              <div className="text-sm font-bold text-indigo-300 mt-0.5">
                {formatMoney(calc.annualCTC, org.symbol, org.currency)}
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={requestClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold shadow-sm"
          >
            {saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Add Employee'}
          </button>
        </div>
      </form>
      <ConfirmDialog
        open={confirmDiscard}
        title="Discard unsaved changes?"
        description="Your edits to this employee will be lost."
        confirmLabel="Discard Changes"
        cancelLabel="Keep Editing"
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={() => {
          setConfirmDiscard(false);
          onClose();
        }}
      />
    </Modal>
  );
}

function KycDocField({
  kind,
  numberLabel,
  numberPlaceholder,
  numberValue,
  onNumberChange,
  numberInputMode,
  doc,
  docLabel,
  editable,
  canDownload,
  onDownload,
  onRemove,
  onUpload,
}: {
  kind: KycDocKind;
  numberLabel: string;
  numberPlaceholder: string;
  numberValue: string;
  onNumberChange: (value: string) => void;
  numberInputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  doc: KycDocValue | null;
  docLabel: string;
  editable: boolean;
  canDownload: boolean;
  onDownload: (doc: KycDocValue) => void;
  onRemove: () => void;
  onUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  const numberId = `kyc-${kind}-number`;
  const uploadId = `kyc-${kind}-upload`;
  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
      <div>
        <label htmlFor={numberId} className="block font-semibold text-slate-700 mb-1">
          {numberLabel}
        </label>
        <input
          id={numberId}
          name={numberId}
          disabled={!editable}
          value={numberValue}
          onChange={(e) => onNumberChange(e.target.value)}
          placeholder={numberPlaceholder}
          inputMode={numberInputMode}
          autoComplete="off"
          spellCheck={false}
          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 uppercase"
        />
      </div>
      <div>
        <span className="block font-semibold text-slate-700 mb-1">{docLabel} Upload</span>
        {doc ? (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-emerald-200">
            {canDownload ? (
              <button
                type="button"
                onClick={() => onDownload(doc)}
                className="inline-flex items-center gap-1.5 text-indigo-600 hover:underline font-medium truncate min-w-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                title={`Download ${docLabel}`}
              >
                <FileText aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{doc.fileName}</span>
                <Download aria-hidden="true" className="w-3 h-3 shrink-0" />
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-slate-600 font-medium truncate min-w-0">
                <FileText aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{doc.fileName}</span>
              </span>
            )}
            {editable && (
              <button
                type="button"
                onClick={onRemove}
                className="text-slate-400 hover:text-rose-600 shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                aria-label={`Remove ${docLabel}`}
              >
                <Trash2 aria-hidden="true" className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ) : (
          <label
            htmlFor={uploadId}
            className={`w-full px-2.5 py-2 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center gap-1.5 text-slate-600 font-medium focus-within:ring-2 focus-within:ring-indigo-500 ${
              editable
                ? 'cursor-pointer hover:border-indigo-400 hover:text-indigo-700'
                : 'opacity-60 cursor-not-allowed'
            }`}
          >
            <Upload aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Upload Image / PDF</span>
            <input
              id={uploadId}
              type="file"
              disabled={!editable}
              accept="image/png,image/jpeg,image/webp,application/pdf"
              onChange={onUpload}
              className="sr-only"
            />
          </label>
        )}
      </div>
    </div>
  );
}
