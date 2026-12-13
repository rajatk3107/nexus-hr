import mongoose from 'mongoose';
import { NextRequest, NextResponse } from 'next/server';
import { handleApiError, HttpError } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { assertEmployeeInScope } from '@/lib/auth/scope';
import { PERMISSIONS } from '@/lib/permissions';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import { generatePayslipPdf } from '@/lib/exports/pdf';
import { computeEmployeeMonthPay } from '@/lib/services/payroll.service';
import { AttendanceDay, EmployeeProfile, type IEmployeeProfile } from '@/models';
import { monthDateKeyRange, parseMonthParam } from '@/lib/validators/month';

export const runtime = 'nodejs';

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string; employeeId: string }> }
) {
  try {
    const { orgId, employeeId: rawEmployeeId } = await ctx.params;
    const employeeId = rawEmployeeId.replace(/\.pdf$/i, '');

    const access = await requireOrgMembership(req, orgId, [
      ...PERMISSIONS.downloadPayslip,
    ]);
    const { auth, membership, org } = access;

    // Managers only reach their own people (404 otherwise); other roles are
    // org-wide, with EMPLOYEE further limited to self below.
    let employee;
    if (membership.role === 'MANAGER') {
      // A manager may always download their own payslip, even though they are
      // not assigned to themselves; everyone else stays scoped (404).
      const own =
        mongoose.Types.ObjectId.isValid(employeeId) &&
        (await EmployeeProfile.findOne({
          orgId,
          _id: employeeId,
          userId: auth.userId,
        }).select('-kyc.aadhaarCard.dataUrl -kyc.panCard.dataUrl'));
      employee = (
        own ||
        (await assertEmployeeInScope(access, employeeId, {
          select: '-kyc.aadhaarCard.dataUrl -kyc.panCard.dataUrl',
        }))
      ).toObject();
    } else {
      employee = (
        await assertEmployeeInScope(access, employeeId, {
          select: '-kyc.aadhaarCard.dataUrl -kyc.panCard.dataUrl',
        })
      ).toObject();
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
