import type { OrgRole } from '@/models/OrganizationMembership';

/**
 * Roles allowed to see full (unmasked) KYC numbers and download identity
 * documents. Client-safe (no Node imports) so UI can mirror server rules.
 */
export const KYC_REVEAL_ROLES: OrgRole[] = ['SUPER_ADMIN', 'HR_ADMIN'];

export function canRevealKyc(role: OrgRole): boolean {
  return KYC_REVEAL_ROLES.includes(role);
}
