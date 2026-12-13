import mongoose, { Schema, Document, Model } from 'mongoose';

export type RevenueSource = 'MANUAL' | 'IMPORT';

export interface IRevenueEntry extends Document {
  _id: mongoose.Types.ObjectId;
  orgId: mongoose.Types.ObjectId;
  employeeId: mongoose.Types.ObjectId;
  dateKey: string;
  /** Optional wall-clock time 'HH:MM' (org timezone) when the revenue happened. */
  time: string | null;
  amount: number;
  remark: string;
  createdByUserId: mongoose.Types.ObjectId;
  updatedByUserId: mongoose.Types.ObjectId;
  source: RevenueSource;
  createdAt: Date;
  updatedAt: Date;
}

const RevenueEntrySchema = new Schema<IRevenueEntry>(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    employeeId: { type: Schema.Types.ObjectId, ref: 'EmployeeProfile', required: true },
    dateKey: { type: String, required: true },
    time: { type: String, default: null },
    amount: { type: Number, required: true },
    remark: { type: String, default: '' },
    createdByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    source: { type: String, enum: ['MANUAL', 'IMPORT'], default: 'MANUAL' },
  },
  { timestamps: true }
);

RevenueEntrySchema.index({ orgId: 1, dateKey: 1 });
RevenueEntrySchema.index({ orgId: 1, employeeId: 1, dateKey: 1 });

export const RevenueEntry: Model<IRevenueEntry> =
  mongoose.models.RevenueEntry ||
  mongoose.model<IRevenueEntry>('RevenueEntry', RevenueEntrySchema);
