'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { Building2, Eye, EyeOff } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { registerSchema } from '@/lib/validators/auth';
import { useToast } from '@/components/Providers';

const CURRENCY_OPTIONS = [
  { value: 'INR', symbol: '₹', label: 'INR (₹)', tz: 'Asia/Kolkata' },
  { value: 'USD', symbol: '$', label: 'USD ($)', tz: 'America/Chicago' },
  { value: 'EUR', symbol: '€', label: 'EUR (€)', tz: 'Europe/Berlin' },
  { value: 'GBP', symbol: '£', label: 'GBP (£)', tz: 'Europe/London' },
] as const;

const TIMEZONE_OPTIONS = [
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST, UTC+5:30)' },
  { value: 'America/New_York', label: 'America/New_York (EST/EDT)' },
  { value: 'America/Chicago', label: 'America/Chicago (CST/CDT)' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles (PST/PDT)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST)' },
  { value: 'Europe/Berlin', label: 'Europe/Berlin (CET/CEST)' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (SGT, UTC+8)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (GST, UTC+4)' },
  { value: 'Australia/Sydney', label: 'Australia/Sydney (AEST/AEDT)' },
  { value: 'UTC', label: 'UTC' },
] as const;

export default function RegisterPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [orgName, setOrgName] = useState('');
  const [orgLocation, setOrgLocation] = useState('');
  const [orgCurrency, setOrgCurrency] = useState<'INR' | 'USD' | 'EUR' | 'GBP'>('INR');
  const [orgTimezone, setOrgTimezone] = useState('Asia/Kolkata');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    const cur = CURRENCY_OPTIONS.find((c) => c.value === orgCurrency) || CURRENCY_OPTIONS[0];
    const parsed = registerSchema.safeParse({
      name,
      email,
      password,
      orgName,
      orgLocation: orgLocation || 'Remote',
      orgTimezone,
      orgCurrency,
      orgSymbol: cur.symbol,
    });

    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'Please check your input');
      return;
    }

    setLoading(true);
    try {
      const data = await apiFetch<{
        organization: { id: string; name: string };
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });

      qc.clear();
      showToast(`Created workspace ${data.organization.name}`);
      router.push(`/org/${data.organization.id}/dashboard`);
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-lg space-y-5">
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
            Create Your Organization
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Launch a multi-org NexusHR workspace in seconds
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700"
            >
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="reg-name" className="block font-semibold text-slate-700 mb-1">
                  Your Full Name *
                </label>
                <input id="reg-name" name="name" autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Rohan Mehta…"
                  className="w-full px-3 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                />
              </div>
              <div>
                <label htmlFor="reg-email" className="block font-semibold text-slate-700 mb-1">
                  Work Email *
                </label>
                <input id="reg-email" name="email" autoComplete="email" spellCheck={false}
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="rohan@company.com"
                  className="w-full px-3 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                />
              </div>
            </div>

            <div>
              <label htmlFor="reg-password" className="block font-semibold text-slate-700 mb-1">
                Password * (8+ chars, upper, lower, number)
              </label>
              <div className="relative">
                <input id="reg-password" name="password" autoComplete="new-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters…"
                  className="w-full pl-3 pr-10 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <EyeOff aria-hidden="true" className="w-4 h-4" />
                  ) : (
                    <Eye aria-hidden="true" className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="reg-org" className="block font-semibold text-slate-700 mb-1">
                  Organization Name *
                </label>
                <input id="reg-org" name="orgName" autoComplete="organization"
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="e.g. Apex Tech Pvt Ltd…"
                  className="w-full px-3 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                />
              </div>
              <div>
                <label htmlFor="reg-location" className="block font-semibold text-slate-700 mb-1">
                  Location
                </label>
                <input id="reg-location" name="orgLocation" autoComplete="off"
                  value={orgLocation}
                  onChange={(e) => setOrgLocation(e.target.value)}
                  placeholder="e.g. Bengaluru, IN…"
                  className="w-full px-3 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                />
              </div>
              <div>
                <label htmlFor="reg-currency" className="block font-semibold text-slate-700 mb-1">
                  Payroll Currency
                </label>
                <select id="reg-currency" name="orgCurrency"
                  value={orgCurrency}
                  onChange={(e) => {
                    const val = e.target.value as 'INR' | 'USD' | 'EUR' | 'GBP';
                    setOrgCurrency(val);
                    const found = CURRENCY_OPTIONS.find((c) => c.value === val);
                    if (found) setOrgTimezone(found.tz);
                  }}
                  className="w-full px-3 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="reg-timezone" className="block font-semibold text-slate-700 mb-1">
                  Timezone
                </label>
                <select id="reg-timezone" name="orgTimezone"
                  value={orgTimezone}
                  onChange={(e) => setOrgTimezone(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  {TIMEZONE_OPTIONS.map((tz) => (
                    <option key={tz.value} value={tz.value}>
                      {tz.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition shadow-sm"
            >
              <Building2 aria-hidden="true" className="w-4 h-4" />
              {loading ? 'Creating workspace…' : 'Create Organization & Sign In'}
            </button>
          </form>

          <div className="pt-2 border-t border-slate-100 text-center text-xs text-slate-500">
            Already have an account?{' '}
            <Link href="/login" className="font-semibold text-indigo-600 hover:underline">
              Sign in
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
