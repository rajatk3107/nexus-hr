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

function renderView() {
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
});
