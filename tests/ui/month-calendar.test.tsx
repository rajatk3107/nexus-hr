// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MonthCalendar } from '@/components/ui/MonthCalendar';

describe('MonthCalendar', () => {
  it('disables days after maxDateKey', () => {
    render(<MonthCalendar value="2026-12-09" maxDateKey="2026-12-13" onChange={() => {}} />);
    expect((screen.getByRole('button', { name: '2026-12-14' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '2026-12-13' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('calls onChange for an enabled day', async () => {
    const onChange = vi.fn();
    render(<MonthCalendar value="2026-12-09" maxDateKey="2026-12-13" onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: '2026-12-10' }));
    expect(onChange).toHaveBeenCalledWith('2026-12-10');
  });
});
