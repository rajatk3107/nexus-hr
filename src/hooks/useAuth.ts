'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import type { OrgRole } from '@/models/OrganizationMembership';

export interface OrgSummary {
  id: string;
  name: string;
  slug: string;
  location: string;
  timezone: string;
  currency: 'INR' | 'USD' | 'EUR' | 'GBP';
  symbol: string;
  dailyTargetHours: number;
  monthlyTargetHours: number;
  workingDaysPerMonth: number;
  includeOvertime?: boolean;
  overtimeMultiplier?: number;
  punchButtonPlacement?: 'BESIDE_NAME' | 'INSIDE_EMPLOYEE';
}

export interface AuthMembership {
  id: string;
  orgId: string;
  role: OrgRole;
  isPrimaryAdmin: boolean;
  employeeProfile: {
    id: string;
    code: string;
    name: string;
    roleTitle: string;
    department: string;
  } | null;
  organization: OrgSummary;
}

export interface AuthMeResponse {
  user: {
    id: string;
    name: string;
    email: string;
  };
  memberships: AuthMembership[];
}

export function useAuthMe() {
  return useQuery({
    queryKey: ['auth', 'me'],
    queryFn: () => apiFetch<AuthMeResponse>('/api/auth/me'),
    retry: false,
    staleTime: 30_000,
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    qc.clear();
  };
}

export function getDefaultRouteForMembership(m: AuthMembership): string {
  switch (m.role) {
    case 'PUNCH_OPERATOR':
      return `/org/${m.orgId}/desk`;
    case 'EMPLOYEE':
      return `/org/${m.orgId}/me/punch`;
    case 'PAYROLL_ADMIN':
      return `/org/${m.orgId}/payroll`;
    case 'SUPER_ADMIN':
    case 'HR_ADMIN':
    case 'MANAGER':
    default:
      return `/org/${m.orgId}/dashboard`;
  }
}
