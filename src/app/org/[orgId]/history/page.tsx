'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, CalendarDays, ChevronDown, ChevronRight, Clock, Upload } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { can } from '@/lib/permissions';
import {
  addDaysToDateKey,
  formatHM,
  formatTimeInTimezone,
  getDateKeyInTimezone,
} from '@/lib/domain/attendance';
import { formatMoneyExact, formatRevenueWhen } from '@/lib/domain/salary';
import { isValidDateKey } from '@/lib/validators/revenue';
import { useOrg } from '@/components/layout/OrgContext';
import { useToast } from '@/components/Providers';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { MonthCalendar } from '@/components/ui/MonthCalendar';
import { QueryErrorState } from '@/components/ui/QueryErrorState';
import { PageShimmerSkeleton } from '@/components/ui/Skeleton';
import { RevenueEntryForm } from '@/components/revenue/RevenueEntryForm';
import { RevenueList } from '@/components/revenue/RevenueList';
import { UploadHistoryModal } from '@/components/modals/UploadHistoryModal';
import { DAY_STATUS_LABEL, DAY_STATUS_STYLE } from '@/components/history/day-status';
import {
  MissingPunchModal,
  type MissingPunchTarget,
} from '@/components/modals/MissingPunchModal';
import type {
  DayHistory,
  DayHistoryRow,
} from '@/lib/services/day-history.service';
import type { RevenueEntryDTO } from '@/lib/services/revenue.service';

const STATUS_LABEL = DAY_STATUS_LABEL;
const STATUS_STYLE = DAY_STATUS_STYLE;

export default function HistoryPage() {
  return (
    <Suspense fallback={<PageShimmerSkeleton />}>
      <HistoryContent />
    </Suspense>
  );
}

