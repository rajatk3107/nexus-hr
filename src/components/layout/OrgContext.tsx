'use client';

import React, { createContext, useContext } from 'react';
import type { AuthMembership, OrgSummary } from '@/hooks/useAuth';

export interface OrgContextValue {
  user: { id: string; name: string; email: string };
  membership: AuthMembership;
  org: OrgSummary;
  memberships: AuthMembership[];
  openCreateOrgModal: () => void;
  switchOrg: (newOrgId: string) => void;
}

const OrgContext = createContext<OrgContextValue | null>(null);

export function OrgProvider({
  value,
  children,
}: {
  value: OrgContextValue;
  children: React.ReactNode;
}) {
  return <OrgContext.Provider value={value}>{children}</OrgContext.Provider>;
}

export function useOrg(): OrgContextValue {
  const ctx = useContext(OrgContext);
  if (!ctx) {
    throw new Error('useOrg must be used within OrgProvider');
  }
  return ctx;
}
