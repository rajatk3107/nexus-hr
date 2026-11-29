import mongoose from 'mongoose';
import { NextRequest, NextResponse } from 'next/server';
import { handleApiError, HttpError } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import { generatePayslipPdf } from '@/lib/exports/pdf';
import { computeEmployeeMonthPay } from '@/lib/services/payroll.service';
import { AttendanceDay, EmployeeProfile, type IEmployeeProfile, type OrgRole } from '@/models';
import { monthDateKeyRange, parseMonthParam } from '@/lib/validators/month';

export const runtime = 'nodejs';

const PAYSLIP_ALLOWED_ROLES: OrgRole[] = [
  'SUPER_ADMIN',
  'PAYROLL_ADMIN',
  'EMPLOYEE',
];

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string; employeeId: string }> }
) {
  try {
    const { orgId, employeeId: rawEmployeeId } = await ctx.params;
    const employeeId = rawEmployeeId.replace(/\.pdf$/i, '');

    const { auth, membership, org } = await requireOrgMembership(
      req,
      orgId,
      PAYSLIP_ALLOWED_ROLES
    );

    if (!mongoose.Types.ObjectId.isValid(employeeId)) {
      throw new HttpError(400, 'Invalid employee ID', 'INVALID_ID');
    }

    const employee = await EmployeeProfile.findOne({
      _id: employeeId,
      orgId,
    }).lean();

    if (!employee) {
      throw new HttpError(404, 'Employee not found', 'NOT_FOUND');
    }

    // Strict RBAC check: EMPLOYEE may only download their own payslip
    if (membership.role === 'EMPLOYEE') {
      if (!employee.userId || employee.userId.toString() !== auth.userId) {
        throw new HttpError(
          403,
          'Employees can only download their own payslip',
          'FORBIDDEN_PAYSLIP'
        );
      }
    }

    const now = new Date();
    const todayKey = getDateKeyInTimezone(org.timezone, now);
    const url = new URL(req.url);
    const month = parseMonthParam(url.searchParams.get('month'), todayKey.slice(0, 7));

    const monthDays = await AttendanceDay.find({
      orgId,
      employeeId: employee._id,
      dateKey: monthDateKeyRange(month),
    }).lean();

    const pay = computeEmployeeMonthPay({
      org,
      employee,
      monthDays,
      month,
      todayKey,
      now,
    });

    const pdfBytes = await generatePayslipPdf({
      org,
      employee: employee as unknown as IEmployeeProfile,
      month,
      daysPresent: pay.daysPresent,
      workedHours: pay.totalWorkedSec / 3600,
      salaryEstimate: pay.salaryEstimate,
      isMonthInProgress: month === todayKey.slice(0, 7),
    });

    const safeCode = employee.code.replace(/[^\w.-]/g, '_');
    const filename = `payslip-${safeCode}-${month}.pdf`;

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
