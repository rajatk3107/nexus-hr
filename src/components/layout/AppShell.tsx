'use client';

import React, { useEffect, useState } from 'react';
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
  ShieldAlert,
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
import { cn } from '@/lib/utils';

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
  short: string;
  icon: React.ComponentType<{ className?: string }>;
}

function getNavForRole(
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
          label: 'Punch Desk',
          short: 'Desk',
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
          label: 'Punch In / Out',
          short: 'Punch',
          icon: Fingerprint,
        },
        {
          id: 'emp-logs',
          href: `/org/${orgId}/me/logs`,
          label: 'My Hours & Logs',
          short: 'Hours',
          icon: CalendarClock,
        },
        {
          id: 'emp-salary',
          href: `/org/${orgId}/me/salary`,
          label: 'My Salary & Tax',
          short: 'Salary',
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
          label: 'Live Floor',
          short: 'Home',
          icon: Activity,
        },
        {
          id: 'desk',
          href: `/org/${orgId}/desk`,
          label: 'Punch Desk',
          short: 'Desk',
          icon: Fingerprint,
        },
      ],
    };
  }

  const adminItems: NavItem[] = [
    {
      id: 'dashboard',
      href: `/org/${orgId}/dashboard`,
      label: 'Live Floor',
      short: 'Home',
      icon: Activity,
    },
    {
      id: 'people',
      href: `/org/${orgId}/people`,
      label: 'Employees',
      short: 'People',
      icon: Users,
    },
    {
      id: 'attendance',
      href: `/org/${orgId}/attendance`,
      label: 'Attendance',
      short: 'Hours',
      icon: Clock,
    },
    {
      id: 'payroll',
      href: `/org/${orgId}/payroll`,
      label: 'Salary & Tax',
      short: 'Payroll',
      icon: Wallet,
    },
  ];

  if (role === 'SUPER_ADMIN') {
    adminItems.push({
      id: 'orgs',
      href: `/org/${orgId}/orgs`,
      label: 'Orgs & Admins',
      short: 'Orgs',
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
      title: 'Live Floor & Overview',
      subtitle: `${orgName} · Target ${orgDaily}h/day (${orgMonthly}h/mo)`,
    };
  }
  if (pathname.endsWith('/people')) {
    return {
      title: 'Employee Directory',
      subtitle: `Manage workforce, live status & salary structures in ${orgName}`,
    };
  }
  if (pathname.endsWith('/attendance')) {
    return {
      title: 'Attendance & Availability',
      subtitle: `Worked vs Target, Unavailable/Break hours & Missing Punch corrections`,
    };
  }
  if (pathname.endsWith('/payroll')) {
    return {
      title: 'Salary Structures & Taxation',
      subtitle: `Custom earnings, tax regimes, PDF payslips & monthly net (${currency})`,
    };
  }
  if (pathname.endsWith('/orgs')) {
    return {
      title: 'Organizations & Admins',
      subtitle: `Manage workspaces, Admins, Punch Operators & hour policies`,
    };
  }
  if (pathname.endsWith('/me/punch')) {
    return {
      title: 'Employee Punch Portal',
      subtitle: `${userName} · ${orgName}`,
    };
  }
  if (pathname.endsWith('/me/logs')) {
    return {
      title: 'My Hours & Availability',
      subtitle: `Monthly target ${orgMonthly}h · Daily ${orgDaily}h`,
    };
  }
  if (pathname.endsWith('/me/salary')) {
    return {
      title: 'My Salary & Tax Breakdown',
      subtitle: `${orgName} · ${currency}`,
    };
  }
  if (pathname.endsWith('/desk')) {
    return {
      title: 'Punch Desk Kiosk',
      subtitle: `${orgName} · Today-Only Attendance Station`,
    };
  }
  return { title: 'NexusHR', subtitle: orgName };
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
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const isTabNavigating = Boolean(pendingHref && pendingHref !== pathname);

  const orgId = params?.orgId;
  const currentMembership = me?.memberships.find((m) => m.orgId === orgId);

  // Route guard & redirects
  useEffect(() => {
    if (isLoading) return;
    if (isError || !me) {
      router.replace('/login');
      return;
    }
    if (!currentMembership) {
      if (me.memberships.length > 0) {
        router.replace(getDefaultRouteForMembership(me.memberships[0]));
      } else {
        router.replace('/login');
      }
      return;
    }

    const role = currentMembership.role;
    const isDeskPath = pathname.startsWith(`/org/${orgId}/desk`);
    const isMePath = pathname.startsWith(`/org/${orgId}/me`);
    const isOrgsPath = pathname.startsWith(`/org/${orgId}/orgs`);

    if (role === 'PUNCH_OPERATOR' && !isDeskPath) {
      router.replace(`/org/${orgId}/desk`);
      return;
    }
    if (role === 'EMPLOYEE' && !isMePath) {
      router.replace(`/org/${orgId}/me/punch`);
      return;
    }
    if (
      (role === 'HR_ADMIN' || role === 'PAYROLL_ADMIN') &&
      (isOrgsPath || isDeskPath)
    ) {
      router.replace(getDefaultRouteForMembership(currentMembership));
    }
  }, [isLoading, isError, me, currentMembership, orgId, pathname, router]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex items-center justify-center p-2 animate-pulse">
            <Image
              src="/nexus-hr.svg"
              alt="NexusHR"
              width={36}
              height={36}
              unoptimized
              className="w-full h-full object-contain"
            />
          </div>
          <p className="text-xs font-medium text-slate-500">
            Loading NexusHR workspace...
          </p>
        </div>
      </div>
    );
  }

  if (!me || !currentMembership) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-sm w-full text-center space-y-3">
          <ShieldAlert className="w-8 h-8 text-rose-500 mx-auto" />
          <div className="text-sm font-bold text-slate-900">
            Redirecting...
          </div>
          <p className="text-xs text-slate-500">
            Verifying your organization permissions.
          </p>
        </div>
      </div>
    );
  }

  const role = currentMembership.role;
  const org = currentMembership.organization;

  // Hard UI block if PUNCH_OPERATOR navigates to a restricted URL directly
  if (role === 'PUNCH_OPERATOR' && !pathname.startsWith(`/org/${orgId}/desk`)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white border border-rose-200 rounded-2xl p-6 max-w-sm w-full text-center space-y-3">
          <Lock className="w-8 h-8 text-rose-600 mx-auto" />
          <h2 className="text-sm font-bold text-slate-900">
            Access Restricted (403)
          </h2>
          <p className="text-xs text-slate-500">
            Punch Desk Operators can only access the Punch Desk station.
          </p>
          <Link
            href={`/org/${orgId}/desk`}
            className="inline-flex px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold"
          >
            Return to Punch Desk
          </Link>
        </div>
      </div>
    );
  }

  const isRestrictedDesk = role === 'PUNCH_OPERATOR';
  const canSwitchOrgs = !isRestrictedDesk && role !== 'EMPLOYEE';
  const canCreateOrg = role === 'SUPER_ADMIN';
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
    if (dest !== pathname) setPendingHref(dest);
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
      <div className="min-h-screen h-screen w-full bg-slate-50 flex overflow-hidden">
        {/* Mobile/Tablet Drawer Backdrop */}
        {drawerOpen && (
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px] z-30 lg:hidden"
            onClick={() => setDrawerOpen(false)}
          />
        )}

        {/* Sidebar (persistent 260px on lg+, slide-out drawer below lg) */}
        <aside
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
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5 px-1">
              Organization
            </label>
            {isRestrictedDesk ? (
              <div className="space-y-2">
                <div className="px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 truncate">
                  {org.name}
                </div>
                <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800 flex items-center gap-1.5">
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
                  className="w-full text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                    className="mt-2 w-full text-xs font-medium text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg py-1.5 px-2 flex items-center justify-center gap-1.5 transition border border-dashed border-indigo-200"
                  >
                    <Plus className="w-3.5 h-3.5" /> Create New Organization
                  </button>
                )}
              </>
            ) : (
              <div className="px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 truncate">
                {org.name} ({org.currency})
              </div>
            )}
          </div>

          {/* Navigation Links */}
          <nav className="flex-1 overflow-y-auto p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              const pendingTarget = isTabNavigating && pendingHref === item.href;
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={() => {
                    setDrawerOpen(false);
                    if (item.href !== pathname) setPendingHref(item.href);
                  }}
                  className={cn(
                    'w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition',
                    active || pendingTarget
                      ? 'bg-indigo-50 text-indigo-700 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  )}
                >
                  <Icon
                    className={cn(
                      'w-4 h-4',
                      active || pendingTarget ? 'text-indigo-600' : 'text-slate-400'
                    )}
                  />
                  <span>{item.label}</span>
                  {pendingTarget ? (
                    <Loader2
                      aria-hidden="true"
                      className="w-3.5 h-3.5 animate-spin text-indigo-600 ml-auto shrink-0"
                    />
                  ) : (
                    <LinkPendingSpinner />
                  )}
                </Link>
              );
            })}

            {role === 'SUPER_ADMIN' && !isRestrictedDesk && mode === 'admin' && (
              <div className="pt-2 mt-2 border-t border-slate-100">
                <Link
                  href={`/org/${org.id}/desk`}
                  onClick={() => {
                    setDrawerOpen(false);
                    const target = `/org/${org.id}/desk`;
                    if (target !== pathname) setPendingHref(target);
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition"
                >
                  <Fingerprint className="w-4 h-4 text-slate-400" />
                  <span>Open Punch Desk</span>
                  <LinkPendingSpinner />
                </Link>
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
                className="lg:hidden p-2 -ml-1 rounded-lg text-slate-600 hover:bg-slate-100"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                  {headerMeta.title}
                </h1>
                <p className="text-[11px] sm:text-xs text-slate-500 truncate">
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
            className={cn(
              'flex-1 overflow-y-auto overflow-x-hidden p-3.5 sm:p-5 lg:p-6',
              !isRestrictedDesk ? 'pb-24 md:pb-6' : 'pb-6'
            )}
          >
            {isTabNavigating ? <PageShimmerSkeleton /> : children}
          </main>

          {/* Mobile Bottom Navigation (Hidden for PUNCH_OPERATOR!) */}
          {!isRestrictedDesk && (
            <nav
              aria-label="Mobile navigation"
              className="md:hidden fixed bottom-0 left-0 right-0 h-[68px] bg-white/95 backdrop-blur-md border-t border-slate-200 z-20 px-1.5 pb-2 pt-1.5 flex justify-around items-center"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                const pendingTarget =
                  isTabNavigating && pendingHref === item.href;
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => {
                      if (item.href !== pathname) setPendingHref(item.href);
                    }}
                    className={cn(
                      'flex-1 flex flex-col items-center justify-center gap-1 py-1 rounded-lg transition',
                      active || pendingTarget
                        ? 'text-indigo-600 font-semibold'
                        : 'text-slate-400'
                    )}
                  >
                    {pendingTarget ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <Icon className="w-5 h-5" />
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
