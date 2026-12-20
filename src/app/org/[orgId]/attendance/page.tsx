'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Calendar, CalendarDays, Clock, Download, Upload } from 'lucide-react';
import { apiFetch, downloadFile } from '@/lib/api-client';
import { can } from '@/lib/permissions';
import { formatHM, getDateKeyInTimezone } from '@/lib/domain/attendance';
import {
  computeLiveBreakSec,
  computeLiveWorkedSec,
  useLiveTicker,
} from '@/hooks/useLiveTicker';
import { useOrg } from '@/components/layout/OrgContext';
import { useToast } from '@/components/Providers';
import { StatusBadge } from '@/components/ui/BadgesAndModal';
import { QueryErrorState } from '@/components/ui/QueryErrorState';
import { ShimmerBlock } from '@/components/ui/Skeleton';
import { EmployeeOverviewDrawer } from '@/components/drawers/EmployeeOverviewDrawer';
import {
  EmployeeSalaryModal,
  type EditableEmployee,
} from '@/components/modals/EmployeeSalaryModal';
import { UploadHistoryModal } from '@/components/modals/UploadHistoryModal';
import {
  MissingPunchModal,
  type MissingPunchTarget,
} from '@/components/modals/MissingPunchModal';

interface AttendanceRecord {
  employeeId: string;
  code: string;
  name: string;
  roleTitle: string;
  department: string;
  avatarInitials: string;
  avatarColor: string;
  dailyTargetHours: number;
  monthlyTargetHours: number;
  daysPresent: number;
  daysAbsent: number;
  monthWorkedSec: number;
  monthBreakSec: number;
  live: {
    status: 'working' | 'break' | 'out';
    workedTodaySec: number;
    breakTodaySec: number;
    lastBreakReason: string | null;
    todayPunchCount: number;
    sessions: Array<{
      sessionId: string;
      inAt: string;
      outAt: string | null;
      workedSec: number;
      breakReason: string | null;
      breakDurationSec: number;
    }>;
  };
  missingDays: Array<{
    dayId: string;
    dateKey: string;
    sessionId: string;
    inAt: string | null;
  }>;
}

