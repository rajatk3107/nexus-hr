// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Providers } from '@/components/Providers';
import { OrgProvider } from '@/components/layout/OrgContext';
import PeoplePage from '@/app/org/[orgId]/people/page';
import type { AuthMembership, OrgSummary } from '@/hooks/useAuth';

const org = {
  id: 'org1', name: 'Apex Tech', slug: 'apex', location: 'Bengaluru', timezone: 'Asia/Kolkata',
  currency: 'INR', symbol: '₹', dailyTargetHours: 8, monthlyTargetHours: 176, workingDaysPerMonth: 22,
} as OrgSummary;

function setup() {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      const u = String(url);
      const data = u.endsWith('/members')
        ? init?.method === 'POST'
          ? { createdNewAccount: true, member: {} }
          : {
              members: [
                { id: 'm1', userId: 'u1', name: 'Rohan Mehta', email: 'rohan@x.in', role: 'SUPER_ADMIN', isPrimaryAdmin: true, status: 'ACTIVE' },
                { id: 'm2', userId: 'u2', name: 'Kiran Rao', email: 'kiran@x.in', role: 'SUPER_ADMIN', isPrimaryAdmin: false, status: 'ACTIVE' },
              ],
            }
        : u.endsWith('/employees')
          ? { employees: [] }
          : u.endsWith('/managers')
            ? { managers: [] }
            : {};
      return new Response(JSON.stringify({ data, error: null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    })
  );
  render(
    <Providers>
      <OrgProvider
        value={{
          user: { id: 'u', name: 'Rohan', email: 'rohan@x.in' },
          membership: { orgId: 'org1', role: 'SUPER_ADMIN' } as AuthMembership,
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
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('Add team member', () => {
  it('tags only the person who signed the org up as Owner, and they cannot be removed', async () => {
    setup();
    await userEvent.click(await screen.findByRole('button', { name: /team members & logins/i }));
    expect(await screen.findByText('Rohan Mehta')).toBeTruthy();
    expect(screen.getAllByText('Owner')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Remove Rohan Mehta' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove Kiran Rao' })).toBeTruthy();
  });

  it('has one add button and a role list covering every role', async () => {
    setup();
    await userEvent.click(await screen.findByRole('button', { name: /team members & logins/i }));
    expect(screen.queryByRole('button', { name: /\+ punch desk/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /\+ manager/i })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /add team member/i }));
    const role = screen.getByLabelText('Role') as HTMLSelectElement;
    expect(Array.from(role.options).map((o) => o.textContent)).toEqual([
      'Employee',
      'Manager',
      'Punch Desk',
      'Admin: HR',
      'Admin: Payroll',
      'Super Admin (full access)',
    ]);
    expect(role.value).toBe('EMPLOYEE');
    expect(screen.getByLabelText('Employee code')).toBeTruthy();
    await userEvent.selectOptions(role, 'PUNCH_OPERATOR');
    expect(screen.queryByLabelText('Employee code')).toBeNull();
    expect(screen.getByText(/sees no salary, revenue or history/i)).toBeTruthy();
  });

  it('adding an employee sends their code, job title and department', async () => {
    const calls = setup();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /team members & logins/i }));
    await user.click(screen.getByRole('button', { name: /add team member/i }));
    await user.type(screen.getByLabelText(/full name/i), 'Riya Sen');
    await user.type(screen.getByLabelText(/^email/i), 'riya@x.in');
    await user.type(screen.getByLabelText('Employee code'), 'APX-150');
    await user.type(screen.getByLabelText('Job title'), 'Cashier');
    await user.type(screen.getByLabelText(/login password/i), 'Str0ng!Passw0rd#');
    const dialog = screen.getByRole('dialog');
    await user.click(
      Array.from(dialog.querySelectorAll('button[type="submit"]'))[0] as HTMLElement
    );
    await waitFor(() =>
      expect(calls.some((c) => c.init?.method === 'POST' && c.url.endsWith('/members'))).toBe(true)
    );
    const post = calls.find((c) => c.init?.method === 'POST')!;
    expect(JSON.parse(String(post.init!.body))).toEqual({
      name: 'Riya Sen',
      email: 'riya@x.in',
      role: 'EMPLOYEE',
      password: 'Str0ng!Passw0rd#',
      employee: { code: 'APX-150', roleTitle: 'Cashier' },
    });
  });
});
