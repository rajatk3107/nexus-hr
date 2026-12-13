// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { Providers } from '@/components/Providers';
import { OrgProvider } from '@/components/layout/OrgContext';
import PeoplePage from '@/app/org/[orgId]/people/page';
import type { AuthMembership, OrgSummary } from '@/hooks/useAuth';

const org = {
  id: 'org1',
  name: 'Apex Tech',
  slug: 'apex',
  location: 'Bengaluru',
  timezone: 'Asia/Kolkata',
  currency: 'INR',
  symbol: '₹',
  dailyTargetHours: 8,
  monthlyTargetHours: 176,
  workingDaysPerMonth: 22,
} as OrgSummary;

function row(id: string, name: string, manager: unknown) {
  return {
    id,
    code: id,
    name,
    email: `${id}@x.in`,
    roleTitle: 'Engineer',
    department: 'Eng',
    dailyTargetHours: 8,
    monthlyTargetHours: 176,
    avatarInitials: 'XX',
    avatarColor: 'bg-slate-100',
    isActive: true,
    manager,
    salary: { taxRegime: 'x', earnings: [], deductions: [] },
    computedSalary: { gross: 0, net: 0, totalDeductions: 0, effectiveTaxRate: 0 },
    live: { status: 'out', lastBreakReason: null, todayPunchCount: 0, sessions: [] },
    monthMetrics: {
      daysPresentMonth: 0,
      daysAbsentMonth: 0,
      priorMonthWorkedSec: 0,
      priorMonthBreakSec: 0,
      monthWorkedSec: 0,
      monthBreakSec: 0,
      hasMissingPunch: false,
    },
  };
}

function renderPage(role: AuthMembership['role']) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      new Response(
        JSON.stringify({
          data: {
            employees: [
              row('a1', 'Aarav Sharma', { userId: 'm1', name: 'Arjun Rao', active: false }),
              row('b2', 'Priya Nair', null),
              row('c3', 'Kabir Khan', { userId: 'm2', name: 'Sunita Das', active: true }),
            ],
          },
          error: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    )
  );
  render(
    <Providers>
      <OrgProvider
        value={{
          user: { id: 'u', name: 'U', email: 'u@x.in' },
          membership: { orgId: 'org1', role } as AuthMembership,
          org,
          memberships: [],
          openCreateOrgModal: () => {},
          switchOrg: () => {},
        }}
      >
        <PeoplePage />
      </OrgProvider>
    </Providers>
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('People page manager column', () => {
  it('shows manager state for admins', async () => {
    renderPage('HR_ADMIN');
    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row');
    const find = (n: string) => rows.find((r) => r.textContent?.includes(n))!;
    expect(within(find('Aarav')).getByText('No active manager')).toBeInTheDocument();
    expect(within(find('Priya')).getByText('No manager')).toBeInTheDocument();
    expect(within(find('Kabir')).getByText('Sunita Das')).toBeInTheDocument();
    expect(screen.getByLabelText('Filter by manager')).toBeInTheDocument();
  });

  it('hides the manager column for managers', async () => {
    renderPage('MANAGER');
    const table = await screen.findByRole('table');
    expect(within(table).queryByText('Manager')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Filter by manager')).not.toBeInTheDocument();
    expect(screen.queryByText('No active manager')).not.toBeInTheDocument();
  });
});
