import { NextRequest } from 'next/server';
import { handleApiError, HttpError, ok } from '@/lib/api-response';
import { requireOrgMembership } from '@/lib/auth/rbac';
import type { ImportKind } from '@/lib/imports/history-rows';
import { PERMISSIONS } from '@/lib/permissions';
import {
  commitImport,
  MAX_CSV_CHARS,
  previewImport,
} from '@/lib/services/import.service';
import { importRequestSchema } from '@/lib/validators';

export const runtime = 'nodejs';

const KINDS: readonly ImportKind[] = ['punches', 'revenue'];

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ orgId: string; kind: string }> }
) {
  try {
    const { orgId, kind } = await ctx.params;
    const access = await requireOrgMembership(req, orgId, [
      ...PERMISSIONS.uploadHistory,
    ]);
    if (!KINDS.includes(kind as ImportKind)) {
      throw new HttpError(404, 'Not found', 'NOT_FOUND');
    }
    const raw = await req.json().catch(() => {
      throw new HttpError(400, 'Request body must be JSON', 'INVALID_JSON');
    });
    const body = importRequestSchema.parse(raw);
    if (body.csv.length > MAX_CSV_CHARS) {
      throw new HttpError(413, 'File is too large (limit is 1 MB)', 'FILE_TOO_LARGE');
    }

    if (body.mode === 'preview') {
      return ok(await previewImport(access, kind as ImportKind, body.csv));
    }
    return ok(
      await commitImport(access, kind as ImportKind, body.csv, body.conflictMode)
    );
  } catch (error) {
    return handleApiError(error);
  }
}
