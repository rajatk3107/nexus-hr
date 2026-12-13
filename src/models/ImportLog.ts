import mongoose, { Schema, Document, Model } from 'mongoose';

export type ImportLogKind = 'punches' | 'revenue';
export type ImportConflictMode = 'skip' | 'replace';

/** One audit record per committed history upload. */
export interface IImportLog extends Document {
  _id: mongoose.Types.ObjectId;
  orgId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  kind: ImportLogKind;
  totalRows: number;
  savedRows: number;
  savedEmployeeDays: number;
  errorRows: number;
  conflictCount: number;
  conflictMode: ImportConflictMode | null;
  createdAt: Date;
}

const ImportLogSchema = new Schema<IImportLog>(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, required: true, enum: ['punches', 'revenue'] },
    totalRows: { type: Number, required: true },
    savedRows: { type: Number, required: true },
    savedEmployeeDays: { type: Number, required: true },
    errorRows: { type: Number, required: true },
    conflictCount: { type: Number, required: true },
    conflictMode: { type: String, enum: ['skip', 'replace', null], default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

ImportLogSchema.index({ orgId: 1, createdAt: -1 });

export const ImportLog: Model<IImportLog> =
  mongoose.models.ImportLog ||
  mongoose.model<IImportLog>('ImportLog', ImportLogSchema);
