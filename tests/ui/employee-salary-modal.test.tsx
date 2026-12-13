// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Providers } from '@/components/Providers';
import {
  EmployeeSalaryModal,
  type EditableEmployee,
} from '@/components/modals/EmployeeSalaryModal';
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

const employee: EditableEmployee = {
  id: 'emp1',
  code: 'APX-101',
  name: 'Aarav Sharma',
  email: 'aarav@apextech.in',
  roleTitle: 'Engineer',
  department: 'Engineering',
  dailyTargetHours: 8,
  monthlyOffDays: 8,
  monthlyTargetHours: 176,
  salary: {
    taxRegime: 'New Regime (FY 26-27)',
    earnings: [{ id: 'e1', name: 'Basic Salary', amount: 60000 }],
    deductions: [],
  },
  kyc: {
    aadhaarNumber: 'XXXX XXXX 0123',
    panNumber: 'XXXXXX234F',
    isMasked: true,
    aadhaarCard: { fileName: 'aadhaar.png', mimeType: 'image/png' },
    panCard: null,
  },
};

function mockFetch() {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (String(url).endsWith('/managers')) {
        return new Response(
          JSON.stringify({
            data: { managers: [{ userId: 'u1', name: 'Arjun Rao', email: 'arjun@apextech.in' }] },
            error: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      const body =
        init?.method === 'PATCH'
          ? { data: { employee: {} }, error: null }
          : {
              data: {
                employee: {
                  kyc: {
                    aadhaarNumber: '234567890123',
                    panNumber: 'ABCDE1234F',
                    isMasked: false,
                    aadhaarCard: { fileName: 'aadhaar.png', mimeType: 'image/png' },
                    panCard: null,
                  },
                },
              },
              error: null,
            };
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    })
  );
  return calls;
}

function renderModal(onClose = vi.fn(), userRole: OrgRole = 'SUPER_ADMIN') {
  render(
    <Providers>
      <EmployeeSalaryModal
        open
        org={org}
        userRole={userRole}
        employee={employee}
        onClose={onClose}
        onSaved={() => {}}
      />
    </Providers>
  );
  return onClose;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('EmployeeSalaryModal', () => {
  it('loads full KYC numbers for editors and does not re-send unchanged documents', async () => {
    const calls = mockFetch();
    renderModal();

    expect(await screen.findByLabelText('Aadhaar Number')).toHaveValue('234567890123');
    await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(calls.some((c) => c.init?.method === 'PATCH')).toBe(true));
    const patch = calls.find((c) => c.init?.method === 'PATCH')!;
    const payload = JSON.parse(String(patch.init?.body));
    expect(payload.kyc.aadhaarNumber).toBe('234567890123');
    expect(payload.kyc).not.toHaveProperty('aadhaarCard');
    expect(payload.kyc).not.toHaveProperty('panCard');
  });

  it('asks before discarding unsaved edits', async () => {
    mockFetch();
    const onClose = renderModal();

    const nameInput = await screen.findByLabelText('Full Name *');
    await userEvent.type(nameInput, ' Jr');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Discard Changes' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes immediately when nothing was changed', async () => {
    mockFetch();
    const onClose = renderModal();
    await screen.findByLabelText('Full Name *');
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('lets a manager edit salary but not the profile, and hides the Manager select', async () => {
    mockFetch();
    renderModal(vi.fn(), 'MANAGER');
    const name = await screen.findByLabelText('Full Name *');
    expect(name).toBeDisabled();
    expect(screen.getByLabelText('Earning amount')).toBeEnabled();
    expect(screen.queryByLabelText('Manager')).not.toBeInTheDocument();
  });

  it('lists managers for HR admins to assign', async () => {
    mockFetch();
    renderModal(vi.fn(), 'HR_ADMIN');
    const select = await screen.findByLabelText('Manager');
    await waitFor(() =>
      expect(within(select).getByRole('option', { name: 'Arjun Rao' })).toBeInTheDocument()
    );
    expect(within(select).getByRole('option', { name: 'No manager' })).toBeInTheDocument();
  });

  it('shows an inactive current manager truthfully and does not resend it', async () => {
    const calls = mockFetch();
    render(
      <Providers>
        <EmployeeSalaryModal
          open
          org={org}
          userRole="HR_ADMIN"
          employee={{ ...employee, manager: { userId: 'u9', name: 'Old Boss', active: false } }}
          onClose={() => {}}
          onSaved={() => {}}
        />
      </Providers>
    );
    const select = (await screen.findByLabelText('Manager')) as HTMLSelectElement;
    expect(within(select).getByRole('option', { name: 'Old Boss (inactive)' })).toBeInTheDocument();
    expect(select.value).toBe('u9');
    await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(calls.some((c) => c.init?.method === 'PATCH')).toBe(true));
    const payload = JSON.parse(String(calls.find((c) => c.init?.method === 'PATCH')!.init?.body));
    expect(payload).not.toHaveProperty('managerUserId');
  });
});
