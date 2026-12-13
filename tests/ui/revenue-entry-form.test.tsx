// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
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
      amount: 5000,
      remark: 'Walk-in',
    });
  });

  it('limits the date to today', () => {
    renderForm();
    expect(screen.getByLabelText(/date/i).getAttribute('max')).toBe('2026-12-13');
  });
});
