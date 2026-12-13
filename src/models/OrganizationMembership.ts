import mongoose, { Schema, Document, Model } from 'mongoose';

export type OrgRole =
  | 'SUPER_ADMIN'
  | 'HR_ADMIN'
  | 'PAYROLL_ADMIN'
  | 'MANAGER'
  | 'EMPLOYEE'
  | 'PUNCH_OPERATOR';

export type MembershipStatus = 'ACTIVE' | 'INVITED' | 'DISABLED';

export interface IOrganizationMembership extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  orgId: mongoose.Types.ObjectId;
  role: OrgRole;
  isPrimaryAdmin: boolean;
  status: MembershipStatus;
  createdAt: Date;
  updatedAt: Date;
}

const OrganizationMembershipSchema = new Schema<IOrganizationMembership>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    orgId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    role: {
      type: String,
      required: true,
      enum: ['SUPER_ADMIN', 'HR_ADMIN', 'PAYROLL_ADMIN', 'MANAGER', 'EMPLOYEE', 'PUNCH_OPERATOR'],
    },
    isPrimaryAdmin: { type: Boolean, default: false },
    status: {
      type: String,
      required: true,
      enum: ['ACTIVE', 'INVITED', 'DISABLED'],
      default: 'ACTIVE',
    },
  },
  { timestamps: true }
);

// Compound unique index: one membership per user per org
OrganizationMembershipSchema.index({ userId: 1, orgId: 1 }, { unique: true });

export const OrganizationMembership: Model<IOrganizationMembership> =
  mongoose.models.OrganizationMembership ||
  mongoose.model<IOrganizationMembership>(
    'OrganizationMembership',
    OrganizationMembershipSchema
  );
