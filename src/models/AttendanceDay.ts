import mongoose, { Schema, Document, Model } from 'mongoose';

export type DayStatus =
  | 'WORKING'
  | 'BREAK'
  | 'CLOCKED_OUT'
  | 'ABSENT'
  | 'LEAVE'
  | 'MISSING_PUNCH_OUT';

export type BreakReason =
  | 'Lunch Break'
  | 'Quick Break'
  | 'Stepping Out'
  | 'End of Shift'
  | null;

export type PunchSource = 'SELF' | 'DESK' | 'ADMIN_CORRECTION' | 'IMPORT';

export interface ISession {
  sessionId: string;
  inAt: Date;
  outAt: Date | null;
  workedSec: number;
  breakReason: BreakReason;
  breakDurationSec: number;
  recordedByUserId?: mongoose.Types.ObjectId;
  source: PunchSource;
  operatorName?: string;
}

export interface IAttendanceDay extends Document {
  _id: mongoose.Types.ObjectId;
  orgId: mongoose.Types.ObjectId;
  employeeId: mongoose.Types.ObjectId;
  dateKey: string; // 'YYYY-MM-DD' in org timezone
  sessions: ISession[];
  dayStatus: DayStatus;
  totalWorkedSec: number;
  totalUnavailableSec: number;
  missingPunchFlag: boolean;
  correctionNote?: string;
  createdAt: Date;
  updatedAt: Date;
}

const SessionSchema = new Schema<ISession>(
  {
    sessionId: { type: String, required: true },
    inAt: { type: Date, required: true },
    outAt: { type: Date, default: null },
    workedSec: { type: Number, default: 0 },
    breakReason: {
      type: String,
      enum: ['Lunch Break', 'Quick Break', 'Stepping Out', 'End of Shift', null],
      default: null,
    },
    breakDurationSec: { type: Number, default: 0 },
    recordedByUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    source: {
      type: String,
      required: true,
      enum: ['SELF', 'DESK', 'ADMIN_CORRECTION', 'IMPORT'],
      default: 'SELF',
    },
    operatorName: { type: String },
  },
  { _id: false }
);

const AttendanceDaySchema = new Schema<IAttendanceDay>(
  {
    orgId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    employeeId: {
      type: Schema.Types.ObjectId,
      ref: 'EmployeeProfile',
      required: true,
    },
    dateKey: { type: String, required: true },
    sessions: { type: [SessionSchema], default: [] },
    dayStatus: {
      type: String,
      required: true,
      enum: [
        'WORKING',
        'BREAK',
        'CLOCKED_OUT',
        'ABSENT',
        'LEAVE',
        'MISSING_PUNCH_OUT',
      ],
      default: 'ABSENT',
    },
    totalWorkedSec: { type: Number, default: 0 },
    totalUnavailableSec: { type: Number, default: 0 },
    missingPunchFlag: { type: Boolean, default: false },
    correctionNote: { type: String },
  },
  // Versioned saves: two concurrent read-modify-save cycles on the same day
  // (double tap, desk + self punch) can't both win.
  { timestamps: true, optimisticConcurrency: true }
);

// Compound unique index: one record per employee per day per org
AttendanceDaySchema.index(
  { orgId: 1, employeeId: 1, dateKey: 1 },
  { unique: true }
);
// Monthly queries
AttendanceDaySchema.index({ orgId: 1, dateKey: 1, dayStatus: 1 });
// Missing punch lookups
AttendanceDaySchema.index({ orgId: 1, missingPunchFlag: 1 });

export const AttendanceDay: Model<IAttendanceDay> =
  mongoose.models.AttendanceDay ||
  mongoose.model<IAttendanceDay>('AttendanceDay', AttendanceDaySchema);
