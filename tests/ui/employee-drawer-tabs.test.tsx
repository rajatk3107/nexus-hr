// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Providers } from '@/components/Providers';
import { EmployeeOverviewDrawer } from '@/components/drawers/EmployeeOverviewDrawer';
import type { OrgSummary } from '@/hooks/useAuth';
import type { OrgRole } from '@/models/OrganizationMembership';

const org: OrgSummary = {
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

const employeeDetail = {
  employee: {
    id: 'emp1', code: 'APX-101', name: 'Aarav Sharma', email: 'a@x.in', roleTitle: 'Engineer',
    department: 'Eng', avatarInitials: 'AS', avatarColor: 'bg-indigo-100', isActive: true,
    dailyTargetHours: 8, monthlyOffDays: 8, monthlyTargetHours: 176,
    salary: { taxRegime: 'New Regime', earnings: [], deductions: [] },
    kyc: { aadhaarNumber: 'XXXX-XXXX-1234', panNumber: 'ABCDE1234F', aadhaarCard: null, panCard: null },
    computedSalary: { net: 52000, gross: 60000, totalDeductions: 8000, effectiveTaxRate: 13.3 },
  },
  live: { status: 'out', workedTodaySec: 0, breakTodaySec: 0, lastBreakReason: null, sessions: [] },
  month: '2026-12',
  monthMetrics: {
    daysPresentMonth: 9, daysAbsentMonth: 1, priorMonthWorkedSec: 72 * 3600,
    priorMonthBreakSec: 3600, monthWorkedSec: 72 * 3600, monthBreakSec: 3600,
  },
  dailyLogs: [],
};

afterEach(() => vi.unstubAllGlobals());

function renderDrawer(role: OrgRole) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const u = String(url);
      const data = u.endsWith('/employees/emp1')
        ? employeeDetail
        : u.includes('/revenue')
          ? { entries: [], total: 0 }
          : {};
      return new Response(JSON.stringify({ data }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    })
  );
  render(
    <Providers>
      <EmployeeOverviewDrawer
        employeeId="emp1"
        org={org}
        userRole={role}
        onClose={() => {}}
        onEditSalary={() => {}}
        onResolveMissing={() => {}}
      />
    </Providers>
  );
}

describe('employee panel tabs', () => {
  it('shows four tabs for HR and opens on Hours', async () => {
    renderDrawer('HR_ADMIN');
    await screen.findByText('Aarav Sharma');
    const tabs = screen.getAllByRole('tab').map((t) => t.textContent);
    expect(tabs).toEqual(['Hours', 'Revenue', 'Salary', 'ID documents']);
    expect(screen.getByRole('tab', { name: 'Hours' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByLabelText(/pick a day/i)).toBeTruthy();
    expect(screen.getByText('9')).toBeTruthy(); // days present this month
    expect(screen.queryByText(/download pdf payslip/i)).toBeNull();
  });

  it('switching tabs shows only that tab', async () => {
    const user = userEvent.setup();
    renderDrawer('PAYROLL_ADMIN');
    await screen.findByText('Aarav Sharma');
    await user.click(screen.getByRole('tab', { name: 'Salary' }));
    expect(screen.getByText('₹52,000')).toBeTruthy();
    expect(screen.getByRole('button', { name: /download pdf payslip/i })).toBeTruthy();
    expect(screen.queryByLabelText(/pick a day/i)).toBeNull();

    await user.click(screen.getByRole('tab', { name: 'Revenue' }));
    expect(await screen.findByRole('button', { name: /add revenue/i })).toBeTruthy();
    expect(screen.queryByText('₹52,000')).toBeNull();
  });

  it('managers get no ID documents tab', async () => {
    renderDrawer('MANAGER');
    await screen.findByText('Aarav Sharma');
    const tabs = screen.getAllByRole('tab').map((t) => t.textContent);
    expect(tabs).toEqual(['Hours', 'Revenue', 'Salary']);
  });

  it('ID documents tab shows Aadhaar and PAN for HR', async () => {
    const user = userEvent.setup();
    renderDrawer('HR_ADMIN');
    await screen.findByText('Aarav Sharma');
    await user.click(screen.getByRole('tab', { name: 'ID documents' }));
    expect(screen.getByText('ABCDE1234F')).toBeTruthy();
    expect(screen.getByText('XXXX-XXXX-1234')).toBeTruthy();
  });
});
