'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import Link, { useLinkStatus } from 'next/link';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Building2,
  CalendarClock,
  Clock,
  Fingerprint,
  Loader2,
  Lock,
  LogOut,
  Menu,
  Plus,
  Receipt,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  getDefaultRouteForMembership,
  useAuthMe,
  useLogout,
  type AuthMembership,
} from '@/hooks/useAuth';
import { RoleBadge } from '@/components/ui/BadgesAndModal';
import { PageShimmerSkeleton } from '@/components/ui/Skeleton';
import { CreateOrgModal } from '@/components/modals/CreateOrgModal';
import { OrgProvider } from './OrgContext';
import { usePendingNavigation } from '@/hooks/usePendingNavigation';
import { cn } from '@/lib/utils';
import { can } from '@/lib/permissions';

function LinkPendingSpinner() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <Loader2
      aria-hidden="true"
      className="w-3.5 h-3.5 animate-spin text-indigo-600 ml-auto shrink-0"
    />
  );
}

interface NavItem {
  id: string;
  href: string;
  label: string;
  desc: string;
  short: string;
  icon: React.ComponentType<{ className?: string }>;
}

export function getNavForRole(
  orgId: string,
  role: AuthMembership['role'],
  pathname: string
): { items: NavItem[]; mode: 'admin' | 'employee' | 'desk' } {
  const isMePath = pathname.startsWith(`/org/${orgId}/me`);
  const isDeskPath = pathname.startsWith(`/org/${orgId}/desk`);

  if (role === 'PUNCH_OPERATOR') {
    return {
      mode: 'desk',
      items: [
        {
          id: 'desk',
          href: `/org/${orgId}/desk`,
          label: 'Time Clock Kiosk',
          desc: 'Clock staff in or out',
          short: 'Clock',
          icon: Fingerprint,
        },
      ],
    };
  }

  if (role === 'EMPLOYEE' || isMePath) {
    return {
      mode: 'employee',
      items: [
        {
          id: 'emp-punch',
          href: `/org/${orgId}/me/punch`,
          label: 'Clock In / Out',
          desc: 'Start or end work',
          short: 'Clock',
          icon: Fingerprint,
        },
        {
          id: 'emp-logs',
          href: `/org/${orgId}/me/logs`,
          label: 'My Work Days',
          desc: 'Daily hours log',
          short: 'Days',
          icon: CalendarClock,
        },
        {
          id: 'emp-salary',
          href: `/org/${orgId}/me/salary`,
          label: 'My Pay & Slip',
          desc: 'Salary & PDF slip',
          short: 'Pay',
          icon: Receipt,
        },
      ],
    };
  }

  if (role === 'SUPER_ADMIN' && isDeskPath) {
    return {
      mode: 'desk',
      items: [
        {
          id: 'dashboard',
          href: `/org/${orgId}/dashboard`,
          label: "Today's Overview",
          desc: 'Who is in now',
          short: 'Today',
          icon: Activity,
        },
        {
          id: 'desk',
          href: `/org/${orgId}/desk`,
          label: 'Time Clock Kiosk',
          desc: 'Clock staff in/out',
          short: 'Clock',
          icon: Fingerprint,
        },
      ],
    };
  }

  const adminItems: NavItem[] = [
    {
      id: 'dashboard',
      href: `/org/${orgId}/dashboard`,
      label: "Today's Overview",
      desc: 'Who is in now',
      short: 'Today',
      icon: Activity,
    },
    {
      id: 'people',
      href: `/org/${orgId}/people`,
      label: 'Team & Docs',
      desc: 'Staff list & KYC',
      short: 'Team',
      icon: Users,
    },
    {
      id: 'attendance',
      href: `/org/${orgId}/attendance`,
      label: 'Attendance & Sales',
      desc: 'Daily & monthly hours',
      short: 'Hours',
      icon: Clock,
    },
    {
      id: 'payroll',
      href: `/org/${orgId}/payroll`,
      label: 'Pay & Payslips',
      desc: 'Calculate salary & PDF',
      short: 'Pay',
      icon: Wallet,
    },
  ];

  if (role === 'MANAGER') {
    // Managers only see the people they manage: no payroll or company settings.
    return {
      mode: 'admin',
      items: [
        ...adminItems.filter((i) => i.id !== 'payroll'),
        {
          id: 'desk',
          href: `/org/${orgId}/desk`,
          label: 'Time Clock Kiosk',
          desc: 'Clock staff in/out',
          short: 'Clock',
          icon: Fingerprint,
        },
      ],
    };
  }

  if (can(role, 'punchOthers')) {
    adminItems.push({
      id: 'desk',
      href: `/org/${orgId}/desk`,
      label: 'Time Clock Kiosk',
      desc: 'Clock staff in/out',
      short: 'Clock',
      icon: Fingerprint,
    });
  }

  if (role === 'SUPER_ADMIN') {
    adminItems.push({
      id: 'orgs',
      href: `/org/${orgId}/orgs`,
      label: 'Company Settings',
      desc: 'Hours, team logins',
      short: 'Settings',
      icon: Building2,
    });
  }

  return { mode: 'admin', items: adminItems };
}

