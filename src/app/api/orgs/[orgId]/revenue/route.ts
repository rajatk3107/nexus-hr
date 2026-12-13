import { NextRequest } from 'next/server';
import { handleApiError, HttpError, ok } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import { PERMISSIONS } from '@/lib/permissions';
import {
  createRevenueEntry,
  listRevenue,
  type RevenueListQuery,
} from '@/lib/services/revenue.service';
import { revenueCreateSchema } from '@/lib/validators';
import { isValidDateKey } from '@/lib/validators/revenue';
import { isValidMonthKey } from '@/lib/validators/month';

export const runtime = 'nodejs';

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await ctx.params;
    const access = await requireOrgMembership(req, orgId, [
      ...PERMISSIONS.readRevenue,
    ]);
    const sp = new URL(req.url).searchParams;
    const date = sp.get('date');
    const employeeId = sp.get('employeeId');
    const month = sp.get('month');

    let query: RevenueListQuery;
    if (date !== null && date !== '') {
      if (!isValidDateKey(date)) {
        throw new HttpError(400, 'date must be in YYYY-MM-DD format', 'INVALID_DATE');
      }
      query = { dateKey: date };
    } else if (employeeId && month && isValidMonthKey(month)) {
      query = { employeeId, month };
    } else {
      throw new HttpError(
        400,
        'Provide date=YYYY-MM-DD, or employeeId with month=YYYY-MM',
        'INVALID_QUERY'
      );
    }

    const entries = await listRevenue(access, query);
    const total =
      Math.round(entries.reduce((s, e) => s + e.amount, 0) * 100) / 100;
    return ok({ entries, total });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await ctx.params;
    const access = await requireOrgMembership(req, orgId, [
      ...PERMISSIONS.writeRevenue,
    ]);
    const input = revenueCreateSchema.parse(await req.json());
    const entry = await createRevenueEntry(access, input);
    return ok({ entry }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
