import mongoose from 'mongoose';
import { HttpError } from '@/lib/api-response';
import { buildStoredKyc } from '@/lib/kyc';
import { getInitials, pickAvatarColor } from '@/lib/utils';
import type { CreateEmployeeInput } from '@/lib/validators';
import { EmployeeProfile, type IOrganization } from '@/models';

/** Starting salary for a new employee, by org currency. Editable afterwards. */
export function defaultSalaryFor(currency: string) {
  return currency === 'INR'
    ? {
        taxRegime: 'New Regime (FY 26-27)',
        earnings: [
          { id: 'e1', name: 'Basic Salary', amount: 60000 },
          { id: 'e2', name: 'House Rent Allowance (HRA)', amount: 24000 },
          { id: 'e3', name: 'Special Allowance', amount: 16000 },
        ],
        deductions: [
          { id: 'd1', name: 'EPF (Employee Share)', mode: 'fixed' as const, value: 1800 },
          { id: 'd2', name: 'Professional Tax', mode: 'fixed' as const, value: 200 },
          { id: 'd3', name: 'Income Tax (TDS)', mode: 'percent' as const, value: 10 },
        ],
      }
    : {
        taxRegime: 'Federal Standard',
        earnings: [
          { id: 'e1', name: 'Base Monthly Salary', amount: 8500 },
          { id: 'e2', name: 'Remote Office Stipend', amount: 300 },
        ],
        deductions: [
          { id: 'd1', name: 'Federal Income Tax', mode: 'percent' as const, value: 18 },
          { id: 'd2', name: 'FICA (Social Security & Medicare)', mode: 'percent' as const, value: 7.65 },
        ],
      };
}

/** 409 if the employee code is already used in this org. */
export async function assertEmployeeCodeFree(orgId: string, code: string): Promise<void> {
  if (await EmployeeProfile.exists({ orgId, code: code.trim() })) {
    throw new HttpError(
      409,
      `Employee code ${code.trim()} already exists in this organization`,
      'DUPLICATE_CODE'
    );
  }
}

type NewEmployeeInput = Pick<CreateEmployeeInput, 'name' | 'email' | 'code'> &
  Partial<Omit<CreateEmployeeInput, 'name' | 'email' | 'code'>>;

/** Create an employee record with the org's defaults filled in. */
export async function createEmployeeProfile(params: {
  org: IOrganization;
  input: NewEmployeeInput;
  userId?: mongoose.Types.ObjectId | null;
  managerUserId?: string | null;
}) {
  const { org, input } = params;
  const dailyHrs = input.dailyTargetHours ?? org.dailyTargetHours;
  const offDays = input.monthlyOffDays ?? Math.max(0, 30 - org.workingDaysPerMonth);
  const monthlyHrs =
    input.monthlyTargetHours ?? Math.max(dailyHrs, Math.round((30 - offDays) * dailyHrs));

  return EmployeeProfile.create({
    orgId: org._id,
    userId: params.userId ?? undefined,
    managerUserId: params.managerUserId ?? null,
    code: input.code.trim(),
    name: input.name.trim(),
    email: input.email,
    roleTitle: (input.roleTitle ?? 'Team Member').trim(),
    department: (input.department ?? 'General').trim(),
    avatarInitials: getInitials(input.name),
    avatarColor: pickAvatarColor(input.code + input.name),
    dailyTargetHours: dailyHrs,
    monthlyOffDays: offDays,
    monthlyTargetHours: monthlyHrs,
    isActive: true,
    salary: input.salary || defaultSalaryFor(org.currency),
    kyc: buildStoredKyc(input.kyc),
  });
}
