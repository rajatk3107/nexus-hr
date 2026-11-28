import { z } from 'zod';

// ─── Employee Schemas ────────────────────────────────────────────────

export const salaryEarningSchema = z.object({
  id: z.string(),
  name: z.string().min(1, 'Earning name is required').max(200),
  amount: z.number().min(0, 'Amount cannot be negative'),
});

export const salaryDeductionSchema = z.object({
  id: z.string(),
  name: z.string().min(1, 'Deduction name is required').max(200),
  mode: z.enum(['fixed', 'percent']),
  value: z.number().min(0, 'Value cannot be negative'),
});

export const salaryStructureSchema = z.object({
  taxRegime: z.string().min(1).max(200),
  earnings: z.array(salaryEarningSchema).min(1, 'At least one earning is required'),
  deductions: z.array(salaryDeductionSchema).default([]),
});

export const createEmployeeSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(200),
  email: z.string().email().max(255).transform((v) => v.toLowerCase().trim()),
  code: z.string().min(1, 'Employee code is required').max(50),
  roleTitle: z.string().min(1).max(200).default('Team Member'),
  department: z.string().min(1).max(200).default('General'),
  dailyTargetHours: z.number().min(1).max(24).default(8),
  monthlyTargetHours: z.number().min(1).max(744).default(176),
  salary: salaryStructureSchema.optional(),
});

export const updateEmployeeSchema = createEmployeeSchema.partial().extend({
  isActive: z.boolean().optional(),
  salary: salaryStructureSchema.optional(),
});

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;
