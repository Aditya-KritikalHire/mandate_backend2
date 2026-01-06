import { Document, Schema, SchemaDefinition } from 'mongoose';
import { Mandate } from '../entities/mandate.entity';

export type MandateDocument = Mandate & Document;

const mandateDefinition: SchemaDefinition<MandateDocument> = {
  rbiCircularNumber: { type: String },
  referenceNumber: { type: String },
  dateOfIssue: { type: String },
  subject: { type: String },
  description: { type: String },
  effectiveDate: { type: String },
  referLink: { type: String },
  documentUrl: { type: String },
  isApplicable: { type: Boolean, default: false },
  smeReviewed: { type: Boolean, default: false },
  legalReviewed: { type: Boolean, default: false },
  controlIds: { type: [String], default: () => [] as string[] },
  assignedSme: { type: String },
  assignedSma: { type: String },
  assignedSmas: {
    type: [
      {
        email: { type: String, required: true },
        status: { type: String, default: 'Pending' },
        smaDueDate: { type: String },
      },
    ],
    default: () => [] as Array<{ email: string; status: string }>,
  },
  assignedLegal: { type: String },
  smaDueDate: { type: String },
  legalDueDate: { type: String },
  smaReminderHoursSent: { type: [Number], default: () => [] as number[] },
  legalReminderHoursSent: { type: [Number], default: () => [] as number[] },
  legalNotificationSentAt: { type: Date },
  assignedCompliance: { type: String },
  mandateStatus: { type: String, default: 'Pending Review' },
  issuingDepartment: { type: String },
  categoryType: { type: String },
  applicabilityAudience: { type: [String], default: () => [] as string[] },
  applicabilityNarrative: { type: String },
  purposeSummary: { type: String },
  scopeImpact: { type: String },
  sunsetDate: { type: String },
  matchStatus: { type: String },
  matchingConfidence: { type: Number },
  priorityLevel: { type: String },
  internalNotes: { type: String },
  slaDate: { type: String },
  changeLog: { type: String },
  matchingMandateReference: { type: String },
  existingMandateEffectiveDate: { type: String },
  existingMandateSubject: { type: String },
  controlTags: { type: String },
  legalApprovalStatus: { type: String },
  smaApprovalStatus: { type: String },
};

export const MandateSchema = new Schema<MandateDocument>(mandateDefinition, {
  timestamps: true,
});
