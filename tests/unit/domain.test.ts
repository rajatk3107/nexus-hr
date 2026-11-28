import { describe, expect, it } from 'vitest';
import {
  computeMonthlySalaryEstimate,
  computeSalary,
  getDaysInMonth,
  getPreviousMonthKey,
} from '@/lib/domain/salary';
import {
  calculateTotalUnavailableSec,
  calculateTotalWorkedSec,
  formatHM,
  formatHMS,
  hasOpenSession,
  isMissingPunchOut,
  recomputeDayTotals,
  type SessionData,
} from '@/lib/domain/attendance';

describe('Salary Domain Calculations (computeSalary)', () => {
  it('computes gross, fixed + percent deductions, effective tax rate, net, and annual CTC', () => {
    const result = computeSalary({
      taxRegime: 'New Regime (FY 26-27)',
      earnings: [
        { id: 'e1', name: 'Basic Salary', amount: 75000 },
        { id: 'e2', name: 'HRA', amount: 30000 },
        { id: 'e3', name: 'Special Allowance', amount: 25000 },
        { id: 'e4', name: 'WFH Stipend', amount: 3500 },
      ],
      deductions: [
        { id: 'd1', name: 'EPF (Employee Share)', mode: 'fixed', value: 1800 },
        { id: 'd2', name: 'Professional Tax', mode: 'fixed', value: 200 },
        { id: 'd3', name: 'Income Tax (TDS)', mode: 'percent', value: 12.5 },
      ],
    });

    expect(result.gross).toBe(133500);
    // 12.5% of 133500 = 16687.5
    // tax only = 200 (Professional Tax) + 16687.5 (TDS) = 16887.5
    // total deductions = 1800 + 200 + 16687.5 = 18687.5
    expect(result.totalDeductions).toBeCloseTo(18687.5, 2);
    expect(result.totalTaxOnly).toBeCloseTo(16887.5, 2);
    expect(result.net).toBeCloseTo(114812.5, 2);
    expect(result.annualCTC).toBe(133500 * 12);
    expect(result.effectiveTaxRate).toBeCloseTo((16887.5 / 133500) * 100, 3);
  });

  it('clamps net salary to 0 when deductions exceed gross', () => {
    const result = computeSalary({
      earnings: [{ id: 'e1', name: 'Base', amount: 1000 }],
      deductions: [
        { id: 'd1', name: 'Tax', mode: 'percent', value: 50 },
        { id: 'd2', name: 'Loan Recovery', mode: 'fixed', value: 800 },
      ],
    });

    expect(result.gross).toBe(1000);
    expect(result.totalDeductions).toBe(1300);
    expect(result.net).toBe(0);
  });

  it('handles zero gross without NaN rates', () => {
    const result = computeSalary({
      earnings: [],
      deductions: [{ id: 'd1', name: 'Income Tax', mode: 'percent', value: 10 }],
    });

    expect(result.gross).toBe(0);
    expect(result.net).toBe(0);
    expect(result.effectiveTaxRate).toBe(0);
    expect(result.totalDeductionRate).toBe(0);
  });

  it('computes monthly prorated salary estimate from daily hours, working days, and worked hours', () => {
    const base = computeSalary({
      earnings: [{ id: 'e1', name: 'Base', amount: 104000 }],
      deductions: [{ id: 'd1', name: 'Tax', mode: 'fixed', value: 4000 }],
    });
    // Nov 2026 has 30 days; 4 off days => 26 working days * 8h = 208 target hours
    expect(getDaysInMonth('2026-11')).toBe(30);
    expect(getPreviousMonthKey('2026-01')).toBe('2025-12');

    const est = computeMonthlySalaryEstimate({
      month: '2026-11',
      baseSalary: base,
      dailyTargetHours: 8,
      monthlyOffDays: 4,
      totalWorkedSec: 104 * 3600, // half of 208h
    });

    expect(est.totalWorkingDays).toBe(26);
    expect(est.targetMonthHours).toBe(208);
    expect(est.overtimeHours).toBe(0);
    expect(est.hourlyRateGross).toBeCloseTo(500, 2);
    expect(est.estimatedGross).toBeCloseTo(52000, 2);
    expect(est.estimatedNet).toBeCloseTo(50000, 2);
    expect(est.attendanceRatio).toBeCloseTo(0.5, 4);
  });

  it('tracks overtime hours and applies overtime multiplier only when enabled', () => {
    const base = computeSalary({
      earnings: [{ id: 'e1', name: 'Base', amount: 104000 }],
      deductions: [{ id: 'd1', name: 'Tax', mode: 'fixed', value: 4000 }],
    });

    // 208 target hours, 228 worked hours => 20h overtime
    const withoutOt = computeMonthlySalaryEstimate({
      month: '2026-11',
      baseSalary: base,
      dailyTargetHours: 8,
      monthlyOffDays: 4,
      totalWorkedSec: 228 * 3600,
      includeOvertime: false,
      overtimeMultiplier: 1.5,
    });

    expect(withoutOt.regularHours).toBe(208);
    expect(withoutOt.overtimeHours).toBe(20);
    expect(withoutOt.overtimeGross).toBe(0);
    expect(withoutOt.estimatedGross).toBeCloseTo(104000, 2);
    expect(withoutOt.estimatedNet).toBeCloseTo(100000, 2);

    const withSameRateOt = computeMonthlySalaryEstimate({
      month: '2026-11',
      baseSalary: base,
      dailyTargetHours: 8,
      monthlyOffDays: 4,
      totalWorkedSec: 228 * 3600,
      includeOvertime: true,
      overtimeMultiplier: 1,
    });
    expect(withSameRateOt.overtimeGross).toBeCloseTo(20 * 500, 2);
    expect(withSameRateOt.estimatedGross).toBeCloseTo(114000, 2);

    const with15xOt = computeMonthlySalaryEstimate({
      month: '2026-11',
      baseSalary: base,
      dailyTargetHours: 8,
      monthlyOffDays: 4,
      totalWorkedSec: 228 * 3600,
      includeOvertime: true,
      overtimeMultiplier: 1.5,
    });
    // 20h * 500 * 1.5 = 15,000 gross OT
    expect(with15xOt.overtimeGross).toBeCloseTo(15000, 2);
    expect(with15xOt.estimatedGross).toBeCloseTo(119000, 2);
  });
});

