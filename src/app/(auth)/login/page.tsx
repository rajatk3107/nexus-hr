'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { LogIn, ShieldCheck, Fingerprint, UserCheck, Wallet } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { loginSchema } from '@/lib/validators/auth';
import { getDefaultRouteForMembership, type AuthMembership } from '@/hooks/useAuth';
import { useToast } from '@/components/Providers';
import { getSafeNextPath } from '@/lib/safe-redirect';

interface LoginResponse {
  user: { id: string; name: string; email: string };
  memberships: AuthMembership[];
}

const DEMO_ACCOUNTS = [
  {
    label: 'Super Admin (Multi-Org)',
    email: 'rohan@apextech.in',
    role: 'Apex + Veloce',
    icon: ShieldCheck,
  },
  {
    label: 'HR Admin',
    email: 'sneha.hr@apextech.in',
    role: 'Apex Tech',
    icon: ShieldCheck,
  },
  {
    label: 'Payroll Admin',
    email: 'vikram.pay@apextech.in',
    role: 'Apex Tech',
    icon: Wallet,
  },
  {
    label: 'Employee (Self-Service)',
    email: 'aarav@apextech.in',
    role: 'Apex Tech',
    icon: UserCheck,
  },
  {
    label: 'Punch Desk Operator',
    email: 'desk@apextech.in',
    role: 'Restricted Desk',
    icon: Fingerprint,
  },
];

export default function LoginPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { showToast } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'Invalid credentials');
      return;
    }

    setLoading(true);
    try {
      const data = await apiFetch<LoginResponse>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });

      qc.clear();

      if (!data.memberships.length) {
        setErrorMsg('No active organization memberships found for this account.');
        return;
      }

      // Return to the page that sent them to login, if it's a safe in-app
      // page in an org they belong to; otherwise their default landing page.
      const next = getSafeNextPath(
        new URLSearchParams(window.location.search).get('next')
      );
      const nextOrgId = next?.split('/')[2];
      const target =
        next && data.memberships.some((m) => m.orgId === nextOrgId)
          ? next
          : getDefaultRouteForMembership(data.memberships[0]);
      showToast(`Welcome back, ${data.user.name}`);
      router.push(target);
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login failed';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(demoEmail: string) {
    setEmail(demoEmail);
    setPassword('Password123!');
    setErrorMsg(null);
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-5">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center">
          <div className="w-14 h-14 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex items-center justify-center p-2">
            <Image
              src="/nexus-hr.svg"
              alt="NexusHR"
              width={40}
              height={40}
              unoptimized
              className="w-full h-full object-contain"
            />
          </div>
          <h1 className="mt-3 text-xl font-bold text-slate-900 tracking-tight">
            Sign in to NexusHR
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Multi-Org Workforce OS · Attendance, Payroll &amp; Punch Desk
          </p>
        </div>

        {/* Login Card */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700"
            >
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="email"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Work Email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
            >
              <LogIn aria-hidden="true" className="w-4 h-4" />
              {loading ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
        </div>

        {/* Demo Quick-Fill Helper */}
        {process.env.NODE_ENV !== 'production' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Demo Quick-Fill (Password123!)
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">
                Dev Mode
              </span>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {DEMO_ACCOUNTS.map((acc) => {
                const Icon = acc.icon;
                return (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => fillDemo(acc.email)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 flex items-center justify-between text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Icon aria-hidden="true" className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-800 truncate">
                          {acc.label}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {acc.email}
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] font-semibold text-slate-500 shrink-0 ml-2">
                      {acc.role}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
