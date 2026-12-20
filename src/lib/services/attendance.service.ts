import mongoose from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { HttpError } from '@/lib/api-response';
import {
  addDaysToDateKey,
  calculateTotalUnavailableSec,
  calculateTotalWorkedSec,
  formatTimeInTimezone,
  getDateKeyInTimezone,
  hasOpenSession,
  recomputeDayTotals,
  zonedDateTimeToUtc,
  type SessionData,
} from '@/lib/domain/attendance';
import { isValidDateKey } from '@/lib/validators/revenue';
import {
  AttendanceCorrectionLog,
  AttendanceDay,
  DeskAuditLog,
  EmployeeProfile,
  type BreakReason,
  type IAttendanceDay,
  type IOrganization,
  type PunchSource,
} from '@/models';

/**
 * Flag any prior-day AttendanceDay records (dateKey < todayKey) that still
 * have an open session (outAt === null) as MISSING_PUNCH_OUT.
 */
/**
 * orgId → last todayKey for which the org-wide flagging already ran in this
 * process. Within one day the set of candidates can only shrink (new open
 * sessions are always dated today), so re-running it on every poll is waste.
 */
const flaggedOrgDays = new Map<string, string>();

export async function flagPriorMissingPunchOuts(
  orgId: string | mongoose.Types.ObjectId,
  todayKey: string,
  employeeId?: string | mongoose.Types.ObjectId
): Promise<void> {
  const orgKey = orgId.toString();
  if (flaggedOrgDays.get(orgKey) === todayKey) return;

  const query: Record<string, unknown> = {
    orgId,
    dateKey: { $lt: todayKey },
    'sessions.outAt': null,
    missingPunchFlag: false,
  };
  if (employeeId) {
    query.employeeId = employeeId;
  }

  await AttendanceDay.updateMany(query, {
    $set: {
      missingPunchFlag: true,
      dayStatus: 'MISSING_PUNCH_OUT',
    },
  });

  if (!employeeId) {
    flaggedOrgDays.set(orgKey, todayKey);
  }
}

const MAX_SESSION_MS = 24 * 3600 * 1000;

function isConcurrentWriteError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { name?: string; code?: number };
  return e.name === 'VersionError' || e.code === 11000;
}

/** Save an attendance day, mapping lost write races to a clean 409. */
async function saveDay(day: IAttendanceDay) {
  try {
    await day.save();
  } catch (error) {
    if (isConcurrentWriteError(error)) {
      throw new HttpError(
        409,
        'Another punch for this employee was just recorded. Refresh and try again.',
        'CONCURRENT_UPDATE'
      );
    }
    throw error;
  }
}

export function toSessionData(sessions: IAttendanceDay['sessions']): SessionData[] {
  return sessions.map((s) => ({
    sessionId: s.sessionId,
    inAt: s.inAt,
    outAt: s.outAt,
    workedSec: s.workedSec,
    breakReason: s.breakReason,
    breakDurationSec: s.breakDurationSec,
    recordedByUserId: s.recordedByUserId?.toString(),
    source: s.source,
    operatorName: s.operatorName,
  }));
}

export async function performPunchIn(params: {
  org: IOrganization;
  employeeId: string;
  recordedByUserId: string;
  source: PunchSource;
  operatorName?: string;
  now?: Date;
}) {
  const { org, employeeId, recordedByUserId, source, operatorName } = params;
  const now = params.now ?? new Date();
  const orgId = org._id;

  if (!mongoose.Types.ObjectId.isValid(employeeId)) {
    throw new HttpError(400, 'Invalid employee ID', 'INVALID_EMPLOYEE_ID');
  }

  const employee = await EmployeeProfile.findOne({
    _id: employeeId,
    orgId,
    isActive: true,
  });
  if (!employee) {
    throw new HttpError(404, 'Active employee not found in this organization', 'EMPLOYEE_NOT_FOUND');
  }

  const todayKey = getDateKeyInTimezone(org.timezone, now);

  // Detect and flag any prior-day forgotten punch-outs
  await flagPriorMissingPunchOuts(orgId, todayKey, employee._id);

  let day = await AttendanceDay.findOne({
    orgId,
    employeeId: employee._id,
    dateKey: todayKey,
  });

  if (!day) {
    day = new AttendanceDay({
      orgId,
      employeeId: employee._id,
      dateKey: todayKey,
      sessions: [],
      dayStatus: 'ABSENT',
      totalWorkedSec: 0,
      totalUnavailableSec: 0,
      missingPunchFlag: false,
    });
  }

  const sessionData = toSessionData(day.sessions);
  if (hasOpenSession(sessionData)) {
    throw new HttpError(409, 'Employee is already clocked in', 'ALREADY_PUNCHED_IN');
  }

  // Finalize previous break duration if returning from a non-'End of Shift' break
  if (day.sessions.length > 0) {
    const last = day.sessions[day.sessions.length - 1];
    if (last.outAt && last.breakReason && last.breakReason !== 'End of Shift') {
      const breakSec = Math.max(
        0,
        Math.floor((now.getTime() - new Date(last.outAt).getTime()) / 1000)
      );
      last.breakDurationSec = breakSec;
    }
  }

  day.sessions.push({
    sessionId: uuidv4(),
    inAt: now,
    outAt: null,
    workedSec: 0,
    breakReason: null,
    breakDurationSec: 0,
    recordedByUserId: new mongoose.Types.ObjectId(recordedByUserId),
    source,
    ...(operatorName ? { operatorName } : {}),
  });

  const totals = recomputeDayTotals(toSessionData(day.sessions));
  day.totalWorkedSec = totals.totalWorkedSec;
  day.totalUnavailableSec = totals.totalUnavailableSec;
  day.dayStatus = 'WORKING';

  await saveDay(day);

  if (source === 'DESK') {
    await DeskAuditLog.create({
      orgId,
      dateKey: todayKey,
      employeeId: employee._id,
      employeeName: employee.name,
      operatorUserId: new mongoose.Types.ObjectId(recordedByUserId),
      operatorName: operatorName || 'Desk Operator',
      action: 'PUNCH_IN',
      timestamp: now,
    });
  }

  return { day, employee, dateKey: todayKey };
}

