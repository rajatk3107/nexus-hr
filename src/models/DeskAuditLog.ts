import mongoose, { Schema, Document, Model } from 'mongoose';

export type DeskAction = 'PUNCH_IN' | 'PUNCH_OUT';

export interface IDeskAuditLog extends Document {
  _id: mongoose.Types.ObjectId;
  orgId: mongoose.Types.ObjectId;
  dateKey: string;
  employeeId: mongoose.Types.ObjectId;
  employeeName: string;
  operatorUserId: mongoose.Types.ObjectId;
  operatorName: string;
  action: DeskAction;
  reason?: string;
  timestamp: Date;
  createdAt: Date;
}

const DeskAuditLogSchema = new Schema<IDeskAuditLog>(
  {
    orgId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    dateKey: { type: String, required: true },
    employeeId: {
      type: Schema.Types.ObjectId,
      ref: 'EmployeeProfile',
      required: true,
    },
    employeeName: { type: String, required: true },
    operatorUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    operatorName: { type: String, required: true },
    action: {
      type: String,
      required: true,
      enum: ['PUNCH_IN', 'PUNCH_OUT'],
    },
    reason: { type: String },
    timestamp: { type: Date, required: true, default: Date.now },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

DeskAuditLogSchema.index({ orgId: 1, dateKey: 1, createdAt: -1 });

export const DeskAuditLog: Model<IDeskAuditLog> =
  mongoose.models.DeskAuditLog ||
  mongoose.model<IDeskAuditLog>('DeskAuditLog', DeskAuditLogSchema);
