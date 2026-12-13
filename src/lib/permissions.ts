import type { OrgRole } from '@/models/OrganizationMembership';

/**
 * Central role -> capability table. Client-safe (type-only model imports) so
 * UI can mirror server rules. MANAGER is a scoped role: its access is further
 * limited to the employees assigned to it (enforced server-side).
 */
const S = 'SUPER_ADMIN' as const;
const H = 'HR_ADMIN' as const;
const P = 'PAYROLL_ADMIN' as const;
const M = 'MANAGER' as const;
const O = 'PUNCH_OPERATOR' as const;
const E = 'EMPLOYEE' as const;

export const PERMISSIONS = {
  viewEmployees: [S, H, P, M],
  punchOthers: [S, H, P, O, M],
  correctAttendance: [S, H, P, M],
  readRevenue: [S, H, P, M],
  writeRevenue: [S, H, P, M],
  uploadHistory: [S, H, P, M],
  viewDayHistory: [S, H, P, M],
  editProfile: [S, H],
  editSalary: [S, P, M],
  assignManager: [S, H],
  downloadPayslip: [S, P, M, E],
  selfService: [S, H, P, M, E],
  exportAttendance: [S, H, P, M],
  managePolicy: [S],
  manageMembers: [S],
  viewPayrollPage: [S, H, P],
} as const satisfies Record<string, readonly OrgRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: OrgRole, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly OrgRole[]).includes(role);
}

/** Roles whose data access is limited to assigned employees. */
export function isScopedRole(role: OrgRole): boolean {
  return role === 'MANAGER';
}
