import { z } from 'zod';
import { isValidIanaTimezone, strongPasswordSchema } from './auth';

// ─── Organization Schemas ────────────────────────────────────────────

export const createOrgSchema = z.object({
  name: z.string().trim().min(2, 'Organization name is required').max(200),
  location: z.string().trim().max(200).default('Remote'),
  timezone: z
    .string()
    .trim()
    .default('UTC')
    .refine(isValidIanaTimezone, 'Invalid IANA timezone'),
  currency: z.enum(['INR', 'USD', 'EUR', 'GBP']).default('INR'),
  symbol: z.string().max(5).default('₹'),
  dailyTargetHours: z.number().min(1).max(24).default(8),
  monthlyTargetHours: z.number().min(1).max(744).default(176),
  workingDaysPerMonth: z.number().min(1).max(31).default(22),
});

export const updateOrgPolicySchema = z.object({
  dailyTargetHours: z.number().min(1).max(24).optional(),
  monthlyTargetHours: z.number().min(1).max(744).optional(),
  workingDaysPerMonth: z.number().min(1).max(31).optional(),
  includeOvertime: z.boolean().optional(),
  overtimeMultiplier: z.number().min(0.5).max(10).optional(),
  punchButtonPlacement: z.enum(['BESIDE_NAME', 'INSIDE_EMPLOYEE']).optional(),
  currency: z.enum(['INR', 'USD', 'EUR', 'GBP']).optional(),
});

export const addMemberSchema = z.object({
  email: z.string().trim().email().max(255).transform((v) => v.toLowerCase()),
  name: z.string().trim().min(2).max(200),
  role: z.enum(['SUPER_ADMIN', 'HR_ADMIN', 'PAYROLL_ADMIN', 'MANAGER', 'PUNCH_OPERATOR', 'EMPLOYEE']),
  // Required when the email has no account yet (enforced in the route).
  password: strongPasswordSchema.optional(),
  // For role EMPLOYEE: used to create the employee record when none exists
  // for this email yet (code then required, enforced in the route).
  employee: z
    .object({
      code: z.string().trim().min(1, 'Employee code is required').max(50),
      roleTitle: z.string().trim().min(1).max(200).optional(),
      department: z.string().trim().min(1).max(200).optional(),
    })
    .optional(),
});

export type CreateOrgInput = z.infer<typeof createOrgSchema>;
export type UpdateOrgPolicyInput = z.infer<typeof updateOrgPolicySchema>;
export type AddMemberInput = z.infer<typeof addMemberSchema>;
