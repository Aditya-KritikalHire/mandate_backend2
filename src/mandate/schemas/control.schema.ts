import { Document, Schema } from 'mongoose';
import { Control } from '../entities/control.entity';

export type ControlDocument = Control & Document;

export const ControlSchema = new Schema<ControlDocument>(
  {
    description: { type: String, required: true },
    mandateId: { type: String, required: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
