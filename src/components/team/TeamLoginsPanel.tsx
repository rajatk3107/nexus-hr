'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Lock, Trash2, UserPlus, X } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { useToast } from '@/components/Providers';
import { Modal, RoleBadge } from '@/components/ui/BadgesAndModal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { QueryErrorState } from '@/components/ui/QueryErrorState';
import { strongPasswordSchema } from '@/lib/validators/auth';
import type { OrgRole } from '@/models/OrganizationMembership';

export interface MemberItem {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: string;
  isPrimaryAdmin: boolean;
}

const ROLE_CHOICES: Array<{
  role: OrgRole;
  label: string;
  short: string;
  hint: string;
}> = [
  {
    role: 'EMPLOYEE',
    label: 'Employee',
    short: 'Employee',
    hint: 'Punches in/out and sees their own hours, revenue and salary.',
  },
  {
    role: 'MANAGER',
    label: 'Manager',
    short: 'Manager',
    hint: 'Looks after the employees assigned to them: punches, hours, revenue and salary.',
  },
  {
    role: 'PUNCH_OPERATOR',
    label: 'Punch Desk',
    short: 'Punch Desk',
    hint: 'Punches anyone in or out. Sees no salary, revenue or history.',
  },
  {
    role: 'HR_ADMIN',
    label: 'Admin: HR',
    short: 'HR Admin',
    hint: 'Adds and edits employees, fixes attendance, assigns managers.',
  },
  {
    role: 'PAYROLL_ADMIN',
    label: 'Admin: Payroll',
    short: 'Payroll Admin',
    hint: 'Salaries, payslips, revenue and attendance.',
  },
  {
    role: 'SUPER_ADMIN',
    label: 'Super Admin (full access)',
    short: 'Super Admin',
    hint: 'Everything, including settings and team members. The Owner is whoever signed the organization up; that cannot be given to anyone else.',
  },
];

