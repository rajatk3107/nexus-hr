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
/** Display symbol for each supported org currency. Client-safe. */
export const CURRENCY_SYMBOLS = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
} as const;

export type SupportedCurrency = keyof typeof CURRENCY_SYMBOLS;

export function formatMoney(
  amount: number,
  symbol: string = '₹',
  currency: string = 'INR'
): string {
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return `${symbol}${Math.round(amount).toLocaleString(locale)}`;
}

/** Like formatMoney but keeps up to 2 decimals (for revenue entries). */
export function formatMoneyExact(
  amount: number,
  symbol: string = '₹',
  currency: string = 'INR'
): string {
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return `${symbol}${amount.toLocaleString(locale, { maximumFractionDigits: 2 })}`;
}

/** '2026-12-10' + '14:35' → '10 Dec 2026, 2:35 pm' (no timezone math: both are org wall-clock). */
export function formatRevenueWhen(dateKey: string, time: string | null): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const date = `${d} ${months[m - 1]} ${y}`;
  if (!time) return date;
  const [hh, mm] = time.split(':').map(Number);
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${date}, ${h12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'am' : 'pm'}`;
}

export function getDaysInMonth(monthKey: string): number {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return 30;
  }
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function getPreviousMonthKey(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  let year = Number(yStr);
  let month = Number(mStr);
  if (!Number.isFinite(year) || !Number.isFinite(month)) {
    return monthKey;
  }
  month -= 1;
  if (month < 1) {
    month = 12;
    year -= 1;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

export interface MonthlySalaryEstimate {
  month: string;
  daysInMonth: number;
  monthlyOffDays: number;
  totalWorkingDays: number;
  dailyTargetHours: number;
  targetMonthHours: number;
  workedHours: number;
  regularHours: number;
  overtimeHours: number;
  includeOvertime: boolean;
  overtimeMultiplier: number;
  hourlyRateGross: number;
  hourlyRateNet: number;
  regularGross: number;
  regularNet: number;
  overtimeGross: number;
  overtimeNet: number;
  estimatedGross: number;
  estimatedNet: number;
  attendanceRatio: number;
}

/**
 * Calculate attendance-based monthly salary estimate:
 *   regularHours = min(workedHours, targetMonthHours)
 *   overtimeHours = max(0, workedHours - targetMonthHours)
 *   estimatedSalary = regularHours * hourlyRate + (includeOvertime ? overtimeHours * hourlyRate * overtimeMultiplier : 0)
 */
export function computeMonthlySalaryEstimate(params: {
  month: string;
  baseSalary: SalaryResult;
  dailyTargetHours: number;
  monthlyOffDays: number;
  totalWorkedSec: number;
  includeOvertime?: boolean;
  overtimeMultiplier?: number;
}): MonthlySalaryEstimate {
  const {
    month,
    baseSalary,
    dailyTargetHours,
    monthlyOffDays,
    totalWorkedSec,
    includeOvertime = false,
    overtimeMultiplier = 1,
  } = params;

  const daysInMonth = getDaysInMonth(month);
  const safeOffDays = Math.max(0, Math.min(daysInMonth - 1, monthlyOffDays));
  const totalWorkingDays = Math.max(1, daysInMonth - safeOffDays);
  const safeDailyHours = Math.max(0.5, dailyTargetHours);
  const targetMonthHours = safeDailyHours * totalWorkingDays;
  const workedHours = Math.max(0, totalWorkedSec / 3600);
  const regularHours = Math.min(workedHours, targetMonthHours);
  const overtimeHours = Math.max(0, workedHours - targetMonthHours);
  const safeMultiplier = Math.max(0.5, Number(overtimeMultiplier) || 1);

  const hourlyRateGross =
    targetMonthHours > 0 ? baseSalary.gross / targetMonthHours : 0;
  const hourlyRateNet =
    targetMonthHours > 0 ? baseSalary.net / targetMonthHours : 0;

  const regularGross = Math.max(0, hourlyRateGross * regularHours);
  const regularNet = Math.max(0, hourlyRateNet * regularHours);

  const overtimeGross = includeOvertime
    ? Math.max(0, overtimeHours * hourlyRateGross * safeMultiplier)
    : 0;
  const overtimeNet = includeOvertime
    ? Math.max(0, overtimeHours * hourlyRateNet * safeMultiplier)
    : 0;

  const estimatedGross = regularGross + overtimeGross;
  const estimatedNet = regularNet + overtimeNet;
  const attendanceRatio =
    targetMonthHours > 0 ? workedHours / targetMonthHours : 0;

  return {
    month,
    daysInMonth,
    monthlyOffDays: safeOffDays,
    totalWorkingDays,
    dailyTargetHours: safeDailyHours,
    targetMonthHours,
    workedHours,
    regularHours,
    overtimeHours,
    includeOvertime,
    overtimeMultiplier: safeMultiplier,
    hourlyRateGross,
    hourlyRateNet,
    regularGross,
    regularNet,
    overtimeGross,
    overtimeNet,
    estimatedGross,
    estimatedNet,
    attendanceRatio,
  };
}
