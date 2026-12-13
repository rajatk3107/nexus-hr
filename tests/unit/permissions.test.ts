import { describe, it, expect } from 'vitest';
import { can, isScopedRole, type Permission } from '@/lib/permissions';
import type { OrgRole } from '@/models/OrganizationMembership';

const S = 'SUPER_ADMIN', H = 'HR_ADMIN', P = 'PAYROLL_ADMIN', M = 'MANAGER', O = 'PUNCH_OPERATOR', E = 'EMPLOYEE';
const ALL = [S, H, P, M, O, E] as OrgRole[];
const table: Record<Permission, OrgRole[]> = {
  viewEmployees: [S, H, P, M], punchOthers: [S, H, P, O, M], correctAttendance: [S, H, P, M],
  readRevenue: [S, H, P, M], writeRevenue: [S, H, P, M], uploadHistory: [S, H, P, M],
  viewDayHistory: [S, H, P, M], editProfile: [S, H], editSalary: [S, P, M],
  assignManager: [S, H], downloadPayslip: [S, P, M, E], selfService: [S, H, P, M, E], exportAttendance: [S, H, P, M],
  managePolicy: [S], manageMembers: [S], viewPayrollPage: [S, H, P],
} as Record<Permission, OrgRole[]>;

describe('permissions', () => {
  it.each(Object.entries(table))('%s', (perm, roles) => {
    for (const r of ALL) expect(can(r, perm as Permission)).toBe(roles.includes(r));
  });
  it('only MANAGER is scoped', () => {
    expect(ALL.filter(isScopedRole)).toEqual([M]);
  });
  it('punch operator can never read revenue or salary', () => {
    expect(can(O, 'readRevenue')).toBe(false);
    expect(can(O, 'editSalary')).toBe(false);
  });
});
