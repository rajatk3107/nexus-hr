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

export const kycDocumentSchema = z.object({
  fileName: z.string().min(1).max(255),
  mimeType: z
    .string()
    .refine(
      (m) => /^image\/(png|jpeg|jpg|webp)$|^application\/pdf$/i.test(m),
      'Only PNG, JPG, WEBP, or PDF files are supported'
    ),
  dataUrl: z
    .string()
    .max(2_200_000, 'Uploaded file must be 1.5 MB or smaller')
    .refine((d) => d.startsWith('data:'), 'Invalid file data'),
  uploadedAt: z.string().optional(),
});

export const employeeKycSchema = z.object({
  aadhaarNumber: z
    .string()
    .trim()
    .max(20, 'Aadhaar number is too long')
    .optional()
    .default(''),
  panNumber: z
    .string()
    .trim()
    .max(20, 'PAN number is too long')
    .transform((v) => v.toUpperCase())
    .optional()
    .default(''),
  aadhaarCard: kycDocumentSchema.nullable().optional(),
  panCard: kycDocumentSchema.nullable().optional(),
});

export const createEmployeeSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(200),
  email: z.string().trim().email().max(255).transform((v) => v.toLowerCase().trim()),
  code: z.string().min(1, 'Employee code is required').max(50),
  roleTitle: z.string().min(1).max(200).default('Team Member'),
  department: z.string().min(1).max(200).default('General'),
  dailyTargetHours: z.number().min(1).max(24).default(8),
  monthlyOffDays: z.number().min(0).max(31).optional(),
  monthlyTargetHours: z.number().min(1).max(744).optional(),
  salary: salaryStructureSchema.optional(),
  kyc: employeeKycSchema.optional(),
});

export const updateEmployeeSchema = createEmployeeSchema.partial().extend({
  isActive: z.boolean().optional(),
  salary: salaryStructureSchema.optional(),
  kyc: employeeKycSchema.optional(),
});

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;