export default function AttendancePage() {
  const { org, membership } = useOrg();
  const { showToast } = useToast();
  const qc = useQueryClient();

  const defaultMonth = getDateKeyInTimezone(org.timezone).slice(0, 7);
  const [month, setMonth] = useState(defaultMonth);
  const [drawerEmpId, setDrawerEmpId] = useState<string | null>(null);
  const [editingEmp, setEditingEmp] = useState<EditableEmployee | null>(null);
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [missingTarget, setMissingTarget] = useState<MissingPunchTarget | null>(
    null
  );

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['org', org.id, 'attendance', month],
    queryFn: () =>
      apiFetch<{ month: string; todayKey: string; records: AttendanceRecord[] }>(
        `/api/orgs/${org.id}/attendance?month=${month}`
      ),
    refetchInterval: 12000,
  });

  const hasActive = Boolean(
    data?.records.some(
      (r) => r.live.status === 'working' || r.live.status === 'break'
    )
  );
  const nowMs = useLiveTicker(hasActive);

  const canUpload = can(membership.role, 'uploadHistory');
  const canResolveMissing = can(membership.role, 'correctAttendance');
  const canViewDayHistory = can(membership.role, 'viewDayHistory');

  async function handleExportCsv() {
    try {
      await downloadFile(
        `/api/orgs/${org.id}/exports/attendance.csv?month=${month}`,
        `attendance-${org.slug}-${month}.csv`
      );
      showToast(`Exported attendance CSV for ${month}`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to export CSV',
        'error'
      );
    }
  }

  function refreshAll() {
    qc.invalidateQueries({ queryKey: ['org', org.id] });
    qc.invalidateQueries({ queryKey: ['day-history', org.id] });
    qc.invalidateQueries({ queryKey: ['revenue', org.id] });
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-2">
          {canViewDayHistory && (
            <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
              <span className="px-3 py-1.5 rounded-lg bg-white text-indigo-700 shadow-xs text-xs font-bold inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" /> Full Month Totals
              </span>
              <Link
                href={`/org/${org.id}/history`}
                className="px-3 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                <CalendarDays className="w-3.5 h-3.5" /> Single Day &amp; Sales
              </Link>
            </div>
          )}
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Full Month Attendance Summary
            </h2>
            <p className="text-xs text-slate-500">
              See days worked, break time, and how everyone is tracking toward {org.monthlyTargetHours} hours.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 px-3 py-2 rounded-xl border border-indigo-100">
            <Calendar className="w-3.5 h-3.5" />
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              aria-label="Select month"
              className="bg-transparent rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 text-xs font-semibold text-indigo-700"
            />
          </div>
          {canUpload && (
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition"
            >
              <Upload className="w-3.5 h-3.5" /> Upload old records
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {isError && !data ? (
        <QueryErrorState
          title="Could not load attendance"
          error={error}
          onRetry={() => refetch()}
        />
      ) : isLoading || !data ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <ShimmerBlock
              key={n}
              className="h-36 bg-white border border-slate-200 rounded-2xl"
            />
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {data.records.map((rec) => {
            const liveTodayWorked = computeLiveWorkedSec(
              rec.live.sessions,
              nowMs
            );
            const liveTodayBreak = computeLiveBreakSec(
              rec.live.sessions,
              nowMs
            );
            const isCurrentMonth = month === data.todayKey.slice(0, 7);
            const deltaWorked = isCurrentMonth
              ? liveTodayWorked - rec.live.workedTodaySec
              : 0;
            const deltaBreak = isCurrentMonth
              ? liveTodayBreak - rec.live.breakTodaySec
              : 0;

            const monthWorkedHrs = (rec.monthWorkedSec + deltaWorked) / 3600;
            const monthBreakHrs = (rec.monthBreakSec + deltaBreak) / 3600;
            const diffHrs = monthWorkedHrs - rec.monthlyTargetHours;
            const pct = Math.min(
              100,
              Math.round((monthWorkedHrs / rec.monthlyTargetHours) * 100)
            );

            return (
              <div
                key={rec.employeeId}
                className="bg-white border border-slate-200 rounded-2xl p-4 hover:border-indigo-300 transition"
              >
                <button
                  type="button"
                  className="block w-full text-left rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  onClick={() => setDrawerEmpId(rec.employeeId)}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-10 h-10 rounded-full ${rec.avatarColor} text-xs font-bold flex items-center justify-center shrink-0`}
                      >
                        {rec.avatarInitials}
                      </div>
                      <div>
                        <div className="text-sm font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                          <span>{rec.name}</span>
                          <StatusBadge
                            status={rec.live.status}
                            reason={rec.live.lastBreakReason}
                          />
                        </div>
                        <div className="text-xs text-slate-500">
                          {rec.daysPresent} days present · {rec.daysAbsent}{' '}
                          absent/leave · {rec.live.todayPunchCount} punches today
                        </div>
                      </div>
                    </div>
                    <div className="text-left sm:text-right">
                      <div className="text-sm font-bold text-slate-900">
                        {monthWorkedHrs.toFixed(1)}h{' '}
                        <span className="text-xs font-normal text-slate-400">
                          / {rec.monthlyTargetHours}h
                        </span>
                      </div>
                      <div
                        className={`text-[11px] font-semibold ${
                          diffHrs >= 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {diffHrs >= 0
                          ? `+${diffHrs.toFixed(1)}h ahead`
                          : `${diffHrs.toFixed(1)}h remaining`}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 rounded-full"
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="mt-2.5 grid grid-cols-3 gap-2 text-xs">
                    <div className="bg-slate-50 rounded-xl px-3 py-2">
                      <span className="text-slate-500 block">Worked today</span>
                      <span className="font-bold text-slate-900">
                        {formatHM(liveTodayWorked)}
                      </span>
                    </div>
                    <div className="bg-amber-50/70 rounded-xl px-3 py-2">
                      <span className="text-amber-700 block">
                        Breaks this month
                      </span>
                      <span className="font-bold text-amber-800">
                        {monthBreakHrs.toFixed(1)}h
                      </span>
                    </div>
                    <div className="bg-indigo-50/70 rounded-xl px-3 py-2">
                      <span className="text-indigo-700 block">
                        Daily goal
                      </span>
                      <span className="font-bold text-indigo-800">
                        {rec.dailyTargetHours}h / day
                      </span>
                    </div>
                  </div>
                </button>

                {rec.missingDays.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-rose-100 flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
                      <AlertTriangle aria-hidden="true" className="w-3.5 h-3.5" />
                      Forgot to punch out on{' '}
                      {rec.missingDays.map((m) => m.dateKey).join(', ')}
                    </span>
                    {canResolveMissing && (
                      <button
                        type="button"
                        onClick={() => {
                          const m = rec.missingDays[0];
                          setMissingTarget({
                            dayId: m.dayId,
                            employeeName: rec.name,
                            dateKey: m.dateKey,
                            sessionId: m.sessionId,
                            inAt: m.inAt,
                          });
                        }}
                        className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2"
                      >
                        Add leaving time
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <EmployeeOverviewDrawer
        employeeId={drawerEmpId}
        org={org}
        userRole={membership.role}
        onClose={() => setDrawerEmpId(null)}
        onEditSalary={(emp) => {
          setEditingEmp(emp);
          setEmpModalOpen(true);
        }}
        onResolveMissing={(target) => setMissingTarget(target)}
      />

      <EmployeeSalaryModal
        open={empModalOpen}
        org={org}
        userRole={membership.role}
        employee={editingEmp}
        onClose={() => setEmpModalOpen(false)}
        onSaved={refreshAll}
      />

      <UploadHistoryModal
        open={uploadOpen}
        orgId={org.id}
        onClose={() => setUploadOpen(false)}
        onImported={refreshAll}
      />
      <MissingPunchModal
        open={Boolean(missingTarget)}
        orgId={org.id}
        timezone={org.timezone}
        target={missingTarget}
        onClose={() => setMissingTarget(null)}
        onResolved={refreshAll}
      />
    </div>
  );
}
