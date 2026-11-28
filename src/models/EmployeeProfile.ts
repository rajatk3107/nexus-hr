import mongoose, { Schema, Document, Model } from 'mongoose';

export interface ISalaryEarning {
  id: string;
  name: string;
  amount: number;
}

export interface ISalaryDeduction {
  id: string;
  name: string;
  mode: 'fixed' | 'percent';
  value: number;
}

export interface ISalaryStructure {
  taxRegime: string;
  earnings: ISalaryEarning[];
  deductions: ISalaryDeduction[];
}

export interface IEmployeeProfile extends Document {
  _id: mongoose.Types.ObjectId;
  orgId: mongoose.Types.ObjectId;
  userId?: mongoose.Types.ObjectId;
  code: string;
  name: string;
  email: string;
  roleTitle: string;
  department: string;
  avatarInitials: string;
  avatarColor: string;
  dailyTargetHours: number;
  monthlyTargetHours: number;
  isActive: boolean;
  salary: ISalaryStructure;
  createdAt: Date;
  updatedAt: Date;
}

const SalaryEarningSchema = new Schema<ISalaryEarning>(
  {
    id: { type: String, required: true },
    name: { type: String, required: true },
    amount: { type: Number, required: true, default: 0 },
  },
  { _id: false }
);

const SalaryDeductionSchema = new Schema<ISalaryDeduction>(
  {
    id: { type: String, required: true },
    name: { type: String, required: true },
    mode: { type: String, required: true, enum: ['fixed', 'percent'] },
    value: { type: Number, required: true, default: 0 },
  },
  { _id: false }
);

const SalaryStructureSchema = new Schema<ISalaryStructure>(
  {
    taxRegime: { type: String, required: true, default: 'New Regime (FY 26-27)' },
    earnings: { type: [SalaryEarningSchema], default: [] },
    deductions: { type: [SalaryDeductionSchema], default: [] },
  },
  { _id: false }
);

const EmployeeProfileSchema = new Schema<IEmployeeProfile>(
  {
    orgId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    code: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    roleTitle: { type: String, required: true, default: 'Team Member', trim: true },
    department: { type: String, required: true, default: 'General', trim: true },
    avatarInitials: { type: String, required: true, default: 'EM' },
    avatarColor: {
      type: String,
      required: true,
      default: 'bg-indigo-100 text-indigo-700',
    },
    dailyTargetHours: { type: Number, required: true, default: 8 },
    monthlyTargetHours: { type: Number, required: true, default: 176 },
    isActive: { type: Boolean, default: true },
    salary: { type: SalaryStructureSchema, default: () => ({}) },
  },
  { timestamps: true }
);

// Compound unique: one code per org
EmployeeProfileSchema.index({ orgId: 1, code: 1 }, { unique: true });
// Lookup by org + user
EmployeeProfileSchema.index({ orgId: 1, userId: 1 });
// Search indexes
EmployeeProfileSchema.index({ orgId: 1, isActive: 1, department: 1 });

export const EmployeeProfile: Model<IEmployeeProfile> =
  mongoose.models.EmployeeProfile ||
  mongoose.model<IEmployeeProfile>('EmployeeProfile', EmployeeProfileSchema);
