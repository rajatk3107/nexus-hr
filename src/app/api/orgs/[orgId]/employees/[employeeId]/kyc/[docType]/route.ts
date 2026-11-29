import mongoose from 'mongoose';
import { NextRequest, NextResponse } from 'next/server';
import { handleApiError, HttpError } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { KYC_REVEAL_ROLES, readKycDocument } from '@/lib/kyc';
import { EmployeeProfile, type OrgRole } from '@/models';

export const runtime = 'nodejs';

// Identity documents: profile editors, plus the employee themself.
// Payroll Admin does not need Aadhaar/PAN scans and is excluded.
const KYC_DOWNLOAD_ROLES: OrgRole[] = [...KYC_REVEAL_ROLES, 'EMPLOYEE'];

export async function GET(
  req: NextRequest,
  ctx: {
    params: Promise<{ orgId: string; employeeId: string; docType: string }>;
  }
) {
  try {
    const { orgId, employeeId, docType } = await ctx.params;

    if (docType !== 'aadhaarCard' && docType !== 'panCard') {
      throw new HttpError(400, 'Invalid document type', 'INVALID_DOC_TYPE');
    }

    const { auth, membership } = await requireOrgMembership(
      req,
      orgId,
      KYC_DOWNLOAD_ROLES
    );

    if (!mongoose.Types.ObjectId.isValid(employeeId)) {
      throw new HttpError(400, 'Invalid employee ID', 'INVALID_ID');
    }

    const employee = await EmployeeProfile.findOne({
      _id: employeeId,
      orgId,
    })
      .select('userId kyc')
      .lean();

    if (!employee) {
      throw new HttpError(404, 'Employee not found', 'NOT_FOUND');
    }

    if (membership.role === 'EMPLOYEE') {
      if (!employee.userId || employee.userId.toString() !== auth.userId) {
        throw new HttpError(
          403,
          'Employees can only access their own documents',
          'FORBIDDEN_DOCUMENT'
        );
      }
    }

    const doc = employee.kyc?.[docType];
    if (!doc || !doc.dataUrl) {
      throw new HttpError(404, 'Document not uploaded', 'DOC_NOT_FOUND');
    }

    const file = readKycDocument(doc);
    if (!file) {
      throw new HttpError(500, 'Corrupted document data', 'INVALID_DATA');
    }

    const safeName = file.fileName.replace(/[^\w.\- ]/g, '_');
    const url = new URL(req.url);
    const disposition =
      url.searchParams.get('inline') === '1' ? 'inline' : 'attachment';

    return new NextResponse(new Uint8Array(file.bytes), {
      status: 200,
      headers: {
        'Content-Type': file.mimeType || 'application/octet-stream',
        'Content-Disposition': `${disposition}; filename="${safeName}"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        // Even if opened inline, the document can't run scripts on our origin.
        'Content-Security-Policy': "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
