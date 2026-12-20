import { describe, expect, it } from 'vitest';
import { getNavForRole } from '@/components/layout/AppShell';

const ids = (role: Parameters<typeof getNavForRole>[1], path = '/org/o/dashboard') =>
  getNavForRole('o', role, path).items.map((i) => i.id);

describe('getNavForRole', () => {
  it('gives managers dashboard, people, attendance and the time clock kiosk', () => {
    expect(ids('MANAGER')).toEqual(['dashboard', 'people', 'attendance', 'desk']);
  });

  it('keeps managers in admin nav on the desk path', () => {
    const nav = getNavForRole('o', 'MANAGER', '/org/o/desk');
    expect(nav.mode).toBe('admin');
    expect(nav.items.map((i) => i.id)).toEqual(['dashboard', 'people', 'attendance', 'desk']);
  });

  it('adds Time Clock Kiosk for HR and payroll admins', () => {
    expect(ids('HR_ADMIN')).toEqual(expect.arrayContaining(['desk', 'payroll']));
    expect(ids('PAYROLL_ADMIN')).toContain('desk');
    const desk = getNavForRole('o', 'HR_ADMIN', '/org/o/dashboard').items.find((i) => i.id === 'desk');
    expect(desk?.label).toBe('Time Clock Kiosk');
  });

  it('keeps the punch operator on the desk only', () => {
    expect(ids('PUNCH_OPERATOR')).toEqual(['desk']);
  });

  it('keeps one desk entry and simplified labels for super admins', () => {
    expect(ids('SUPER_ADMIN').filter((i) => i === 'desk')).toHaveLength(1);
    expect(ids('SUPER_ADMIN')).toContain('orgs');
    expect(getNavForRole('o', 'SUPER_ADMIN', '/org/o/dashboard').items.map((i) => i.label)).toEqual([
      "Today's Overview",
      'Team & Docs',
      'Attendance & Sales',
      'Pay & Payslips',
      'Time Clock Kiosk',
      'Company Settings',
    ]);
  });
});