export async function performPunchOut(params: {
  org: IOrganization;
  employeeId: string;
  breakReason: Exclude<BreakReason, null>;
  recordedByUserId: string;
  source: PunchSource;
  operatorName?: string;
  now?: Date;
}) {
  const { org, employeeId, breakReason, recordedByUserId, source, operatorName } =
    params;
  const now = params.now ?? new Date();
  const orgId = org._id;

  if (!mongoose.Types.ObjectId.isValid(employeeId)) {
    throw new HttpError(400, 'Invalid employee ID', 'INVALID_EMPLOYEE_ID');
  }

  const employee = await EmployeeProfile.findOne({
    _id: employeeId,
    orgId,
    isActive: true,
  });
  if (!employee) {
    throw new HttpError(404, 'Active employee not found in this organization', 'EMPLOYEE_NOT_FOUND');
  }

  const todayKey = getDateKeyInTimezone(org.timezone, now);
  await flagPriorMissingPunchOuts(orgId, todayKey, employee._id);

  const day = await AttendanceDay.findOne({
    orgId,
    employeeId: employee._id,
    dateKey: todayKey,
  });

  if (!day) {
    throw new HttpError(409, 'Employee has not punched in today', 'NOT_PUNCHED_IN');
  }

  const openSession = day.sessions.find((s) => s.outAt === null);
  if (!openSession) {
    throw new HttpError(409, 'Employee is not currently clocked in', 'NOT_PUNCHED_IN');
  }

  const elapsedSec = Math.max(
    1,
    Math.floor((now.getTime() - new Date(openSession.inAt).getTime()) / 1000)
  );
  openSession.outAt = now;
  openSession.workedSec = elapsedSec;
  openSession.breakReason = breakReason;
  openSession.breakDurationSec = 0;

  const totals = recomputeDayTotals(toSessionData(day.sessions));
  day.totalWorkedSec = totals.totalWorkedSec;
  day.totalUnavailableSec = totals.totalUnavailableSec;
  day.dayStatus = breakReason === 'End of Shift' ? 'CLOCKED_OUT' : 'BREAK';

  await saveDay(day);

  if (source === 'DESK') {
    await DeskAuditLog.create({
      orgId,
      dateKey: todayKey,
      employeeId: employee._id,
      employeeName: employee.name,
      operatorUserId: new mongoose.Types.ObjectId(recordedByUserId),
      operatorName: operatorName || 'Desk Operator',
      action: 'PUNCH_OUT',
      reason: breakReason,
      timestamp: now,
    });
  }

  return { day, employee, dateKey: todayKey };
}

