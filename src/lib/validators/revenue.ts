import { z } from 'zod';

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidDateKey(value: string): boolean {
  const m = DATE_KEY_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return (
    dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d
  );
}

export const dateKeySchema = z
  .string()
  .refine(isValidDateKey, { message: 'dateKey must be a valid YYYY-MM-DD date' });

export const revenueAmountSchema = z
  .number({ message: 'Amount must be a number' })
  .finite('Amount must be a number')
  .gt(0, 'Amount must be greater than 0')
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, {
    message: 'Amount can have at most 2 decimal places',
  });

export const TIME_OF_DAY_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const revenueTimeSchema = z
  .string()
  .regex(TIME_OF_DAY_RE, 'Time must be HH:MM (24-hour)');

export const revenueRemarkSchema = z
  .string()
  .max(500, 'Remark must be at most 500 characters');

export const revenueCreateSchema = z.object({
  employeeId: z.string().min(1, 'Employee ID is required'),
  dateKey: dateKeySchema,
  time: revenueTimeSchema.nullable().optional(),
  amount: revenueAmountSchema,
  remark: revenueRemarkSchema.optional(),
});

export const revenueUpdateSchema = z
  .object({
    dateKey: dateKeySchema,
    time: revenueTimeSchema.nullable(),
    amount: revenueAmountSchema,
    remark: revenueRemarkSchema,
  })
  .partial();

export type RevenueCreateInput = z.infer<typeof revenueCreateSchema>;
export type RevenueUpdateInput = z.infer<typeof revenueUpdateSchema>;