function getPageHeaderMeta(
  pathname: string,
  orgName: string,
  orgDaily: number,
  orgMonthly: number,
  currency: string,
  userName: string
) {
  if (pathname.endsWith('/dashboard')) {
    return {
      title: "Today's Overview",
      subtitle: `${orgName} · ${orgDaily}h normal day (${orgMonthly}h/month)`,
    };
  }
  if (pathname.endsWith('/people')) {
    return {
      title: 'Team & Docs',
      subtitle: `Everyone at ${orgName} — profiles, managers, pay & ID cards`,
    };
  }
  if (/\/people\/[^/]+$/.test(pathname)) {
    return {
      title: 'Team Member Details',
      subtitle: `Hours, breaks, sales, monthly pay & ID cards`,
    };
  }
  if (pathname.endsWith('/attendance') || pathname.endsWith('/history')) {
    return {
      title: 'Attendance & Sales',
      subtitle: `Check any single day, log sales, or review full monthly totals`,
    };
  }
  if (pathname.endsWith('/payroll')) {
    return {
      title: 'Pay & Payslips',
      subtitle: `Calculate monthly pay, include extra hours & download PDF slips (${currency})`,
    };
  }
  if (pathname.endsWith('/orgs')) {
    return {
      title: 'Company Settings',
      subtitle: `Working hours, team logins, front desk options & companies`,
    };
  }
  if (pathname.endsWith('/me/punch')) {
    return {
      title: 'Clock In / Out',
      subtitle: `${userName} · ${orgName}`,
    };
  }
  if (pathname.endsWith('/me/logs')) {
    return {
      title: 'My Work Days',
      subtitle: `Normal day ${orgDaily}h · Monthly goal ${orgMonthly}h`,
    };
  }
  if (pathname.endsWith('/me/salary')) {
    return {
      title: 'My Pay & Slip',
      subtitle: `${orgName} · ${currency}`,
    };
  }
  if (pathname.endsWith('/desk')) {
    return {
      title: 'Time Clock Kiosk',
      subtitle: `${orgName} · Today-Only Front Desk Station`,
    };
  }
  return { title: 'NexusHR', subtitle: orgName };
}

const DESKTOP_QUERY = '(min-width: 1024px)';

function subscribeDesktop(onChange: () => void) {
  const mql = window.matchMedia(DESKTOP_QUERY);
  mql.addEventListener('change', onChange);
  return () => mql.removeEventListener('change', onChange);
}

/** True on lg+ screens, where the sidebar is always visible. */
function useIsDesktop() {
  return useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => true
  );
}

/**
 * Where a member must be sent if they're on a page their role can't use,
 * or null if the current page is fine. Computed during render so restricted
 * pages never mount (and never fire API calls that 403).
 */
function getRoleRedirect(
  membership: AuthMembership,
  orgId: string,
  pathname: string
): string | null {
  const isDeskPath = pathname.startsWith(`/org/${orgId}/desk`);
  const isMePath = pathname.startsWith(`/org/${orgId}/me`);
  const isOrgsPath = pathname.startsWith(`/org/${orgId}/orgs`);
  switch (membership.role) {
    case 'PUNCH_OPERATOR':
      return isDeskPath ? null : `/org/${orgId}/desk`;
    case 'EMPLOYEE':
      return isMePath ? null : `/org/${orgId}/me/punch`;
    case 'MANAGER':
      return isOrgsPath || pathname.startsWith(`/org/${orgId}/payroll`)
        ? getDefaultRouteForMembership(membership)
        : null;
    case 'HR_ADMIN':
    case 'PAYROLL_ADMIN':
      return isOrgsPath ? getDefaultRouteForMembership(membership) : null;
    default:
      return null;
  }
}

