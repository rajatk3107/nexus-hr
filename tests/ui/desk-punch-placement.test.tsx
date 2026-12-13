// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Providers } from '@/components/Providers';
import { OrgProvider } from '@/components/layout/OrgContext';
import PunchDeskPage from '@/app/org/[orgId]/desk/page';
import { DeskPunchPanel, type DeskRosterItem } from '@/components/drawers/DeskPunchPanel';
import { EmployeeOverviewDrawer } from '@/components/drawers/EmployeeOverviewDrawer';
import type { OrgSummary } from '@/hooks/useAuth';

const baseOrg: OrgSummary = {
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
};

const aarav: DeskRosterItem = {
  id: 'emp1',
  code: 'APX-101',
  name: 'Aarav Sharma',
  department: 'Engineering',
  avatarInitials: 'AS',
  avatarColor: 'bg-indigo-100',
  status: 'out',
  todayPunchCount: 0,
  activeSessionStart: null,
  lastBreakReason: null,
  todaySessions: [],
};

function mockFetch() {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const data = String(url).endsWith('/desk/roster')
        ? {
            todayKey: '2026-12-13',
            organization: { id: 'org1', name: 'Apex Tech', location: 'x', timezone: 'Asia/Kolkata' },
            roster: [aarav],
            recentActivity: [],
          }
        : {};
      return new Response(JSON.stringify({ data }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    })
  );
  return calls;
}

function renderDesk(org: OrgSummary) {
  return render(
    <Providers>
      <OrgProvider
        value={{
          user: { id: 'u1', name: 'Desk Op', email: 'desk@apextech.in' },
          membership: { id: 'm1', orgId: 'org1', role: 'PUNCH_OPERATOR', isPrimaryAdmin: false, employeeProfile: null, organization: org } as never,
          org,
          memberships: [],
          openCreateOrgModal: () => {},
          switchOrg: () => {},
        }}
      >
        <PunchDeskPage />
      </OrgProvider>
    </Providers>
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('punch desk placement', () => {
  it('BESIDE_NAME shows a punch button in each row', async () => {
    mockFetch();
    renderDesk({ ...baseOrg, punchButtonPlacement: 'BESIDE_NAME' });
    const row = await screen.findByTestId('desk-emp-APX-101');
    expect(within(row).getByRole('button', { name: /punch in/i })).toBeTruthy();
  });

  it('defaults to BESIDE_NAME when the setting is missing', async () => {
    mockFetch();
    renderDesk(baseOrg);
    const row = await screen.findByTestId('desk-emp-APX-101');
    expect(within(row).getByRole('button', { name: /punch in/i })).toBeTruthy();
  });

  it('INSIDE_EMPLOYEE hides row buttons; opening a person shows the panel and punches in', async () => {
    const calls = mockFetch();
    const user = userEvent.setup();
    renderDesk({ ...baseOrg, punchButtonPlacement: 'INSIDE_EMPLOYEE' });
    const row = await screen.findByTestId('desk-emp-APX-101');
    expect(within(row).queryByRole('button', { name: /punch (in|out)/i })).toBeNull();

    await user.click(within(row).getByText('Aarav Sharma'));
    const panel = await screen.findByRole('dialog');
    await user.click(within(panel).getByRole('button', { name: /^punch in$/i }));
    await waitFor(() =>
      expect(calls.some((c) => c.url.endsWith('/desk/punch-in'))).toBe(true)
    );
    const call = calls.find((c) => c.url.endsWith('/desk/punch-in'))!;
    expect(JSON.parse(String(call.init?.body))).toEqual({ employeeId: 'emp1' });
  });
});

describe('DeskPunchPanel', () => {
  it('shows only name, code, department, status, punches and one button; no money', () => {
    render(
      <Providers>
        <DeskPunchPanel
          employee={{
            ...aarav,
            status: 'break',
            lastBreakReason: 'Lunch Break',
            todaySessions: [
              { inAt: '2026-12-13T04:00:00.000Z', outAt: '2026-12-13T07:00:00.000Z', breakReason: 'Lunch Break' },
            ],
          }}
          timezone="Asia/Kolkata"
          onClose={() => {}}
          onPunchIn={() => {}}
          onPunchOut={() => {}}
          pending={false}
        />
      </Providers>
    );
    const panel = screen.getByRole('dialog');
    expect(within(panel).getByText('Aarav Sharma')).toBeTruthy();
    expect(within(panel).getByText(/APX-101/)).toBeTruthy();
    expect(within(panel).getByText(/Engineering/)).toBeTruthy();
    expect(within(panel).getAllByText(/Lunch Break/).length).toBeGreaterThan(0);
    expect(within(panel).getAllByRole('button', { name: /punch/i })).toHaveLength(1);
    expect(panel.textContent).not.toContain('₹');
    expect(panel.textContent).not.toMatch(/revenue/i);
  });
});

describe('EmployeeOverviewDrawer punch button', () => {
  function drawerFetch(status: 'out' | 'working') {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, init });
        const data = String(url).includes('/employees/emp1')
          ? {
              employee: {
                id: 'emp1', code: 'APX-101', name: 'Aarav Sharma', roleTitle: 'Engineer',
                department: 'Eng', avatarInitials: 'AS', avatarColor: 'bg-indigo-100',
                isActive: true, dailyTargetHours: 8, monthlyTargetHours: 176,
                salary: { taxRegime: 'New', earnings: [], deductions: [] },
                kyc: null,
                computedSalary: { net: 0, gross: 0, totalDeductions: 0, effectiveTaxRate: 0 },
              },
              live: { status, workedTodaySec: 0, breakTodaySec: 0, lastBreakReason: null, sessions: [] },
              month: '2026-12',
              monthMetrics: { daysPresentMonth: 0, daysAbsentMonth: 0, priorMonthWorkedSec: 0, priorMonthBreakSec: 0, monthWorkedSec: 0, monthBreakSec: 0 },
              dailyLogs: [],
            }
          : {};
        return new Response(JSON.stringify({ data }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      })
    );
    return calls;
  }

  function renderDrawer(role: 'HR_ADMIN' | 'EMPLOYEE') {
    return render(
      <Providers>
        <EmployeeOverviewDrawer
          employeeId="emp1"
          org={baseOrg}
          userRole={role}
          onClose={() => {}}
          onEditSalary={() => {}}
          onResolveMissing={() => {}}
        />
      </Providers>
    );
  }

  it('punches in through the desk endpoint for roles that can punch others', async () => {
    const calls = drawerFetch('out');
    const user = userEvent.setup();
    renderDrawer('HR_ADMIN');
    await user.click(await screen.findByRole('button', { name: /punch in/i }));
    await waitFor(() =>
      expect(calls.some((c) => c.url.endsWith('/desk/punch-in'))).toBe(true)
    );
  });

  it('shows no punch button for roles without punchOthers', async () => {
    drawerFetch('out');
    renderDrawer('EMPLOYEE');
    await screen.findByText('Aarav Sharma');
    expect(screen.queryByRole('button', { name: /punch (in|out)/i })).toBeNull();
  });
});
