import mongoose from 'mongoose';
import { NextRequest, NextResponse } from 'next/server';
import { handleApiError, HttpError } from '@/lib/api-response';
import { ALL_ADMIN_ROLES, requireOrgMembership } from '@/lib/auth/rbac';
import { EmployeeProfile, type OrgRole } from '@/models';

export const runtime = 'nodejs';

const KYC_DOWNLOAD_ROLES: OrgRole[] = [...ALL_ADMIN_ROLES, 'EMPLOYEE'];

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

    const commaIdx = doc.dataUrl.indexOf(',');
    if (commaIdx === -1) {
      throw new HttpError(500, 'Corrupted document data', 'INVALID_DATA');
    }

    const base64 = doc.dataUrl.slice(commaIdx + 1);
    const buffer = Buffer.from(base64, 'base64');
    const safeName = doc.fileName.replace(/["\r\n]/g, '_');

    const url = new URL(req.url);
    const disposition =
      url.searchParams.get('inline') === '1' ? 'inline' : 'attachment';

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': doc.mimeType || 'application/octet-stream',
        'Content-Disposition': `${disposition}; filename="${safeName}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
