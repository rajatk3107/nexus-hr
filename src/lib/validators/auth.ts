import { z } from 'zod';

export function isValidIanaTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// ─── Auth Schemas ────────────────────────────────────────────────────

/** Shared password policy for every account-creating flow. */
export const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number');

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Invalid email address')
    .max(255),
  password: strongPasswordSchema,
  orgName: z.string().trim().min(2, 'Organization name is required').max(200),
  orgLocation: z.string().trim().max(200).optional().default('Remote'),
  orgTimezone: z
    .string()
    .trim()
    .default('UTC')
    .refine(isValidIanaTimezone, 'Invalid IANA timezone'),
  orgCurrency: z.enum(['INR', 'USD', 'EUR', 'GBP']).default('INR'),
  orgSymbol: z.string().max(5).default('₹'),
});

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Invalid email address')
    .max(255),
  password: z.string().min(1, 'Password is required'),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
