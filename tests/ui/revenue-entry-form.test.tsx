// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Providers } from '@/components/Providers';

const apiFetch = vi.fn();
vi.mock('@/lib/api-client', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a) }));

import { RevenueEntryForm } from '@/components/revenue/RevenueEntryForm';

function renderForm(onSaved = vi.fn()) {
  render(
    <Providers>
      <RevenueEntryForm
        orgId="org1"
        employeeId="emp1"
        defaultDateKey="2026-12-10"
        todayKey="2026-12-13"
        onSaved={onSaved}
        onCancel={() => {}}
      />
    </Providers>
  );
  return onSaved;
}

afterEach(() => apiFetch.mockReset());

describe('RevenueEntryForm', () => {
  it('rejects a zero amount without calling the API', async () => {
    renderForm();
    await userEvent.type(screen.getByLabelText(/amount/i), '0');
    await userEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('posts a valid entry', async () => {
    apiFetch.mockResolvedValue({});
    const onSaved = renderForm();
    await userEvent.type(screen.getByLabelText(/amount/i), '5000');
    await userEvent.type(screen.getByLabelText(/remark/i), 'Walk-in');
    await userEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const [url, init] = apiFetch.mock.calls[0];
    expect(url).toBe('/api/orgs/org1/revenue');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({
      employeeId: 'emp1',
      dateKey: '2026-12-10',
      time: null,
      amount: 5000,
      remark: 'Walk-in',
    });
  });

  it('sends the time of day when one is entered', async () => {
    apiFetch.mockResolvedValue({});
    const onSaved = renderForm();
    fireEvent.change(screen.getByLabelText(/time/i), { target: { value: '14:35' } });
    await userEvent.type(screen.getByLabelText(/amount/i), '250.50');
    await userEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const body = JSON.parse(apiFetch.mock.calls[0][1].body);
    expect(body.time).toBe('14:35');
    expect(body.amount).toBe(250.5);
  });

  it('defaults the time to now when adding for today', () => {
    render(
      <Providers>
        <RevenueEntryForm
          orgId="org1"
          employeeId="emp1"
          defaultDateKey="2026-12-13"
          todayKey="2026-12-13"
          timezone="Asia/Kolkata"
          onSaved={() => {}}
          onCancel={() => {}}
        />
      </Providers>
    );
    expect((screen.getByLabelText(/time/i) as HTMLInputElement).value).toMatch(/^\d{2}:\d{2}$/);
  });

  it('limits the date to today', () => {
    renderForm();
    expect(screen.getByLabelText(/date/i).getAttribute('max')).toBe('2026-12-13');
  });
});
