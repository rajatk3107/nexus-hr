import mongoose, { Schema, Document, Model } from 'mongoose';

export type Currency = 'INR' | 'USD' | 'EUR' | 'GBP';

export interface IOrganization extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  slug: string;
  location: string;
  timezone: string;
  currency: Currency;
  symbol: string;
  dailyTargetHours: number;
  monthlyTargetHours: number;
  workingDaysPerMonth: number;
  includeOvertime: boolean;
  overtimeMultiplier: number;
  punchButtonPlacement: 'BESIDE_NAME' | 'INSIDE_EMPLOYEE';
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const OrganizationSchema = new Schema<IOrganization>(
  {
    name: { type: String, required: true, trim: true },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    location: { type: String, default: 'Remote', trim: true },
    timezone: { type: String, required: true, default: 'UTC' },
    currency: {
      type: String,
      required: true,
      enum: ['INR', 'USD', 'EUR', 'GBP'],
      default: 'INR',
    },
    symbol: { type: String, required: true, default: '₹' },
    dailyTargetHours: { type: Number, required: true, default: 8 },
    monthlyTargetHours: { type: Number, required: true, default: 176 },
    workingDaysPerMonth: { type: Number, required: true, default: 22 },
    includeOvertime: { type: Boolean, default: false },
    overtimeMultiplier: { type: Number, default: 1 },
    punchButtonPlacement: {
      type: String,
      enum: ['BESIDE_NAME', 'INSIDE_EMPLOYEE'],
      default: 'BESIDE_NAME',
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

export const Organization: Model<IOrganization> =
  mongoose.models.Organization ||
  mongoose.model<IOrganization>('Organization', OrganizationSchema);
