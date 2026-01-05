import { Document, Schema } from 'mongoose';
import { AIControl } from '../entities/ai-control.entity';
import { ControlNature, ControlType } from '../dto/ai-control.dto';

export type AIControlDocument = AIControl & Document;

export const AIControlSchema = new Schema<AIControlDocument>(
  {
    clause_refs: { type: [String], default: () => [] as string[] },
    title: { type: String, required: true },
    objective: { type: String, required: true },
    description: { type: String, required: true },
    type: { type: String, enum: Object.values(ControlType), required: true },
    nature: { type: String, enum: Object.values(ControlNature), required: true },
    frequency: { type: String, required: true },
    owner_role: { type: String, required: true },
    evidence: { type: [String], default: () => [] as string[] },
  },
  { timestamps: true },
);