describe('Attendance Domain Calculations', () => {
  it('computes worked and unavailable seconds across multiple sessions excluding End of Shift', () => {
    const t0 = new Date('2026-11-28T09:00:00Z');
    const t1 = new Date('2026-11-28T13:00:00Z'); // 4h worked
    const t2 = new Date('2026-11-28T13:45:00Z'); // 45m lunch break
    const t3 = new Date('2026-11-28T17:45:00Z'); // 4h worked -> End of Shift

    const sessions: SessionData[] = [
      {
        sessionId: 's1',
        inAt: t0,
        outAt: t1,
        workedSec: 0,
        breakReason: 'Lunch Break',
        breakDurationSec: 0,
      },
      {
        sessionId: 's2',
        inAt: t2,
        outAt: t3,
        workedSec: 0,
        breakReason: 'End of Shift',
        breakDurationSec: 0,
      },
    ];

    const totals = recomputeDayTotals(sessions);
    expect(totals.totalWorkedSec).toBe(8 * 3600);
    expect(totals.totalUnavailableSec).toBe(45 * 60);
    expect(sessions[0].breakDurationSec).toBe(45 * 60);
    expect(sessions[1].breakDurationSec).toBe(0);

    expect(calculateTotalWorkedSec(sessions, t3)).toBe(8 * 3600);
    expect(calculateTotalUnavailableSec(sessions, t3)).toBe(45 * 60);
    expect(hasOpenSession(sessions)).toBe(false);
  });

  it('adds live elapsed time for open sessions and live breaks', () => {
    const inAt = new Date('2026-11-28T09:00:00Z');
    const outAt = new Date('2026-11-28T11:00:00Z');
    const nowOnBreak = new Date('2026-11-28T11:20:00Z');

    const breakSessions: SessionData[] = [
      {
        sessionId: 's1',
        inAt,
        outAt,
        workedSec: 7200,
        breakReason: 'Quick Break',
        breakDurationSec: 0,
      },
    ];

    expect(calculateTotalWorkedSec(breakSessions, nowOnBreak)).toBe(7200);
    expect(calculateTotalUnavailableSec(breakSessions, nowOnBreak, true)).toBe(
      20 * 60
    );

    const workingSessions: SessionData[] = [
      {
        sessionId: 's1',
        inAt,
        outAt: null,
        workedSec: 0,
        breakReason: null,
        breakDurationSec: 0,
      },
    ];
    expect(hasOpenSession(workingSessions)).toBe(true);
    expect(calculateTotalWorkedSec(workingSessions, outAt)).toBe(7200);
  });

  it('detects prior-day missing punch-outs and formats durations', () => {
    const openSession: SessionData[] = [
      {
        sessionId: 's1',
        inAt: new Date('2026-11-27T09:00:00Z'),
        outAt: null,
        workedSec: 0,
        breakReason: null,
        breakDurationSec: 0,
      },
    ];

    expect(isMissingPunchOut('2026-11-27', '2026-11-28', openSession)).toBe(true);
    expect(isMissingPunchOut('2026-11-28', '2026-11-28', openSession)).toBe(false);
    expect(formatHMS(3661)).toBe('01:01:01');
    expect(formatHM(5400)).toBe('1h 30m');
  });
});