export async function correctAttendanceDay(params: {
  orgId: string;
  dayId: string;
  sessionId: string;
  outAt: Date;
  breakReason: Exclude<BreakReason, null>;
  correctionNote: string;
  adminUserId: string;
}) {
  const { orgId, dayId, sessionId, outAt, breakReason, correctionNote, adminUserId } =
    params;

  if (!mongoose.Types.ObjectId.isValid(dayId)) {
    throw new HttpError(400, 'Invalid attendance day ID', 'INVALID_DAY_ID');
  }

  const day = await AttendanceDay.findOne({ _id: dayId, orgId });
  if (!day) {
    throw new HttpError(404, 'Attendance day record not found', 'DAY_NOT_FOUND');
  }

  const targetSession = day.sessions.find((s) => s.sessionId === sessionId);
  if (!targetSession) {
    throw new HttpError(404, 'Session not found in attendance day', 'SESSION_NOT_FOUND');
  }

  const inTime = new Date(targetSession.inAt);
  if (outAt.getTime() <= inTime.getTime()) {
    throw new HttpError(
      400,
      'Correction punch-out time must be after punch-in time',
      'INVALID_OUT_TIME'
    );
  }
  if (outAt.getTime() > Date.now()) {
    throw new HttpError(
      400,
      'Correction punch-out time cannot be in the future',
      'INVALID_OUT_TIME'
    );
  }
  if (outAt.getTime() - inTime.getTime() > MAX_SESSION_MS) {
    throw new HttpError(
      400,
      'A single session cannot be longer than 24 hours',
      'INVALID_OUT_TIME'
    );
  }
  const targetIdx = day.sessions.indexOf(targetSession);
  const nextSession = day.sessions[targetIdx + 1];
  if (nextSession && outAt.getTime() > new Date(nextSession.inAt).getTime()) {
    throw new HttpError(
      400,
      'Correction punch-out time overlaps the next punch-in of the day',
      'INVALID_OUT_TIME'
    );
  }

  const previousOutAt = targetSession.outAt ? new Date(targetSession.outAt) : null;
  const previousBreakReason = targetSession.breakReason ?? null;

  targetSession.outAt = outAt;
  targetSession.breakReason = breakReason;
  targetSession.source = 'ADMIN_CORRECTION';
  targetSession.recordedByUserId = new mongoose.Types.ObjectId(adminUserId);
  targetSession.workedSec = Math.max(
    1,
    Math.floor((outAt.getTime() - inTime.getTime()) / 1000)
  );

  const sessionData = toSessionData(day.sessions);
  const totals = recomputeDayTotals(sessionData);

  // Write back recomputed breakDurationSec & workedSec
  day.sessions.forEach((s, idx) => {
    s.workedSec = sessionData[idx].workedSec;
    s.breakDurationSec = sessionData[idx].breakDurationSec;
  });

  day.totalWorkedSec = totals.totalWorkedSec;
  day.totalUnavailableSec = totals.totalUnavailableSec;

  const stillOpen = day.sessions.some((s) => s.outAt === null);
  if (!stillOpen) {
    day.missingPunchFlag = false;
    const last = day.sessions[day.sessions.length - 1];
    day.dayStatus =
      last?.breakReason && last.breakReason !== 'End of Shift'
        ? 'BREAK'
        : 'CLOCKED_OUT';
  }
  day.correctionNote = correctionNote.trim();

  await saveDay(day);

  await AttendanceCorrectionLog.create({
    orgId: day.orgId,
    dayId: day._id,
    employeeId: day.employeeId,
    dateKey: day.dateKey,
    sessionId,
    adminUserId: new mongoose.Types.ObjectId(adminUserId),
    previousOutAt,
    newOutAt: outAt,
    previousBreakReason,
    newBreakReason: breakReason,
    note: correctionNote.trim(),
  });

  return day;
}

/**
 * Add one whole punch (in and out, wall-clock times in the org timezone) to a
 * past day, e.g. from a paper register. Today is excluded: it has the live
 * punch buttons. The new session may not overlap another one on that day.
 */
