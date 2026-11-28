/**
 * Pure domain utility for salary & tax calculations.
 * Shared between frontend and backend — no DB or framework dependencies.
 */

export interface SalaryEarning {
  id: string;
  name: string;
  amount: number;
}

export interface SalaryDeduction {
  id: string;
  name: string;
  mode: 'fixed' | 'percent';
  value: number;
}

export interface SalaryInput {
  taxRegime?: string;
  earnings: SalaryEarning[];
  deductions: SalaryDeduction[];
}

export interface ComputedDeduction extends SalaryDeduction {
  computedAmount: number;
}

export interface SalaryResult {
  gross: number;
  totalDeductions: number;
  totalTaxOnly: number;
  net: number;
  annualCTC: number;
  effectiveTaxRate: number;
  totalDeductionRate: number;
  computedDeductions: ComputedDeduction[];
}

/**
 * Determines if a deduction is a tax item based on its name.
 * Matches: Tax, TDS, FICA, Cess, Income Tax, etc.
 */
function isTaxDeduction(name: string): boolean {
  return /tax|tds|fica|cess/i.test(name);
}

/**
 * Compute full salary breakdown from earnings and deductions.
 *
 * Rules:
 * - `gross = sum(earnings.amount)`
 * - Each deduction: `mode === 'percent' ? (gross * value) / 100 : value`
 * - `effectiveTaxRate = gross > 0 ? (taxOnlyDeductions / gross) * 100 : 0`
 * - `net = Math.max(0, gross - totalDeductions)` (never negative)
 * - `annualCTC = gross * 12`
 */
export function computeSalary(salary: SalaryInput): SalaryResult {
  const gross = (salary.earnings || []).reduce(
    (acc, e) => acc + (Number(e.amount) || 0),
    0
  );

  let totalDeductions = 0;
  let totalTaxOnly = 0;

  const computedDeductions: ComputedDeduction[] = (salary.deductions || []).map(
    (d) => {
      const computedAmount =
        d.mode === 'percent'
          ? (gross * (Number(d.value) || 0)) / 100
          : Number(d.value) || 0;

      totalDeductions += computedAmount;

      if (isTaxDeduction(d.name)) {
        totalTaxOnly += computedAmount;
      }

      return {
        id: d.id,
        name: d.name,
        mode: d.mode,
        value: Number(d.value) || 0,
        computedAmount,
      };
    }
  );

  const net = Math.max(0, gross - totalDeductions);
  const effectiveTaxRate = gross > 0 ? (totalTaxOnly / gross) * 100 : 0;
  const totalDeductionRate = gross > 0 ? (totalDeductions / gross) * 100 : 0;
  const annualCTC = gross * 12;

  return {
    gross,
    totalDeductions,
    totalTaxOnly,
    net,
    annualCTC,
    effectiveTaxRate,
    totalDeductionRate,
    computedDeductions,
  };
}

/**
 * Format a money amount with the given currency symbol and locale.
 */
export function formatMoney(
  amount: number,
  symbol: string = '₹',
  currency: string = 'INR'
): string {
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return `${symbol}${Math.round(amount).toLocaleString(locale)}`;
}
