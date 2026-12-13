import { describe, expect, it } from 'vitest';
import { getNavForRole } from '@/components/layout/AppShell';

const ids = (role: Parameters<typeof getNavForRole>[1], path = '/org/o/dashboard') =>
  getNavForRole('o', role, path).items.map((i) => i.id);

describe('getNavForRole', () => {
  it('gives managers dashboard, people, attendance, history and the desk', () => {
    expect(ids('MANAGER')).toEqual(['dashboard', 'people', 'attendance', 'history', 'desk']);
  });

  it('keeps managers in admin nav on the desk path', () => {
    const nav = getNavForRole('o', 'MANAGER', '/org/o/desk');
    expect(nav.mode).toBe('admin');
    expect(nav.items.map((i) => i.id)).toEqual(['dashboard', 'people', 'attendance', 'history', 'desk']);
  });

  it('adds a Punch Desk item for HR and payroll admins', () => {
    expect(ids('HR_ADMIN')).toEqual(expect.arrayContaining(['desk', 'payroll']));
    expect(ids('PAYROLL_ADMIN')).toContain('desk');
    const desk = getNavForRole('o', 'HR_ADMIN', '/org/o/dashboard').items.find((i) => i.id === 'desk');
    expect(desk?.label).toBe('Punch Desk');
  });

  it('keeps the punch operator on the desk only', () => {
    expect(ids('PUNCH_OPERATOR')).toEqual(['desk']);
  });

  it('keeps one desk entry for super admins', () => {
    expect(ids('SUPER_ADMIN').filter((i) => i === 'desk')).toHaveLength(1);
    expect(ids('SUPER_ADMIN')).toContain('orgs');
  });
});
