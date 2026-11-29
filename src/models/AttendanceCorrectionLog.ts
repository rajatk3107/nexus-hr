import mongoose, { Schema, Document, Model } from 'mongoose';

/**
 * Immutable audit trail for admin attendance corrections: who changed which
 * session, from what to what, and why. Corrections affect payroll, so the
 * history must survive later edits (AttendanceDay.correctionNote only keeps
 * the latest note).
 */
export interface IAttendanceCorrectionLog extends Document {
  _id: mongoose.Types.ObjectId;
  orgId: mongoose.Types.ObjectId;
  dayId: mongoose.Types.ObjectId;
  employeeId: mongoose.Types.ObjectId;
  dateKey: string;
  sessionId: string;
  adminUserId: mongoose.Types.ObjectId;
  previousOutAt: Date | null;
  newOutAt: Date;
  previousBreakReason: string | null;
  newBreakReason: string;
  note: string;
  createdAt: Date;
}

const AttendanceCorrectionLogSchema = new Schema<IAttendanceCorrectionLog>(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    dayId: { type: Schema.Types.ObjectId, ref: 'AttendanceDay', required: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'EmployeeProfile', required: true },
    dateKey: { type: String, required: true },
    sessionId: { type: String, required: true },
    adminUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    previousOutAt: { type: Date, default: null },
    newOutAt: { type: Date, required: true },
    previousBreakReason: { type: String, default: null },
    newBreakReason: { type: String, required: true },
    note: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

AttendanceCorrectionLogSchema.index({ orgId: 1, employeeId: 1, createdAt: -1 });
AttendanceCorrectionLogSchema.index({ dayId: 1 });

export const AttendanceCorrectionLog: Model<IAttendanceCorrectionLog> =
  mongoose.models.AttendanceCorrectionLog ||
  mongoose.model<IAttendanceCorrectionLog>(
    'AttendanceCorrectionLog',
    AttendanceCorrectionLogSchema
  );