/** Manages everyone who can sign in to an organization (Super Admin only). */
export function TeamLoginsPanel({
  orgId,
  orgName,
}: {
  orgId: string;
  orgName: string;
}) {
  const { showToast } = useToast();
  const qc = useQueryClient();

  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberPassword, setMemberPassword] = useState('');
  const [showMemberPass, setShowMemberPass] = useState(false);
  const [memberRole, setMemberRole] = useState<OrgRole>('EMPLOYEE');
  const [memberCode, setMemberCode] = useState('');
  const [memberJobTitle, setMemberJobTitle] = useState('');
  const [memberDepartment, setMemberDepartment] = useState('');
  const [addingMember, setAddingMember] = useState(false);
  const [memberError, setMemberError] = useState<string | null>(null);
  const [memberToRemove, setMemberToRemove] = useState<MemberItem | null>(null);
  const [removingMember, setRemovingMember] = useState(false);

  const {
    data: membersData,
    isLoading: membersLoading,
    isError: membersIsError,
    error: membersError,
    refetch: refetchMembers,
  } = useQuery({
    queryKey: ['org', orgId, 'members'],
    queryFn: () =>
      apiFetch<{ members: MemberItem[] }>(`/api/orgs/${orgId}/members`),
  });

  function openMemberModal(defaultRole: OrgRole) {
    setMemberRole(defaultRole);
    setMemberName('');
    setMemberEmail('');
    setMemberPassword('');
    setShowMemberPass(false);
    setMemberError(null);
    setAddMemberOpen(true);
  }

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    setMemberError(null);
    if (!memberName.trim() || !memberEmail.trim()) return;
    const password = memberPassword.trim();
    if (password) {
      const check = strongPasswordSchema.safeParse(password);
      if (!check.success) {
        setMemberError(check.error.issues[0]?.message || 'Password is too weak');
        return;
      }
    }
    setAddingMember(true);
    try {
      const res = await apiFetch<{ createdNewAccount: boolean }>(
        `/api/orgs/${orgId}/members`,
        {
          method: 'POST',
          body: JSON.stringify({
            name: memberName.trim(),
            email: memberEmail.trim(),
            role: memberRole,
            ...(password ? { password } : {}),
            ...(memberRole === 'EMPLOYEE' && memberCode.trim()
              ? {
                  employee: {
                    code: memberCode.trim(),
                    ...(memberJobTitle.trim() ? { roleTitle: memberJobTitle.trim() } : {}),
                    ...(memberDepartment.trim() ? { department: memberDepartment.trim() } : {}),
                  },
                }
              : {}),
          }),
        }
      );
      const roleLabel =
        ROLE_CHOICES.find((r) => r.role === memberRole)?.short ?? memberRole;
      showToast(
        res.createdNewAccount
          ? `Created a login for ${memberName.trim()} as ${roleLabel}`
          : `Added ${memberEmail.trim()} as ${roleLabel}. Their password is unchanged.`
      );
      setMemberName('');
      setMemberEmail('');
      setMemberPassword('');
      setMemberCode('');
      setMemberJobTitle('');
      setMemberDepartment('');
      qc.invalidateQueries({ queryKey: ['org', orgId] });
      setAddMemberOpen(false);
      qc.invalidateQueries({ queryKey: ['org', orgId, 'members'] });
      qc.invalidateQueries({ queryKey: ['org', orgId, 'managers'] });
    } catch (err) {
      setMemberError(
        err instanceof Error ? err.message : 'Failed to add member'
      );
    } finally {
      setAddingMember(false);
    }
  }

  async function confirmRemoveMember() {
    if (!memberToRemove) return;
    const m = memberToRemove;
    setRemovingMember(true);
    try {
      await apiFetch(`/api/orgs/${orgId}/members?membershipId=${m.id}`, {
        method: 'DELETE',
      });
      showToast(`Removed ${m.name}`);
      qc.invalidateQueries({ queryKey: ['org', orgId, 'members'] });
      qc.invalidateQueries({ queryKey: ['org', orgId, 'managers'] });
      setMemberToRemove(null);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to remove member',
        'error'
      );
    } finally {
      setRemovingMember(false);
    }
  }

  return (
    <>
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Team members &amp; logins
            </h3>
            <p className="text-xs text-slate-500">
              Everyone who can sign in to {orgName}
            </p>
          </div>
          <button
            type="button"
            onClick={() => openMemberModal('EMPLOYEE')}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <UserPlus className="w-3.5 h-3.5" /> Add team member
          </button>
        </div>

        {membersIsError ? (
          <QueryErrorState
            title="Could not load members"
            error={membersError}
            onRetry={() => refetchMembers()}
          />
        ) : membersLoading ? (
          <div className="space-y-2" role="status" aria-label="Loading members">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-12 rounded-xl bg-slate-100 animate-pulse motion-reduce:animate-none"
              />
            ))}
          </div>
        ) : (membersData?.members || []).length === 0 ? (
          <p className="p-4 text-center text-xs text-slate-400">
            No team members yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {(membersData?.members || []).map((m) => (
              <li
                key={m.id}
                className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 truncate flex items-center gap-1.5">
                    <span className="truncate">{m.name}</span>
                    {m.isPrimaryAdmin && (
                      <span
                        title="Signed this organization up. Cannot be removed or changed."
                        className="shrink-0 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold"
                      >
                        Owner
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    {m.email}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <RoleBadge role={m.role} />
                  {!m.isPrimaryAdmin && (
                    <button
                      type="button"
                      onClick={() => setMemberToRemove(m)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                      aria-label={`Remove ${m.name}`}
                    >
                      <Trash2 aria-hidden="true" className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Modal
        open={addMemberOpen}
        onClose={() => setAddMemberOpen(false)}
        maxWidth="max-w-md"
        labelledBy="add-member-title"
        closeOnBackdrop={false}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 id="add-member-title" className="text-sm font-bold text-slate-900">
            Add team member to {orgName}
          </h2>
          <button
            type="button"
            onClick={() => setAddMemberOpen(false)}
            aria-label="Close"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <X aria-hidden="true" className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleAddMember} className="p-5 space-y-3 text-xs">
          {memberError && (
            <div
              role="alert"
              className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium"
            >
              {memberError}
            </div>
          )}
          <div>
            <label htmlFor="member-name" className="block font-semibold text-slate-700 mb-1">
              Full Name *
            </label>
            <input
              id="member-name"
              name="name"
              autoComplete="off"
              required
              value={memberName}
              onChange={(e) => setMemberName(e.target.value)}
              placeholder="e.g. Nisha Kapoor"
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
            />
          </div>
          <div>
            <label htmlFor="member-email" className="block font-semibold text-slate-700 mb-1">
              Email *
            </label>
            <input
              id="member-email"
              name="email"
              autoComplete="off"
              spellCheck={false}
              type="email"
              required
              value={memberEmail}
              onChange={(e) => setMemberEmail(e.target.value)}
              placeholder="nisha@company.com"
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
            />
          </div>
          <div>
            <label htmlFor="member-role" className="block font-semibold text-slate-700 mb-1">
              Role
            </label>
            <select
              id="member-role"
              name="role"
              value={memberRole}
              onChange={(e) => setMemberRole(e.target.value as OrgRole)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
            >
              {ROLE_CHOICES.map((r) => (
                <option key={r.role} value={r.role}>
                  {r.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-500">
              {ROLE_CHOICES.find((r) => r.role === memberRole)?.hint}
            </p>
          </div>

          {memberRole === 'EMPLOYEE' && (
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label htmlFor="member-code" className="block font-semibold text-slate-700 mb-1">
                  Employee code
                </label>
                <input
                  id="member-code"
                  autoComplete="off"
                  value={memberCode}
                  onChange={(e) => setMemberCode(e.target.value)}
                  placeholder="APX-150"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
                />
              </div>
              <div>
                <label htmlFor="member-job" className="block font-semibold text-slate-700 mb-1">
                  Job title
                </label>
                <input
                  id="member-job"
                  autoComplete="off"
                  value={memberJobTitle}
                  onChange={(e) => setMemberJobTitle(e.target.value)}
                  placeholder="Team Member"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
                />
              </div>
              <div>
                <label htmlFor="member-dept" className="block font-semibold text-slate-700 mb-1">
                  Department
                </label>
                <input
                  id="member-dept"
                  autoComplete="off"
                  value={memberDepartment}
                  onChange={(e) => setMemberDepartment(e.target.value)}
                  placeholder="General"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
                />
              </div>
              <p className="col-span-3 text-[11px] text-slate-500">
                Creates their employee record too (salary starts at the default; edit it on
                Team &amp; Docs). Leave the code blank if they already have a profile.
              </p>
            </div>
          )}

          {memberRole === 'PUNCH_OPERATOR' && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-start gap-2">
              <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                <strong>Restricted Access:</strong> Only sees the Time Clock Kiosk
                (today-only punch in/out). Zero access to Today&apos;s Overview,
                Team &amp; Docs, Attendance history, or Salary/Payroll.
              </span>
            </div>
          )}

          <div>
            <label htmlFor="member-password" className="block font-semibold text-slate-700 mb-1">
              Login Password
            </label>
            <div className="relative">
              <input
                id="member-password"
                name="password"
                autoComplete="new-password"
                aria-describedby="member-password-hint"
                type={showMemberPass ? 'text' : 'password'}
                value={memberPassword}
                onChange={(e) => setMemberPassword(e.target.value)}
                placeholder="At least 8 characters…"
                className="w-full pl-3 pr-9 py-2 border border-slate-200 rounded-xl bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              />
              <button
                type="button"
                onClick={() => setShowMemberPass((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                aria-label={showMemberPass ? 'Hide password' : 'Show password'}
              >
                {showMemberPass ? (
                  <EyeOff aria-hidden="true" className="w-4 h-4" />
                ) : (
                  <Eye aria-hidden="true" className="w-4 h-4" />
                )}
              </button>
            </div>
            <p id="member-password-hint" className="mt-1 text-[11px] text-slate-500">
              Required for a new account: 8+ characters with upper, lower and a
              number. Leave blank if this email already has a NexusHR login.
            </p>
          </div>
          <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddMemberOpen(false)}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={addingMember}
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
            >
              {addingMember ? 'Adding…' : 'Add team member'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(memberToRemove)}
        title={`Remove ${memberToRemove?.name ?? 'member'}?`}
        description={`${memberToRemove?.email ?? ''} will immediately lose access to ${orgName}. Their account stays active in any other organizations.`}
        confirmLabel="Remove Member"
        busy={removingMember}
        onCancel={() => setMemberToRemove(null)}
        onConfirm={confirmRemoveMember}
      />
    </>
  );
}