export async function addPastSession(params: {
  org: IOrganization;
  employeeId: mongoose.Types.ObjectId;
  dateKey: string;
  inTime: string;
  outTime: string;
  endsNextDay: boolean;
  breakReason: Exclude<BreakReason, null>;
  note: string;
  adminUserId: string;
  now?: Date;
}) {
  const { org, employeeId, dateKey, inTime, outTime, endsNextDay, breakReason, adminUserId } =
    params;
  const now = params.now ?? new Date();
  const note = params.note.trim();
  const todayKey = getDateKeyInTimezone(org.timezone, now);

  if (!isValidDateKey(dateKey)) {
    throw new HttpError(400, 'date must be in YYYY-MM-DD format', 'INVALID_DATE');
  }
  if (dateKey >= todayKey) {
    throw new HttpError(
      400,
      'Punches can only be added to a past day. Use Punch in / Punch out for today.',
      'PAST_DATE_ONLY'
    );
  }

  const inAt = zonedDateTimeToUtc(dateKey, inTime, org.timezone);
  const outAt = zonedDateTimeToUtc(
    endsNextDay ? addDaysToDateKey(dateKey, 1) : dateKey,
    outTime,
    org.timezone
  );
  const badTime = (message: string) => new HttpError(400, message, 'INVALID_PUNCH_TIME');
  if (outAt.getTime() <= inAt.getTime()) {
    throw badTime('Punch-out must be after punch-in. For a night shift, tick "Ends next day".');
  }
  if (outAt.getTime() > now.getTime()) {
    throw badTime('Punch-out time cannot be in the future');
  }
  if (outAt.getTime() - inAt.getTime() > MAX_SESSION_MS) {
    throw badTime('A single punch cannot be longer than 24 hours');
  }

  let day = await AttendanceDay.findOne({ orgId: org._id, employeeId, dateKey });
  if (!day) {
    day = new AttendanceDay({
      orgId: org._id,
      employeeId,
      dateKey,
      sessions: [],
      dayStatus: 'ABSENT',
      totalWorkedSec: 0,
      totalUnavailableSec: 0,
      missingPunchFlag: false,
    });
  }

  if (day.sessions.some((s) => s.outAt === null)) {
    throw new HttpError(
      409,
      'This day has a punch with no punch-out. Fix that punch-out first.',
      'OPEN_SESSION'
    );
  }
  const clash = day.sessions.find(
    (s) =>
      inAt.getTime() < new Date(s.outAt!).getTime() &&
      outAt.getTime() > new Date(s.inAt).getTime()
  );
  if (clash) {
    const t = (d: Date) => formatTimeInTimezone(d, org.timezone);
    throw new HttpError(
      400,
      `This overlaps the punch ${t(new Date(clash.inAt))} → ${t(new Date(clash.outAt!))}`,
      'PUNCH_OVERLAP'
    );
  }

  const sessionId = uuidv4();
  day.sessions.push({
    sessionId,
    inAt,
    outAt,
    workedSec: 0,
    breakReason,
    breakDurationSec: 0,
    recordedByUserId: new mongoose.Types.ObjectId(adminUserId),
    source: 'ADMIN_CORRECTION',
  });
  day.sessions.sort((a, b) => new Date(a.inAt).getTime() - new Date(b.inAt).getTime());

  const sessionData = toSessionData(day.sessions);
  const totals = recomputeDayTotals(sessionData);
  day.sessions.forEach((s, idx) => {
    s.workedSec = sessionData[idx].workedSec;
    s.breakDurationSec = sessionData[idx].breakDurationSec;
  });
  day.totalWorkedSec = totals.totalWorkedSec;
  day.totalUnavailableSec = totals.totalUnavailableSec;
  // A past day with every punch closed is over.
  day.dayStatus = 'CLOCKED_OUT';
  day.missingPunchFlag = false;
  day.correctionNote = note;

  await saveDay(day);

  await AttendanceCorrectionLog.create({
    orgId: day.orgId,
    dayId: day._id,
    employeeId: day.employeeId,
    dateKey,
    sessionId,
    action: 'ADD_SESSION',
    adminUserId: new mongoose.Types.ObjectId(adminUserId),
    previousOutAt: null,
    newInAt: inAt,
    newOutAt: outAt,
    previousBreakReason: null,
    newBreakReason: breakReason,
    note,
  });

  return day;
}

export function deriveLiveDayMetrics(
  day: IAttendanceDay | null | undefined,
  now: Date = new Date()
) {
  if (!day || day.sessions.length === 0) {
    return {
      status: 'out' as const,
      dayStatus: 'ABSENT' as const,
      workedTodaySec: 0,
      breakTodaySec: 0,
      activeSessionStart: null as string | null,
      lastBreakStart: null as string | null,
      lastBreakReason: null as string | null,
      todayPunchCount: 0,
      sessions: [],
    };
  }

  const sessionData = toSessionData(day.sessions);
  const open = sessionData.find((s) => s.outAt === null);
  const last = sessionData[sessionData.length - 1];

  const isWorking = Boolean(open);
  const isBreak =
    !isWorking &&
    Boolean(last?.outAt) &&
    Boolean(last?.breakReason) &&
    last?.breakReason !== 'End of Shift';

  const status = isWorking ? 'working' : isBreak ? 'break' : 'out';
  const workedTodaySec = calculateTotalWorkedSec(sessionData, now);
  const breakTodaySec = calculateTotalUnavailableSec(sessionData, now, true);

  return {
    status: status as 'working' | 'break' | 'out',
    dayStatus: day.dayStatus,
    workedTodaySec,
    breakTodaySec,
    activeSessionStart: open ? new Date(open.inAt).toISOString() : null,
    lastBreakStart:
      isBreak && last?.outAt ? new Date(last.outAt).toISOString() : null,
    lastBreakReason: isBreak ? last?.breakReason ?? null : null,
    todayPunchCount: day.sessions.length,
    sessions: day.sessions.map((s) => ({
      sessionId: s.sessionId,
      inAt: new Date(s.inAt).toISOString(),
      outAt: s.outAt ? new Date(s.outAt).toISOString() : null,
      workedSec: s.workedSec,
      breakReason: s.breakReason,
      breakDurationSec: s.breakDurationSec,
      source: s.source,
      operatorName: s.operatorName || null,
    })),
  };
}
