import mongoose, { Types } from 'mongoose';
import { HttpError } from '@/lib/api-response';
import type { OrgAuthContext } from '@/lib/auth/rbac';
import {
  assertEmployeeInScope,
  scopedEmployeeIds,
} from '@/lib/auth/scope';
import { connectDB } from '@/lib/db';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import { RevenueEntry, User, type IRevenueEntry } from '@/models';
import { monthDateKeyRange } from '@/lib/validators/month';
import type {
  RevenueCreateInput,
  RevenueUpdateInput,
} from '@/lib/validators/revenue';

export interface RevenueEntryDTO {
  id: string;
  employeeId: string;
  dateKey: string;
  time: string | null;
  amount: number;
  remark: string;
  source: 'MANUAL' | 'IMPORT';
  createdBy: { userId: string; name: string };
  updatedAt: string;
}

export type RevenueListQuery =
  | { dateKey: string }
  | { employeeId: string; month: string };

const round2 = (n: number) => Math.round(n * 100) / 100;

async function loadUserNames(ids: Types.ObjectId[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.map((i) => i.toString()))];
  if (unique.length === 0) return new Map();
  const users = await User.find({ _id: { $in: unique } })
    .select('name')
    .lean();
  return new Map(users.map((u) => [u._id.toString(), u.name]));
}

function toDTO(e: IRevenueEntry, names: Map<string, string>): RevenueEntryDTO {
  const uid = e.createdByUserId.toString();
  return {
    id: e._id.toString(),
    employeeId: e.employeeId.toString(),
    dateKey: e.dateKey,
    time: e.time ?? null,
    amount: e.amount,
    remark: e.remark ?? '',
    source: e.source,
    createdBy: { userId: uid, name: names.get(uid) ?? 'Unknown' },
    updatedAt: e.updatedAt.toISOString(),
  };
}

async function toDTOs(entries: IRevenueEntry[]): Promise<RevenueEntryDTO[]> {
  const names = await loadUserNames(entries.map((e) => e.createdByUserId));
  return entries.map((e) => toDTO(e, names));
}

function assertNotFuture(ctx: OrgAuthContext, dateKey: string) {
  const today = getDateKeyInTimezone(ctx.org.timezone, new Date());
  if (dateKey > today) {
    throw new HttpError(400, 'Revenue cannot be added for a future date', 'FUTURE_DATE');
  }
}

export async function listRevenue(
  ctx: OrgAuthContext,
  q: RevenueListQuery
): Promise<RevenueEntryDTO[]> {
  await connectDB();
  const orgId = new Types.ObjectId(ctx.org._id.toString());
  let filter: Record<string, unknown>;
  if ('dateKey' in q) {
    const ids = await scopedEmployeeIds(ctx);
    filter = { orgId, dateKey: q.dateKey };
    if (ids !== null) filter.employeeId = { $in: ids };
  } else {
    const employee = await assertEmployeeInScope(ctx, q.employeeId);
    filter = {
      orgId,
      employeeId: employee._id,
      dateKey: monthDateKeyRange(q.month),
    };
  }
  const entries = await RevenueEntry.find(filter).sort({ dateKey: -1, time: 1, createdAt: 1 });
  return toDTOs(entries);
}

export async function createRevenueEntry(
  ctx: OrgAuthContext,
  input: RevenueCreateInput
): Promise<RevenueEntryDTO> {
  const employee = await assertEmployeeInScope(ctx, input.employeeId, {
    activeOnly: true,
  });
  assertNotFuture(ctx, input.dateKey);
  const userId = new Types.ObjectId(ctx.auth.userId);
  const entry = await RevenueEntry.create({
    orgId: ctx.org._id,
    employeeId: employee._id,
    dateKey: input.dateKey,
    time: input.time ?? null,
    amount: input.amount,
    remark: (input.remark ?? '').trim(),
    createdByUserId: userId,
    updatedByUserId: userId,
    source: 'MANUAL',
  });
  return (await toDTOs([entry]))[0];
}

async function loadScopedEntry(ctx: OrgAuthContext, entryId: string) {
  const notFound = () => new HttpError(404, 'Revenue entry not found', 'NOT_FOUND');
  if (!mongoose.Types.ObjectId.isValid(entryId)) throw notFound();
  await connectDB();
  const entry = await RevenueEntry.findOne({ _id: entryId, orgId: ctx.org._id });
  if (!entry) throw notFound();
  try {
    await assertEmployeeInScope(ctx, entry.employeeId.toString());
  } catch (e) {
    if (e instanceof HttpError) throw notFound();
    throw e;
  }
  return entry;
}

export async function updateRevenueEntry(
  ctx: OrgAuthContext,
  entryId: string,
  patch: RevenueUpdateInput
): Promise<RevenueEntryDTO> {
  const entry = await loadScopedEntry(ctx, entryId);
  if (patch.dateKey !== undefined) {
    assertNotFuture(ctx, patch.dateKey);
    entry.dateKey = patch.dateKey;
  }
  if (patch.time !== undefined) entry.time = patch.time;
  if (patch.amount !== undefined) entry.amount = patch.amount;
  if (patch.remark !== undefined) entry.remark = patch.remark.trim();
  entry.updatedByUserId = new Types.ObjectId(ctx.auth.userId);
  await entry.save();
  return (await toDTOs([entry]))[0];
}

export async function deleteRevenueEntry(
  ctx: OrgAuthContext,
  entryId: string
): Promise<void> {
  const entry = await loadScopedEntry(ctx, entryId);
  await entry.deleteOne();
}

/**
 * Entries for one employee on one date, by time. No scope check: callers
 * pass an employee they have already verified the requester may see.
 */
export async function listRevenueForEmployeeDay(
  orgId: string,
  employeeId: Types.ObjectId,
  dateKey: string
): Promise<RevenueEntryDTO[]> {
  await connectDB();
  const entries = await RevenueEntry.find({
    orgId: new Types.ObjectId(orgId),
    employeeId,
    dateKey,
  }).sort({ time: 1, createdAt: 1 });
  return toDTOs(entries);
}

/** Totals per employee over a date filter. `employeeIds: null` = unrestricted. */
export async function sumRevenueByEmployee(
  orgId: string,
  dateKeyFilter: string | { $gte: string; $lte: string },
  employeeIds: Types.ObjectId[] | null
): Promise<Map<string, { total: number; count: number }>> {
  await connectDB();
  const match: Record<string, unknown> = {
    orgId: new Types.ObjectId(orgId),
    dateKey: dateKeyFilter,
  };
  if (employeeIds !== null) match.employeeId = { $in: employeeIds };
  const rows = await RevenueEntry.aggregate<{
    _id: Types.ObjectId;
    total: number;
    count: number;
  }>([
    { $match: match },
    {
      $group: {
        _id: '$employeeId',
        total: { $sum: '$amount' },
        count: { $sum: 1 },
      },
    },
  ]);
  return new Map(
    rows.map((r) => [r._id.toString(), { total: round2(r.total), count: r.count }])
  );
}

/** One employee's revenue per dateKey for a month (self-service view). */
export async function revenueByDateForEmployee(
  orgId: string,
  employeeId: Types.ObjectId,
  month: string
): Promise<Map<string, number>> {
  await connectDB();
  const rows = await RevenueEntry.aggregate<{ _id: string; total: number }>([
    {
      $match: {
        orgId: new Types.ObjectId(orgId),
        employeeId,
        dateKey: monthDateKeyRange(month),
      },
    },
    { $group: { _id: '$dateKey', total: { $sum: '$amount' } } },
  ]);
  return new Map(rows.map((r) => [r._id, round2(r.total)]));
}
