import { Document, Schema } from 'mongoose';
import { Control } from '../entities/control.entity';

export type ControlDocument = Control & Document;

const historyEntrySchema = new Schema(
  {
    changed_at: { type: Date, default: () => new Date() },
    change_summary: { type: String },
    previous: { type: Schema.Types.Mixed },
    next: { type: Schema.Types.Mixed },
  },
  { _id: false },
);

export const ControlSchema = new Schema<ControlDocument>(
  {
    description: { type: String },
    mandateId: { type: String },
    isActive: { type: Boolean, default: true },
    control_key: { type: String },
    reference_number: { type: String },
    clause_refs: { type: [String], default: () => [] as string[] },
    title: { type: String },
    objective: { type: String },
    type: { type: String },
    nature: { type: String },
    frequency: { type: String },
    owner_role: { type: String },
    evidence: { type: [String], default: () => [] as string[] },
    source: { type: String },
    last_seen_run_id: { type: String },
    updated_at: { type: Date },
    created_at: { type: Date },
    history: { type: [historyEntrySchema], default: () => [] as unknown[] },
  },
  { timestamps: true },
);
