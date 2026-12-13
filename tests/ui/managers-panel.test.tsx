// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Providers } from '@/components/Providers';

const apiFetch = vi.fn();
vi.mock('@/lib/api-client', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a) }));

import { ManagerSelect } from '@/components/managers/ManagerSelect';
import { ManagersPanel } from '@/components/managers/ManagersPanel';

const managers = [
  { userId: 'm1', name: 'Arjun Rao', email: 'arjun@x.in' },
  { userId: 'm2', name: 'Divya Shah', email: 'divya@x.in' },
];
const employees = [
  { id: 'e1', name: 'Aarav Sharma', code: 'APX-101', isActive: true, manager: { userId: 'm1', name: 'Arjun Rao', active: true } },
  { id: 'e2', name: 'Priya Kulkarni', code: 'APX-102', isActive: true, manager: { userId: 'm1', name: 'Arjun Rao', active: true } },
  { id: 'e3', name: 'Kabir Verma', code: 'APX-103', isActive: true, manager: null },
];

afterEach(() => apiFetch.mockReset());

describe('ManagerSelect (row dropdown)', () => {
  it('saves a new manager straight away', async () => {
    apiFetch.mockResolvedValue({});
    const onChanged = vi.fn();
    render(
      <Providers>
        <ManagerSelect orgId="org1" employee={employees[2]} managers={managers} onChanged={onChanged} />
      </Providers>
    );
    const select = screen.getByLabelText('Manager for Kabir Verma') as HTMLSelectElement;
    expect(select.value).toBe('');
    fireEvent.change(select, { target: { value: 'm2' } });
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    const [url, init] = apiFetch.mock.calls[0];
    expect(url).toBe('/api/orgs/org1/employees/e3');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ managerUserId: 'm2' });
  });
});

describe('ManagersPanel', () => {
  function renderPanel(canAddManager = true) {
    const onChanged = vi.fn();
    render(
      <Providers>
        <ManagersPanel
          open
          onClose={() => {}}
          orgId="org1"
          orgName="Apex Tech"
          managers={managers}
          employees={employees}
          canAddManager={canAddManager}
          onChanged={onChanged}
        />
      </Providers>
    );
    return onChanged;
  }

  it('lists each manager with their team', () => {
    renderPanel();
    const arjun = screen.getByRole('group', { name: 'Arjun Rao' });
    expect(within(arjun).getByText('Aarav Sharma')).toBeTruthy();
    expect(within(arjun).getByText('Priya Kulkarni')).toBeTruthy();
    const divya = screen.getByRole('group', { name: 'Divya Shah' });
    expect(within(divya).getByText(/no employees yet/i)).toBeTruthy();
  });

  it('picks several employees for a manager and saves them together', async () => {
    apiFetch.mockResolvedValue({ team: ['e3', 'e1'] });
    const user = userEvent.setup();
    const onChanged = renderPanel();
    const divya = screen.getByRole('group', { name: 'Divya Shah' });
    await user.click(within(divya).getByRole('button', { name: /choose employees/i }));
    await user.click(within(divya).getByLabelText(/Kabir Verma/));
    await user.click(within(divya).getByLabelText(/Aarav Sharma/));
    expect(within(divya).getByText(/moves from Arjun Rao/i)).toBeTruthy();
    await user.click(within(divya).getByRole('button', { name: /save team/i }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    const [url, init] = apiFetch.mock.calls[0];
    expect(url).toBe('/api/orgs/org1/managers/m2/team');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body).employeeIds.sort()).toEqual(['e1', 'e3']);
  });

  it('adds a new manager (Owner only)', async () => {
    apiFetch.mockResolvedValue({});
    const user = userEvent.setup();
    const onChanged = renderPanel(true);
    await user.click(screen.getByRole('button', { name: /add manager/i }));
    await user.type(screen.getByLabelText(/^name/i), 'Neha Gupta');
    await user.type(screen.getByLabelText(/^email/i), 'neha@x.in');
    await user.type(screen.getByLabelText(/password/i), 'Str0ng!Passw0rd');
    await user.click(screen.getByRole('button', { name: /create manager/i }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    const [url, init] = apiFetch.mock.calls[0];
    expect(url).toBe('/api/orgs/org1/members');
    expect(JSON.parse(init.body)).toEqual({
      name: 'Neha Gupta',
      email: 'neha@x.in',
      password: 'Str0ng!Passw0rd',
      role: 'MANAGER',
    });
  });

  it('hides Add manager for HR', () => {
    renderPanel(false);
    expect(screen.queryByRole('button', { name: /add manager/i })).toBeNull();
  });
});
