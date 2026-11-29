import {
  computeMonthlySalaryEstimate,
  computeSalary,
  type MonthlySalaryEstimate,
  type SalaryResult,
} from '@/lib/domain/salary';
import { deriveLiveDayMetrics } from '@/lib/services/attendance.service';
import type { IAttendanceDay, IEmployeeProfile, IOrganization } from '@/models';

export interface EmployeeMonthPay {
  computedSalary: SalaryResult;
  salaryEstimate: MonthlySalaryEstimate;
  totalWorkedSec: number;
  daysPresent: number;
}

/**
 * Single source of truth for "what does this employee get paid for this
 * month": used by the salary screen and the payslip PDF so they can never
 * disagree. For the current month, today's open session counts up to `now`.
 */
export function computeEmployeeMonthPay(params: {
  org: Pick<IOrganization, 'includeOvertime' | 'overtimeMultiplier'>;
  employee: Pick<IEmployeeProfile, 'salary' | 'dailyTargetHours' | 'monthlyOffDays'>;
  monthDays: IAttendanceDay[];
  month: string;
  todayKey: string;
  now?: Date;
}): EmployeeMonthPay {
  const { org, employee, monthDays, month, todayKey } = params;
  const now = params.now ?? new Date();
  const isCurrentMonth = month === todayKey.slice(0, 7);

  const todayDoc = isCurrentMonth
    ? monthDays.find((d) => d.dateKey === todayKey) || null
    : null;
  const live = deriveLiveDayMetrics(todayDoc, now);
  const priorDays = isCurrentMonth
    ? monthDays.filter((d) => d.dateKey < todayKey)
    : monthDays;

  const totalWorkedSec =
    priorDays.reduce((acc, d) => acc + (d.totalWorkedSec || 0), 0) +
    (isCurrentMonth ? live.workedTodaySec : 0);

  const computedSalary = computeSalary(employee.salary);
  const salaryEstimate = computeMonthlySalaryEstimate({
    month,
    baseSalary: computedSalary,
    dailyTargetHours: employee.dailyTargetHours,
    monthlyOffDays: employee.monthlyOffDays ?? 4,
    totalWorkedSec,
    includeOvertime: org.includeOvertime ?? false,
    overtimeMultiplier: org.overtimeMultiplier ?? 1,
  });

  return {
    computedSalary,
    salaryEstimate,
    totalWorkedSec,
    daysPresent: monthDays.filter((d) => d.sessions.length > 0).length,
  };
}