function HistoryContent() {
  const { org, membership } = useOrg();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const qc = useQueryClient();
  const { showToast } = useToast();

  const todayKey = getDateKeyInTimezone(org.timezone, new Date());
  const rawDate = searchParams.get('date');
  const date =
    rawDate && isValidDateKey(rawDate) && rawDate <= todayKey
      ? rawDate
      : todayKey;

  const canWrite = can(membership.role, 'writeRevenue');
  const canCorrect = can(membership.role, 'correctAttendance');
  const canReadRevenue = can(membership.role, 'readRevenue');

  const canUpload = can(membership.role, 'uploadHistory');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [calOpen, setCalOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [form, setForm] = useState<{
    employeeId: string;
    entry?: RevenueEntryDTO;
  } | null>(null);
  const [deleting, setDeleting] = useState<RevenueEntryDTO | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [missingTarget, setMissingTarget] = useState<MissingPunchTarget | null>(
    null
  );

  const history = useQuery({
    queryKey: ['day-history', org.id, date],
    queryFn: () =>
      apiFetch<DayHistory>(`/api/orgs/${org.id}/day-history?date=${date}`),
    refetchInterval: date === todayKey ? 15000 : false,
  });

  const revenue = useQuery({
    queryKey: ['revenue', org.id, 'date', date],
    queryFn: () =>
      apiFetch<{ entries: RevenueEntryDTO[]; total: number }>(
        `/api/orgs/${org.id}/revenue?date=${date}`
      ),
    enabled: canReadRevenue && expanded !== null,
  });

  function setDate(next: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.set('date', next);
    router.replace(`${pathname}?${params.toString()}`);
    setExpanded(null);
    setForm(null);
    setCalOpen(false);
  }

  function refreshAll() {
    qc.invalidateQueries({ queryKey: ['day-history', org.id] });
    qc.invalidateQueries({ queryKey: ['revenue', org.id] });
    qc.invalidateQueries({ queryKey: ['org', org.id] });
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await apiFetch(`/api/orgs/${org.id}/revenue/${deleting.id}`, {
        method: 'DELETE',
      });
      showToast('Revenue deleted');
      setDeleting(null);
      refreshAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete', 'error');
    } finally {
      setDeleteBusy(false);
    }
  }

  const data = history.data;
  if (history.isError && !data) {
    return (
      <QueryErrorState
        title="Could not load day history"
        error={history.error}
        onRetry={() => history.refetch()}
      />
    );
  }
  if (history.isLoading || !data) return <PageShimmerSkeleton />;

  const money = (n: number) => formatMoneyExact(n, org.symbol, org.currency);
  const entriesByEmployee = new Map<string, RevenueEntryDTO[]>();
  for (const e of revenue.data?.entries ?? []) {
    const list = entriesByEmployee.get(e.employeeId) ?? [];
    list.push(e);
    entriesByEmployee.set(e.employeeId, list);
  }
  const totalPunches = data.rows.reduce((a, r) => a + r.punchCount, 0);
  const visibleWorkedSec = data.rows.reduce((a, r) => a + r.workedSec, 0);
  const colSpan = 8;

  function fixPunch(row: DayHistoryRow) {
    const open = row.sessions.find((s) => !s.outAt) ?? row.sessions[0];
    if (!row.dayId || !open) return;
    setMissingTarget({
      dayId: row.dayId,
      employeeName: row.name,
      dateKey: data!.dateKey,
      sessionId: open.sessionId,
      inAt: open.inAt,
    });
  }

  const prevDate = addDaysToDateKey(date, -1);
  const nextDate = addDaysToDateKey(date, 1);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
            <Link
              href={`/org/${org.id}/attendance`}
              className="px-3 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 transition"
            >
              <Clock className="w-3.5 h-3.5" /> Full Month Totals
            </Link>
            <span className="px-3 py-1.5 rounded-lg bg-white text-indigo-700 shadow-xs text-xs font-bold inline-flex items-center gap-1.5">
              <CalendarDays className="w-3.5 h-3.5" /> Single Day &amp; Sales
            </span>
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {data.dateKey === todayKey ? `Today (${data.dateKey})` : data.dateKey}
            </h2>
            <p className="text-xs text-slate-500">
              {data.totals.present} of {data.totals.activeEmployees} came to work ·{' '}
              {formatHM(data.totals.workedSec)} worked
              {canReadRevenue ? ` · ${money(data.totals.revenue)} sales` : ''}
            </p>
          </div>
        </div>
        <div className="relative flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setDate(prevDate)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            &lsaquo; Day before
          </button>
          <button
            type="button"
            disabled={nextDate > todayKey}
            onClick={() => setDate(nextDate)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold text-slate-700"
          >
            Day after &rsaquo;
          </button>
          <button
            type="button"
            onClick={() => setCalOpen((o) => !o)}
            aria-expanded={calOpen}
            className="min-h-[38px] inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 px-3 py-1.5 rounded-xl border border-indigo-100"
          >
            <Calendar className="w-3.5 h-3.5" /> Pick date
          </button>
          {canUpload && (
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="min-h-[38px] inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 px-3 py-1.5 rounded-xl"
            >
              <Upload className="w-3.5 h-3.5" /> Upload old records
            </button>
          )}
          {calOpen && (
            <div className="absolute right-0 top-full mt-2 z-20">
              <MonthCalendar value={date} maxDateKey={todayKey} onChange={setDate} />
            </div>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-slate-600 bg-slate-50 border-b border-slate-200">
              <th className="p-3.5 w-8" />
              <th className="p-3.5 font-semibold">Person</th>
              <th className="p-3.5 font-semibold">Came in</th>
              <th className="p-3.5 font-semibold">Left</th>
              <th className="p-3.5 font-semibold">Hours</th>
              <th className="p-3.5 font-semibold">Punches</th>
              <th className="p-3.5 font-semibold">Sales</th>
              <th className="p-3.5 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.length === 0 && (
              <tr>
                <td colSpan={colSpan} className="p-8 text-center text-slate-400">
                  No employees to show for this day.
                </td>
              </tr>
            )}
            {data.rows.map((r) => {
              const open = expanded === r.employeeId;
              const entries = entriesByEmployee.get(r.employeeId) ?? [];
              return (
                <React.Fragment key={r.employeeId}>
                  <tr className="border-b border-slate-50 hover:bg-slate-50">
                    <td className="p-3">
                      <button
                        type="button"
                        aria-label={`${open ? 'Collapse' : 'Expand'} ${r.name}`}
                        aria-expanded={open}
                        onClick={() => setExpanded(open ? null : r.employeeId)}
                        className="text-slate-500"
                      >
                        {open ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </button>
                    </td>
                    <td
                      className="p-3 cursor-pointer"
                      onClick={() => setExpanded(open ? null : r.employeeId)}
                    >
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-8 h-8 rounded-full ${r.avatarColor} text-[11px] font-bold flex items-center justify-center shrink-0`}
                        >
                          {r.avatarInitials}
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900">{r.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {r.code} · {r.department}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="p-3">
                      {r.firstInAt ? formatTimeInTimezone(r.firstInAt, org.timezone) : '—'}
                    </td>
                    <td className="p-3">
                      {r.lastOutAt ? formatTimeInTimezone(r.lastOutAt, org.timezone) : '—'}
                    </td>
                    <td className="p-3 font-mono">{formatHM(r.workedSec)}</td>
                    <td className="p-3">{r.punchCount}</td>
                    <td className="p-3">{canReadRevenue ? money(r.revenueTotal) : '—'}</td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded-md font-semibold ${STATUS_STYLE[r.status]}`}
                      >
                        {STATUS_LABEL[r.status]}
                      </span>
                    </td>
                  </tr>
                  {open && (
                    <tr className="border-b border-slate-100 bg-slate-50/60">
                      <td colSpan={colSpan} className="p-4">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                              Sessions
                            </h4>
                            {r.sessions.length === 0 ? (
                              <div className="text-slate-400">No punches.</div>
                            ) : (
                              r.sessions.map((s, i) => (
                                <div
                                  key={s.sessionId}
                                  className="p-2.5 rounded-xl bg-white border border-slate-200 flex justify-between gap-2"
                                >
                                  <span>
                                    #{i + 1}: {formatTimeInTimezone(s.inAt, org.timezone)} →{' '}
                                    {s.outAt
                                      ? formatTimeInTimezone(s.outAt, org.timezone)
                                      : 'Active'}
                                  </span>
                                  {s.breakReason && (
                                    <span className="text-amber-700">{s.breakReason}</span>
                                  )}
                                </div>
                              ))
                            )}
                            {r.status === 'MISSING_PUNCH_OUT' && canCorrect && (
                              <button
                                type="button"
                                onClick={() => fixPunch(r)}
                                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold"
                              >
                                Fix punch-out
                              </button>
                            )}
                          </div>
                          {canReadRevenue && (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between">
                                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                  Revenue
                                </h4>
                                {canWrite && !form && (
                                  <button
                                    type="button"
                                    onClick={() => setForm({ employeeId: r.employeeId })}
                                    className="font-semibold text-indigo-600 hover:underline"
                                  >
                                    + Add revenue
                                  </button>
                                )}
                              </div>
                              {form?.employeeId === r.employeeId && (
                                <RevenueEntryForm
                                  orgId={org.id}
                                  employeeId={r.employeeId}
                                  defaultDateKey={data.dateKey}
                                  todayKey={todayKey}
                                  timezone={org.timezone}
                                  entry={form.entry}
                                  onSaved={() => {
                                    setForm(null);
                                    refreshAll();
                                  }}
                                  onCancel={() => setForm(null)}
                                />
                              )}
                              <RevenueList
                                entries={entries}
                                symbol={org.symbol}
                                currency={org.currency}
                                canWrite={canWrite}
                                onEdit={(e) =>
                                  setForm({ employeeId: r.employeeId, entry: e })
                                }
                                onDelete={setDeleting}
                              />
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="font-bold text-slate-900 bg-slate-50">
              <td className="p-3" />
              <td className="p-3">Total</td>
              <td className="p-3" />
              <td className="p-3" />
              <td className="p-3 font-mono">
                {formatHM(data.totals.workedSec)}
                {Math.round(data.totals.workedSec) !== Math.round(visibleWorkedSec) && (
                  <span className="block font-sans text-[10px] font-normal text-slate-500">
                    includes inactive employees
                  </span>
                )}
              </td>
              <td className="p-3">{totalPunches}</td>
              <td className="p-3">{canReadRevenue ? money(data.totals.revenue) : '—'}</td>
              <td className="p-3">
                {data.totals.present} of {data.totals.activeEmployees} present
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <UploadHistoryModal
        open={uploadOpen}
        orgId={org.id}
        onClose={() => setUploadOpen(false)}
        onImported={refreshAll}
      />
      <MissingPunchModal
        open={missingTarget !== null}
        orgId={org.id}
        timezone={org.timezone}
        target={missingTarget}
        onClose={() => setMissingTarget(null)}
        onResolved={() => {
          setMissingTarget(null);
          refreshAll();
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        title="Delete this revenue entry?"
        description={
          deleting ? `${formatRevenueWhen(deleting.dateKey, deleting.time)} · ${money(deleting.amount)}` : undefined
        }
        confirmLabel="Delete"
        busy={deleteBusy}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
