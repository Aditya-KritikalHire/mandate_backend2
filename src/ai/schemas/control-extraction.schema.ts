import { Document, Schema } from 'mongoose';
import { ControlExtraction } from '../entities/control-extraction.entity';

export type ControlExtractionDocument = ControlExtraction & Document;

const aiControlSchema = new Schema(
  {
    clause_refs: { type: [String], default: () => [] as string[] },
    title: { type: String },
    objective: { type: String },
    description: { type: String },
    type: { type: String },
  },
  { _id: false },
);

export const ControlExtractionSchema: Schema = new Schema(
  {
    reference_number: { type: String },
    effective_from: { type: String },
    input_hash: { type: String },
    controls: { type: [aiControlSchema], default: () => [] as unknown[] },
  },
  { timestamps: true },
);
