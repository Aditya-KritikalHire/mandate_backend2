import {
  IsArray,
  IsDateString,
  IsOptional,
  IsString,
  IsUrl,
} from 'class-validator';

export class CreateMandateDto {
  @IsOptional()
  @IsString()
  rbiCircularNumber?: string;

  @IsOptional()
  @IsString()
  referenceNumber?: string;

  @IsOptional()
  @IsDateString()
  dateOfIssue?: string;

  @IsOptional()
  @IsString()
  subject?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsDateString()
  effectiveDate?: string;

  @IsOptional()
  @IsUrl()
  referLink?: string;

  @IsOptional()
  @IsString()
  documentUrl?: string;

  @IsOptional()
  @IsString()
  mandateStatus?: string;

  @IsOptional()
  @IsString()
  issuingDepartment?: string;

  @IsOptional()
  @IsString()
  categoryType?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  applicabilityAudience?: string[];

  @IsOptional()
  @IsString()
  applicabilityNarrative?: string;

  @IsOptional()
  @IsString()
  purposeSummary?: string;

  @IsOptional()
  @IsString()
  scopeImpact?: string;

  @IsOptional()
  @IsDateString()
  sunsetDate?: string;

  @IsOptional()
  @IsString()
  matchStatus?: string;

  @IsOptional()
  matchingConfidence?: number;

  @IsOptional()
  @IsString()
  assignedSme?: string;

  @IsOptional()
  @IsString()
  assignedSma?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  assignedSmas?: string[];

  @IsOptional()
  @IsString()
  assignedLegal?: string;

  @IsOptional()
  @IsDateString()
  legalNotificationSentAt?: string;

  @IsOptional()
  @IsString()
  assignedCompliance?: string;

  @IsOptional()
  @IsString()
  priorityLevel?: string;

  @IsOptional()
  @IsString()
  internalNotes?: string;

  @IsOptional()
  @IsDateString()
  slaDate?: string;

  @IsOptional()
  @IsString()
  changeLog?: string;

  @IsOptional()
  @IsString()
  matchingMandateReference?: string;

  @IsOptional()
  @IsDateString()
  existingMandateEffectiveDate?: string;

  @IsOptional()
  @IsString()
  existingMandateSubject?: string;

  @IsOptional()
  @IsString()
  controlTags?: string;

  @IsOptional()
  @IsString()
  legalApprovalStatus?: string;

  @IsOptional()
  @IsString()
  smaApprovalStatus?: string;
}
