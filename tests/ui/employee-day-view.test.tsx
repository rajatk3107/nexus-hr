// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Providers } from '@/components/Providers';

const apiFetch = vi.fn();
vi.mock('@/lib/api-client', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a) }));

import { EmployeeDayView } from '@/components/history/EmployeeDayView';

const dayResponse = (dateKey: string) => ({
  dateKey,
  row: {
    employeeId: 'emp1',
    code: 'APX-103',
    name: 'Kabir Verma',
    department: 'Sales',
    avatarInitials: 'KV',
    avatarColor: '',
    dayId: 'd1',
    status: 'PRESENT',
    firstInAt: '2026-01-15T03:30:00.000Z',
    lastOutAt: '2026-01-15T11:30:00.000Z',
    workedSec: 7 * 3600,
    punchCount: 2,
    revenueTotal: 1000.5,
    revenueCount: 2,
    sessions: [
      { sessionId: 's1', inAt: '2026-01-15T03:30:00.000Z', outAt: '2026-01-15T07:30:00.000Z', breakReason: 'Lunch Break' },
      { sessionId: 's2', inAt: '2026-01-15T08:30:00.000Z', outAt: '2026-01-15T11:30:00.000Z', breakReason: 'End of Shift' },
    ],
  },
  entries: [
    { id: 'r1', employeeId: 'emp1', dateKey, time: '11:00', amount: 300.5, remark: 'Walk-in', source: 'MANUAL', createdBy: { userId: 'u', name: 'Arjun Rao' }, updatedAt: '' },
    { id: 'r2', employeeId: 'emp1', dateKey, time: '16:00', amount: 700, remark: 'Repeat', source: 'MANUAL', createdBy: { userId: 'u', name: 'Arjun Rao' }, updatedAt: '' },
  ],
});

function renderView(addPunchEndpoint?: string) {
  render(
    <Providers>
      <EmployeeDayView
        orgId="org1"
        subjectKey="emp1"
        endpoint="/api/orgs/org1/employees/emp1/day"
        timezone="Asia/Kolkata"
        todayKey="2026-01-20"
        symbol="₹"
        currency="INR"
        addPunchEndpoint={addPunchEndpoint}
      />
    </Providers>
  );
}

afterEach(() => apiFetch.mockReset());

describe('EmployeeDayView', () => {
  it("loads today's figures and refetches when another date is picked", async () => {
    apiFetch.mockImplementation((url: string) =>
      Promise.resolve(dayResponse(new URL(url, 'http://x').searchParams.get('date')!))
    );
    renderView();
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith('/api/orgs/org1/employees/emp1/day?date=2026-01-20')
    );
    const input = screen.getByLabelText(/pick a day/i) as HTMLInputElement;
    expect(input.max).toBe('2026-01-20');

    fireEvent.change(input, { target: { value: '2026-01-15' } });
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith('/api/orgs/org1/employees/emp1/day?date=2026-01-15')
    );
    expect(await screen.findByText('Present')).toBeTruthy();
    expect(screen.getByText('7h 00m')).toBeTruthy();
    expect(screen.getByText(/09:00 AM → 01:00 PM/)).toBeTruthy();
    expect(screen.getByText(/Lunch Break/)).toBeTruthy();
    expect(screen.getByText(/15 Jan 2026, 11:00 am/)).toBeTruthy();
    expect(screen.getByText('₹1,000.5')).toBeTruthy();
    // read-only: no edit/delete controls
    expect(screen.queryByRole('button', { name: /edit revenue/i })).toBeNull();
  });

  it('offers "Add punch" on past days only, and posts the in/out times', async () => {
    const ADD = '/api/orgs/org1/employees/emp1/day/punches';
    apiFetch.mockImplementation((url: string) =>
      url === ADD
        ? Promise.resolve({ attendanceDay: {} })
        : Promise.resolve(dayResponse(new URL(url, 'http://x').searchParams.get('date')!))
    );
    renderView(ADD);
    await screen.findByText('Present');
    // today: live punch buttons handle it, so no form
    expect(screen.queryByRole('button', { name: /add punch/i })).toBeNull();

    fireEvent.change(screen.getByLabelText(/pick a day/i), { target: { value: '2026-01-15' } });
    fireEvent.click(await screen.findByRole('button', { name: /add punch/i }));

    const form = screen.getByRole('form', { name: /add punch/i });
    fireEvent.change(screen.getByLabelText(/punch in/i), { target: { value: '18:00' } });
    fireEvent.change(screen.getByLabelText(/^punch out/i), { target: { value: '20:30' } });
    fireEvent.change(screen.getByLabelText(/note/i), { target: { value: 'Register' } });
    fireEvent.submit(form);

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(ADD, expect.objectContaining({ method: 'POST' }))
    );
    const call = apiFetch.mock.calls.find((c) => c[0] === ADD)!;
    expect(JSON.parse(call[1].body)).toEqual({
      date: '2026-01-15',
      inTime: '18:00',
      outTime: '20:30',
      endsNextDay: false,
      breakReason: 'End of Shift',
      note: 'Register',
    });
  });

  it('checks the times and note before sending', async () => {
    const ADD = '/api/orgs/org1/employees/emp1/day/punches';
    apiFetch.mockImplementation((url: string) =>
      Promise.resolve(dayResponse(new URL(url, 'http://x').searchParams.get('date')!))
    );
    renderView(ADD);
    fireEvent.change(screen.getByLabelText(/pick a day/i), { target: { value: '2026-01-15' } });
    fireEvent.click(await screen.findByRole('button', { name: /add punch/i }));
    fireEvent.change(screen.getByLabelText(/punch in/i), { target: { value: '20:00' } });
    fireEvent.change(screen.getByLabelText(/^punch out/i), { target: { value: '19:00' } });
    fireEvent.submit(screen.getByRole('form', { name: /add punch/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/after punch-in/i);
    expect(apiFetch).not.toHaveBeenCalledWith(ADD, expect.anything());
  });

  it('has no add form without permission', async () => {
    apiFetch.mockImplementation((url: string) =>
      Promise.resolve(dayResponse(new URL(url, 'http://x').searchParams.get('date')!))
    );
    renderView();
    fireEvent.change(screen.getByLabelText(/pick a day/i), { target: { value: '2026-01-15' } });
    await screen.findByText('Present');
    expect(screen.queryByRole('button', { name: /add punch/i })).toBeNull();
  });
});
