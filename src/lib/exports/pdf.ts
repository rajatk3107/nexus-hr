import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { computeSalary, type MonthlySalaryEstimate } from '@/lib/domain/salary';
import type { IEmployeeProfile, IOrganization } from '@/models';

function pdfCurrencyPrefix(currency: string): string {
  switch (currency) {
    case 'INR':
      return 'INR ';
    case 'USD':
      return '$';
    case 'EUR':
      return 'EUR ';
    case 'GBP':
      return 'GBP ';
    default:
      return `${currency} `;
  }
}

function formatPdfMoney(amount: number, currency: string): string {
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return `${pdfCurrencyPrefix(currency)}${Math.round(amount).toLocaleString(locale)}`;
}

// Strip non-WinAnsi characters so StandardFonts never throws
function sanitizePdfText(text: string): string {
  return String(text ?? '').replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

export async function generatePayslipPdf(params: {
  org: IOrganization;
  employee: IEmployeeProfile;
  month: string;
  daysPresent: number;
  workedHours: number;
  /** Attendance-based pay for the month (same figure the salary screen shows). */
  salaryEstimate: MonthlySalaryEstimate;
  isMonthInProgress?: boolean;
}): Promise<Uint8Array> {
  const {
    org,
    employee,
    month,
    daysPresent,
    workedHours,
    salaryEstimate: est,
    isMonthInProgress = false,
  } = params;
  const calc = computeSalary(employee.salary);

  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]); // A4
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const slate900 = rgb(0.059, 0.09, 0.165);
  const slate600 = rgb(0.278, 0.333, 0.412);
  const slate400 = rgb(0.58, 0.639, 0.722);
  const slate100 = rgb(0.945, 0.961, 0.976);
  const indigo600 = rgb(0.31, 0.275, 0.898);
  const rose700 = rgb(0.745, 0.071, 0.235);
  const white = rgb(1, 1, 1);

  const margin = 48;
  const width = 595.28 - margin * 2;
  let y = 790;

  // Header Banner
  page.drawRectangle({
    x: margin,
    y: y - 58,
    width,
    height: 70,
    color: slate900,
  });

  page.drawText(sanitizePdfText(org.name), {
    x: margin + 18,
    y: y - 16,
    size: 16,
    font: fontBold,
    color: white,
  });

  page.drawText(
    sanitizePdfText(`${org.location} | Currency: ${org.currency} | Payslip: ${month}`),
    {
      x: margin + 18,
      y: y - 36,
      size: 9.5,
      font: fontRegular,
      color: rgb(0.8, 0.84, 0.9),
    }
  );

  page.drawText('PAYSLIP', {
    x: margin + width - 85,
    y: y - 24,
    size: 13,
    font: fontBold,
    color: rgb(0.647, 0.706, 0.988),
  });

  y -= 86;

  // Employee Details Box
  page.drawRectangle({
    x: margin,
    y: y - 78,
    width,
    height: 82,
    color: slate100,
  });

  const leftColX = margin + 14;
  const rightColX = margin + width / 2 + 10;

  page.drawText('EMPLOYEE DETAILS', {
    x: leftColX,
    y: y - 12,
    size: 8,
    font: fontBold,
    color: indigo600,
  });

  page.drawText(sanitizePdfText(`Name: ${employee.name} (${employee.code})`), {
    x: leftColX,
    y: y - 28,
    size: 10,
    font: fontBold,
    color: slate900,
  });

  page.drawText(sanitizePdfText(`Role: ${employee.roleTitle} | ${employee.department}`), {
    x: leftColX,
    y: y - 44,
    size: 9,
    font: fontRegular,
    color: slate600,
  });

  page.drawText(sanitizePdfText(`Email: ${employee.email}`), {
    x: leftColX,
    y: y - 60,
    size: 9,
    font: fontRegular,
    color: slate600,
  });

  page.drawText('ATTENDANCE & TAX REGIME', {
    x: rightColX,
    y: y - 12,
    size: 8,
    font: fontBold,
    color: indigo600,
  });

  page.drawText(sanitizePdfText(`Tax Regime: ${employee.salary.taxRegime}`), {
    x: rightColX,
    y: y - 28,
    size: 9.5,
    font: fontBold,
    color: slate900,
  });

  page.drawText(
    sanitizePdfText(`Days Present: ${daysPresent} | Worked: ${workedHours.toFixed(1)}h`),
    {
      x: rightColX,
      y: y - 44,
      size: 9,
      font: fontRegular,
      color: slate600,
    }
  );

  page.drawText(
    sanitizePdfText(`Monthly Target: ${employee.monthlyTargetHours}h`),
    {
      x: rightColX,
      y: y - 60,
      size: 9,
      font: fontRegular,
      color: slate600,
    }
  );

  y -= 108;

  // Earnings Table Header
  page.drawText('EARNINGS', {
    x: margin,
    y,
    size: 10,
    font: fontBold,
    color: slate900,
  });
  page.drawText('AMOUNT', {
    x: margin + width - 90,
    y,
    size: 10,
    font: fontBold,
    color: slate900,
  });
  y -= 8;
  page.drawLine({
    start: { x: margin, y },
    end: { x: margin + width, y },
    thickness: 1,
    color: slate400,
  });
  y -= 18;

  for (const e of employee.salary.earnings) {
    page.drawText(sanitizePdfText(e.name), {
      x: margin + 4,
      y,
      size: 9.5,
      font: fontRegular,
      color: slate600,
    });
    page.drawText(formatPdfMoney(e.amount, org.currency), {
      x: margin + width - 90,
      y,
      size: 9.5,
      font: fontBold,
      color: slate900,
    });
    y -= 18;
  }

  page.drawLine({
    start: { x: margin, y: y + 6 },
    end: { x: margin + width, y: y + 6 },
    thickness: 0.75,
    color: slate400,
  });
  y -= 8;
  page.drawText('Gross Monthly Earnings', {
    x: margin + 4,
    y,
    size: 10,
    font: fontBold,
    color: slate900,
  });
  page.drawText(formatPdfMoney(calc.gross, org.currency), {
    x: margin + width - 90,
    y,
    size: 10,
    font: fontBold,
    color: indigo600,
  });

  y -= 32;

  // Deductions Table Header
  page.drawText('TAXES & DEDUCTIONS', {
    x: margin,
    y,
    size: 10,
    font: fontBold,
    color: slate900,
  });
  page.drawText('AMOUNT', {
    x: margin + width - 90,
    y,
    size: 10,
    font: fontBold,
    color: slate900,
  });
  y -= 8;
  page.drawLine({
    start: { x: margin, y },
    end: { x: margin + width, y },
    thickness: 1,
    color: slate400,
  });
  y -= 18;

  for (const d of calc.computedDeductions) {
    const label =
      d.mode === 'percent' ? `${d.name} (${d.value}%)` : d.name;
    page.drawText(sanitizePdfText(label), {
      x: margin + 4,
      y,
      size: 9.5,
      font: fontRegular,
      color: slate600,
    });
    page.drawText(`-${formatPdfMoney(d.computedAmount, org.currency)}`, {
      x: margin + width - 90,
      y,
      size: 9.5,
      font: fontBold,
      color: rose700,
    });
    y -= 18;
  }

  page.drawLine({
    start: { x: margin, y: y + 6 },
    end: { x: margin + width, y: y + 6 },
    thickness: 0.75,
    color: slate400,
  });
  y -= 8;
  page.drawText(
    `Total Deductions (Eff. Tax Rate: ${calc.effectiveTaxRate.toFixed(1)}%)`,
    {
      x: margin + 4,
      y,
      size: 10,
      font: fontBold,
      color: slate900,
    }
  );
  page.drawText(`-${formatPdfMoney(calc.totalDeductions, org.currency)}`, {
    x: margin + width - 90,
    y,
    size: 10,
    font: fontBold,
    color: rose700,
  });

  y -= 42;

  // Net Payout Summary Box
  page.drawRectangle({
    x: margin,
    y: y - 42,
    width,
    height: 54,
    color: slate100,
  });

  page.drawText('STANDARD MONTHLY NET (FULL ATTENDANCE)', {
    x: margin + 16,
    y: y - 14,
    size: 9,
    font: fontBold,
    color: slate600,
  });
  page.drawText(`Annual CTC: ${formatPdfMoney(calc.annualCTC, org.currency)}`, {
    x: margin + 16,
    y: y - 30,
    size: 9,
    font: fontRegular,
    color: slate600,
  });

  page.drawText(formatPdfMoney(calc.net, org.currency), {
    x: margin + width - 140,
    y: y - 22,
    size: 13,
    font: fontBold,
    color: slate900,
  });

  y -= 66;

  // Attendance-based payable amount (matches the in-app salary estimate)
  page.drawRectangle({
    x: margin,
    y: y - 58,
    width,
    height: 70,
    color: slate900,
  });
  page.drawText(sanitizePdfText(`NET PAYABLE FOR ${month}`), {
    x: margin + 16,
    y: y - 12,
    size: 9,
    font: fontBold,
    color: rgb(0.647, 0.706, 0.988),
  });
  page.drawText(
    sanitizePdfText(
      `Worked ${est.workedHours.toFixed(1)}h of ${est.targetMonthHours.toFixed(1)}h target` +
        (est.includeOvertime && est.overtimeHours > 0
          ? ` | Overtime ${est.overtimeHours.toFixed(1)}h at ${est.overtimeMultiplier}x`
          : '')
    ),
    { x: margin + 16, y: y - 28, size: 8.5, font: fontRegular, color: white }
  );
  page.drawText(
    sanitizePdfText(
      `Gross payable ${formatPdfMoney(est.estimatedGross, org.currency)}` +
        (isMonthInProgress ? ' | Estimate: month in progress' : '')
    ),
    { x: margin + 16, y: y - 42, size: 8.5, font: fontRegular, color: rgb(0.8, 0.84, 0.9) }
  );
  page.drawText(formatPdfMoney(est.estimatedNet, org.currency), {
    x: margin + width - 140,
    y: y - 30,
    size: 16,
    font: fontBold,
    color: rgb(0.431, 0.906, 0.718),
  });

  // Footer
  page.drawText(
    'Generated by NexusHR Workforce OS. Computer-generated payslip.',
    {
      x: margin,
      y: 48,
      size: 8,
      font: fontRegular,
      color: slate400,
    }
  );

  return doc.save();
}
