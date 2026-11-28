'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Fingerprint, Lock, Plus, Trash2, UserPlus, X } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { useOrg } from '@/components/layout/OrgContext';
import { useToast } from '@/components/Providers';
import { Modal, RoleBadge } from '@/components/ui/BadgesAndModal';

interface MemberItem {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: string;
  isPrimaryAdmin: boolean;
}

export default function OrgsPage() {
  const { org, memberships, switchOrg, openCreateOrgModal } = useOrg();
  const { showToast } = useToast();
  const qc = useQueryClient();

  const [dailyTarget, setDailyTarget] = useState(org.dailyTargetHours);
  const [monthlyTarget, setMonthlyTarget] = useState(org.monthlyTargetHours);
  const [savingPolicy, setSavingPolicy] = useState(false);

  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberPassword, setMemberPassword] = useState('');
  const [showMemberPass, setShowMemberPass] = useState(false);
  const [memberRole, setMemberRole] = useState<
    'HR_ADMIN' | 'PAYROLL_ADMIN' | 'SUPER_ADMIN' | 'PUNCH_OPERATOR'
  >('HR_ADMIN');
  const [addingMember, setAddingMember] = useState(false);

  const { data: membersData } = useQuery({
    queryKey: ['org', org.id, 'members'],
    queryFn: () =>
      apiFetch<{ members: MemberItem[] }>(`/api/orgs/${org.id}/members`),
  });

  async function handleSavePolicy(e: React.FormEvent) {
    e.preventDefault();
    setSavingPolicy(true);
    try {
      await apiFetch(`/api/orgs/${org.id}/policy`, {
        method: 'PATCH',
        body: JSON.stringify({
          dailyTargetHours: dailyTarget,
          monthlyTargetHours: monthlyTarget,
        }),
      });
      await qc.invalidateQueries({ queryKey: ['auth', 'me'] });
      showToast(
        `Updated work policy to ${dailyTarget}h/day, ${monthlyTarget}h/month`
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to update policy',
        'error'
      );
    } finally {
      setSavingPolicy(false);
    }
  }

  function openMemberModal(
    defaultRole: 'HR_ADMIN' | 'PAYROLL_ADMIN' | 'SUPER_ADMIN' | 'PUNCH_OPERATOR'
  ) {
    setMemberRole(defaultRole);
    setMemberName('');
    setMemberEmail('');
    setMemberPassword('');
    setShowMemberPass(false);
    setAddMemberOpen(true);
  }

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    if (!memberName.trim() || !memberEmail.trim()) return;
    if (memberPassword.trim() && memberPassword.trim().length < 8) {
      showToast('Password must be at least 8 characters', 'error');
      return;
    }
    setAddingMember(true);
    try {
      await apiFetch(`/api/orgs/${org.id}/members`, {
        method: 'POST',
        body: JSON.stringify({
          name: memberName.trim(),
          email: memberEmail.trim(),
          role: memberRole,
          ...(memberPassword.trim() ? { password: memberPassword.trim() } : {}),
        }),
      });
      showToast(
        memberPassword.trim()
          ? `Added ${memberName.trim()} (${memberRole})`
          : `Added ${memberName.trim()} (${memberRole}) — default password: Password123!`
      );
      setMemberName('');
      setMemberEmail('');
      setMemberPassword('');
      setAddMemberOpen(false);
      qc.invalidateQueries({ queryKey: ['org', org.id, 'members'] });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to add member',
        'error'
      );
    } finally {
      setAddingMember(false);
    }
  }

  async function handleRemoveMember(m: MemberItem) {
    try {
      await apiFetch(
        `/api/orgs/${org.id}/members?membershipId=${m.id}`,
        { method: 'DELETE' }
      );
      showToast(`Removed ${m.name}`);
      qc.invalidateQueries({ queryKey: ['org', org.id, 'members'] });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to remove member',
        'error'
      );
    }
  }

  const adminOrgs = memberships.filter((m) => m.role !== 'PUNCH_OPERATOR');

  return (
    <div className="space-y-5">
      {/* Workspaces List */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Your Organizations ({adminOrgs.length})
            </h2>
            <p className="text-xs text-slate-500">
              Each organization has isolated employees, salary currencies, work
              policies, and admins.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateOrgModal}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" /> Create Organization
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {adminOrgs.map((m) => {
            const o = m.organization;
            const active = o.id === org.id;
            return (
              <button
                key={o.id}
                type="button"
                onClick={() => switchOrg(o.id)}
                className={`p-3.5 rounded-xl border text-left transition ${
                  active
                    ? 'border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-500'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 truncate">
                      {o.name}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {o.location} · {o.timezone} · {o.currency} ({o.symbol})
                    </div>
                  </div>
                  <RoleBadge role={m.role} />
                </div>
                <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
                  <span>
                    Target: {o.dailyTargetHours}h/day · {o.monthlyTargetHours}
                    h/mo
                  </span>
                  {active && (
                    <span className="font-bold text-indigo-600">Active</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Admins, Punch Operators & Policy */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Members */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Admins &amp; Punch Desk Accounts
              </h3>
              <p className="text-[11px] text-slate-500">
                RBAC roles for {org.name}
              </p>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => openMemberModal('PUNCH_OPERATOR')}
                className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold flex items-center gap-1"
              >
                <Fingerprint className="w-3.5 h-3.5" /> + Punch Desk
              </button>
              <button
                type="button"
                onClick={() => openMemberModal('HR_ADMIN')}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1"
              >
                <UserPlus className="w-3.5 h-3.5" /> Add Admin
              </button>
            </div>
          </div>
          <div className="space-y-2">
            {(membersData?.members || []).map((m) => (
              <div
                key={m.id}
                className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 truncate">
                    {m.name}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {m.email}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <RoleBadge role={m.role} />
                  {!m.isPrimaryAdmin && (
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(m)}
                      className="p-1 text-slate-400 hover:text-rose-600"
                      aria-label={`Remove ${m.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Work Policy */}
        <form
          onSubmit={handleSavePolicy}
          className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 h-fit"
        >
          <h3 className="text-sm font-bold text-slate-900">
            Work Hour Policy — {org.name}
          </h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-500 font-medium mb-1">
                Daily Target (hrs)
              </label>
              <input
                type="number"
                step="0.5"
                min={1}
                max={24}
                value={dailyTarget}
                onChange={(e) => setDailyTarget(Number(e.target.value) || 8)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-semibold"
              />
            </div>
            <div>
              <label className="block text-slate-500 font-medium mb-1">
                Monthly Target (hrs)
              </label>
              <input
                type="number"
                min={1}
                max={744}
                value={monthlyTarget}
                onChange={(e) => setMonthlyTarget(Number(e.target.value) || 176)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-semibold"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={savingPolicy}
            className="w-full py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition disabled:opacity-60"
          >
            {savingPolicy ? 'Saving...' : 'Update Policy Targets'}
          </button>
        </form>
      </div>

      {/* Add Member Modal */}
      <Modal
        open={addMemberOpen}
        onClose={() => setAddMemberOpen(false)}
        maxWidth="max-w-md"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            Add Admin or Punch Operator to {org.name}
          </h3>
          <button
            type="button"
            onClick={() => setAddMemberOpen(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleAddMember} className="p-5 space-y-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Full Name *
            </label>
            <input
              required
              value={memberName}
              onChange={(e) => setMemberName(e.target.value)}
              placeholder="e.g. Nisha Kapoor"
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Email *
            </label>
            <input
              type="email"
              required
              value={memberEmail}
              onChange={(e) => setMemberEmail(e.target.value)}
              placeholder="nisha@company.com"
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Role
            </label>
            <select
              value={memberRole}
              onChange={(e) =>
                setMemberRole(
                  e.target.value as
                    | 'HR_ADMIN'
                    | 'PAYROLL_ADMIN'
                    | 'SUPER_ADMIN'
                    | 'PUNCH_OPERATOR'
                )
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
            >
              <option value="PUNCH_OPERATOR">
                Punch Desk Operator (Punch Desk Only)
              </option>
              <option value="HR_ADMIN">HR Admin</option>
              <option value="PAYROLL_ADMIN">Payroll Admin</option>
              <option value="SUPER_ADMIN">Super Admin</option>
            </select>
          </div>

          {memberRole === 'PUNCH_OPERATOR' && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-start gap-2">
              <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                <strong>Restricted Access:</strong> Only sees the Punch Desk
                station (today-only punch in/out). Zero access to Live Floor,
                Employee profiles, Attendance history, or Salary/Payroll.
              </span>
            </div>
          )}

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Login Password (min 8 chars; defaults to Password123! if blank)
            </label>
            <div className="relative">
              <input
                type={showMemberPass ? 'text' : 'password'}
                value={memberPassword}
                onChange={(e) => setMemberPassword(e.target.value)}
                placeholder="Password123!"
                className="w-full pl-3 pr-9 py-2 border border-slate-200 rounded-xl bg-slate-50"
              />
              <button
                type="button"
                onClick={() => setShowMemberPass((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                aria-label={showMemberPass ? 'Hide password' : 'Show password'}
              >
                {showMemberPass ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
          <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddMemberOpen(false)}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={addingMember}
              className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold disabled:opacity-60"
            >
              {addingMember ? 'Adding...' : 'Add Member'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