function FullScreenStatus({ message }: { message: string }) {
  return (
    <div className="min-h-dvh bg-slate-50 flex items-center justify-center p-4">
      <div className="flex flex-col items-center gap-3" role="status">
        <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex items-center justify-center p-2 animate-pulse motion-reduce:animate-none">
          <Image
            src="/nexus-hr.svg"
            alt=""
            width={36}
            height={36}
            unoptimized
            className="w-full h-full object-contain"
          />
        </div>
        <p className="text-xs font-medium text-slate-500">{message}</p>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const params = useParams<{ orgId: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const logout = useLogout();

  const { data: me, isLoading, isError } = useAuthMe();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [createOrgOpen, setCreateOrgOpen] = useState(false);
  const nav = usePendingNavigation(pathname);
  const isTabNavigating = nav.isNavigating;
  const isDesktop = useIsDesktop();

  const orgId = params?.orgId;
  const currentMembership = me?.memberships.find((m) => m.orgId === orgId);

  let redirectTo: string | null = null;
  if (!isLoading) {
    if (isError || !me) redirectTo = '/login';
    else if (!currentMembership)
      redirectTo =
        me.memberships.length > 0
          ? getDefaultRouteForMembership(me.memberships[0])
          : '/login';
    else if (orgId) redirectTo = getRoleRedirect(currentMembership, orgId, pathname);
  }

  useEffect(() => {
    if (redirectTo && redirectTo !== pathname) router.replace(redirectTo);
  }, [redirectTo, pathname, router]);

  // Close the mobile drawer with Escape.
  useEffect(() => {
    if (!drawerOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setDrawerOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  if (isLoading) {
    return <FullScreenStatus message="Loading NexusHR workspace…" />;
  }

  if (!me || !currentMembership || redirectTo) {
    return <FullScreenStatus message="Checking your organization access…" />;
  }

  const role = currentMembership.role;
  const org = currentMembership.organization;

  const isRestrictedDesk = role === 'PUNCH_OPERATOR';
  const canSwitchOrgs = !isRestrictedDesk && role !== 'EMPLOYEE';
  const canCreateOrg = can(role, 'manageMembers');
  const { items: navItems, mode } = getNavForRole(org.id, role, pathname);
  const headerMeta = getPageHeaderMeta(
    pathname,
    org.name,
    org.dailyTargetHours,
    org.monthlyTargetHours,
    org.currency,
    me.user.name
  );

  function switchOrg(newOrgId: string) {
    const target = me?.memberships.find((m) => m.orgId === newOrgId);
    if (!target) return;
    const dest = getDefaultRouteForMembership(target);
    nav.start(dest);
    router.push(dest);
  }

  async function handleLogout() {
    await logout();
    router.push('/login');
  }

  const userInitials = me.user.name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return (
    <OrgProvider
      value={{
        user: me.user,
        membership: currentMembership,
        org,
        memberships: me.memberships,
        openCreateOrgModal: () => setCreateOrgOpen(true),
        switchOrg,
      }}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[90] focus:px-4 focus:py-2 focus:rounded-xl focus:bg-indigo-600 focus:text-white focus:text-xs focus:font-semibold"
      >
        Skip to content
      </a>
      <div className="h-dvh w-full bg-[#F6F7F9] flex overflow-hidden">
        {/* Mobile/Tablet Drawer Backdrop (Escape also closes the drawer) */}
        {drawerOpen && (
          <div
            aria-hidden="true"
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px] z-30 lg:hidden"
            onClick={() => setDrawerOpen(false)}
          />
        )}

        {/* Sidebar (persistent 260px on lg+, slide-out drawer below lg) */}
        <aside
          id="app-sidebar"
          aria-label="Sidebar"
          // Off-screen on mobile when closed: keep it out of the tab order
          inert={!isDesktop && !drawerOpen}
          className={cn(
            'fixed lg:static inset-y-0 left-0 z-40 w-[260px] shrink-0 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200',
            drawerOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0'
          )}
        >
          {/* Brand */}
          <div className="h-16 px-5 flex items-center justify-between border-b border-slate-100 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-50/70 border border-indigo-100 flex items-center justify-center p-1.5 shadow-xs shrink-0">
                <Image
                  src="/nexus-hr.svg"
                  alt="NexusHR"
                  width={28}
                  height={28}
                  unoptimized
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <div className="font-bold text-slate-900 text-sm leading-tight">
                  NexusHR
                </div>
                <div className="text-[11px] text-slate-400 leading-tight">
                  Workforce OS
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Organization Context (Switcher for Admin, Locked Badge for Punch Desk) */}
          <div className="p-3.5 border-b border-slate-100">
            <label className="block text-[11px] font-semibold text-slate-500 mb-1.5 px-1">
              Company
            </label>
            {isRestrictedDesk ? (
              <div className="space-y-2">
                <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 truncate">
                  {org.name}
                </div>
                <div className="px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>Restricted Role: Punch In / Out Only</span>
                </div>
              </div>
            ) : canSwitchOrgs ? (
              <>
                <select
                  aria-label="Organization switcher"
                  value={org.id}
                  onChange={(e) => switchOrg(e.target.value)}
                  className="w-full min-h-[40px] text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  {me.memberships
                    .filter((m) => m.role !== 'PUNCH_OPERATOR')
                    .map((m) => (
                      <option key={m.orgId} value={m.orgId}>
                        {m.organization.name} ({m.organization.currency})
                      </option>
                    ))}
                </select>
                {canCreateOrg && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      setCreateOrgOpen(true);
                    }}
                    className="mt-2 w-full text-xs font-semibold text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-xl py-2 px-2 flex items-center justify-center gap-1.5 transition border border-dashed border-indigo-200"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Another Company
                  </button>
                )}
              </>
            ) : (
              <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 truncate">
                {org.name} ({org.currency})
              </div>
            )}
          </div>

          {/* Navigation Links */}
          <nav className="flex-1 overflow-y-auto p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active =
                pathname === item.href ||
                (item.id === 'people' && pathname.startsWith(`/org/${org.id}/people/`)) ||
                (item.id === 'attendance' && pathname.startsWith(`/org/${org.id}/history`));
              const pendingTarget = nav.pendingHref === item.href;
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={() => {
                    setDrawerOpen(false);
                    nav.start(item.href);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'w-full flex items-start gap-3 px-3 py-2.5 rounded-xl transition',
                    active || pendingTarget
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                  )}
                >
                  <Icon
                    className={cn(
                      'w-4 h-4 mt-0.5 shrink-0',
                      active || pendingTarget ? 'text-indigo-600' : 'text-slate-400'
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <div className={cn('text-sm leading-tight', active || pendingTarget ? 'font-bold' : 'font-semibold')}>
                      {item.label}
                    </div>
                    <div className="text-[11px] text-slate-500 leading-tight mt-0.5">
                      {item.desc}
                    </div>
                  </div>
                  {pendingTarget ? (
                    <Loader2
                      aria-hidden="true"
                      className="w-3.5 h-3.5 animate-spin text-indigo-600 ml-auto mt-1 shrink-0"
                    />
                  ) : (
                    <LinkPendingSpinner />
                  )}
                </Link>
              );
            })}

            {mode === 'admin' && (
              <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] text-slate-600 leading-relaxed">
                <strong className="text-slate-900">Tip:</strong> Click any person&apos;s name anywhere to see their hours, sales, pay &amp; ID cards.
              </div>
            )}
          </nav>

          {/* Active Role Footer + Logout */}
          <div className="p-3.5 border-t border-slate-100 bg-slate-50/70 space-y-2.5 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
                {userInitials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-slate-900 truncate">
                  {me.user.name}
                </div>
                <div className="mt-0.5">
                  <RoleBadge role={role} />
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 transition"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </aside>

        {/* Main Column */}
        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden relative">
          {/* Top Navigation Progress Bar */}
          {isTabNavigating && (
            <div
              aria-hidden="true"
              className="absolute top-0 left-0 right-0 h-0.5 bg-indigo-100 overflow-hidden z-30"
            >
              <div className="h-full w-1/2 bg-indigo-600 nav-progress-bar" />
            </div>
          )}

          {/* Top Header */}
          <header className="min-h-[58px] lg:h-16 px-3.5 lg:px-6 py-2.5 lg:py-0 bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="lg:hidden p-2 -ml-1 rounded-lg text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                aria-label="Open menu"
                aria-expanded={drawerOpen}
                aria-controls="app-sidebar"
              >
                <Menu aria-hidden="true" className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                  {headerMeta.title}
                </h1>
                <p className="text-xs text-slate-500 truncate">
                  {headerMeta.subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* If user has an employee profile AND admin role, allow quick view switch */}
              {!isRestrictedDesk &&
                role !== 'EMPLOYEE' &&
                currentMembership.employeeProfile && (
                  <div className="inline-flex items-center bg-slate-100 p-1 rounded-lg border border-slate-200">
                    <Link
                      href={getDefaultRouteForMembership(currentMembership)}
                      className={cn(
                        'px-2.5 py-1 rounded-md text-xs font-semibold transition flex items-center gap-1.5',
                        mode === 'admin'
                          ? 'bg-white text-indigo-700 shadow-sm'
                          : 'text-slate-500 hover:text-slate-800'
                      )}
                    >
                      <span>Admin</span>
                    </Link>
                    <Link
                      href={`/org/${org.id}/me/punch`}
                      className={cn(
                        'px-2.5 py-1 rounded-md text-xs font-semibold transition flex items-center gap-1.5',
                        mode === 'employee'
                          ? 'bg-white text-indigo-700 shadow-sm'
                          : 'text-slate-500 hover:text-slate-800'
                      )}
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">My Portal</span>
                    </Link>
                  </div>
                )}

              {isRestrictedDesk && (
                <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                  <Lock className="w-3 h-3" /> Restricted Desk
                </span>
              )}
            </div>
          </header>

          {/* Main Scrollable Canvas */}
          <main
            id="main-content"
            tabIndex={-1}
            aria-busy={isTabNavigating}
            className={cn(
              'flex-1 overflow-y-auto overflow-x-hidden p-3.5 sm:p-5 lg:p-6 focus:outline-none',
              !isRestrictedDesk
                ? 'pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-6'
                : 'pb-6'
            )}
          >
            {isTabNavigating ? <PageShimmerSkeleton /> : children}
          </main>

          {/* Mobile Bottom Navigation (Hidden for PUNCH_OPERATOR!) */}
          {!isRestrictedDesk && (
            <nav
              aria-label="Mobile navigation"
              className="md:hidden fixed bottom-0 left-0 right-0 min-h-[68px] bg-white/95 backdrop-blur-md border-t border-slate-200 z-20 px-1.5 pt-1.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))] flex justify-around items-center"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                const pendingTarget = nav.pendingHref === item.href;
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => nav.start(item.href)}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex-1 flex flex-col items-center justify-center gap-1 py-1 rounded-lg transition',
                      active || pendingTarget
                        ? 'text-indigo-600 font-semibold'
                        : 'text-slate-400'
                    )}
                  >
                    {pendingTarget ? (
                      <Loader2 aria-hidden="true" className="w-5 h-5 animate-spin motion-reduce:animate-none" />
                    ) : (
                      <Icon aria-hidden="true" className="w-5 h-5" />
                    )}
                    <span className="text-[10px] leading-none">
                      {item.short}
                    </span>
                  </Link>
                );
              })}
            </nav>
          )}
        </div>

        {/* Create Organization Modal */}
        <CreateOrgModal
          key={createOrgOpen ? 'open' : 'closed'}
          open={createOrgOpen}
          onClose={() => setCreateOrgOpen(false)}
          onCreated={async (newOrgId) => {
            await qc.invalidateQueries({ queryKey: ['auth', 'me'] });
            router.push(`/org/${newOrgId}/dashboard`);
          }}
        />
      </div>
    </OrgProvider>
  );
}
