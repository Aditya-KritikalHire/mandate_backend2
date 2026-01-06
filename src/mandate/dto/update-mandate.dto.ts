import { Transform, Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsDateString,
  IsOptional,
  IsString,
  IsUrl,
  ValidateNested,
} from 'class-validator';

const normalizeDateInput = (value: unknown) => {
  if (typeof value !== 'string') {
    return value;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  const match = trimmed.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
  if (match) {
    const [, day, month, year] = match;
    return `${year}-${month}-${day}`;
  }
  return trimmed;
};

class AssignedSmaDto {
  @ApiProperty({ example: 'sma@example.com' })
  @IsString()
  email: string;

  @ApiPropertyOptional({ example: 'Pending' })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({ example: '2026-01-20' })
  @IsOptional()
  @Transform(({ value }) => normalizeDateInput(value))
  @IsDateString()
  smaDueDate?: string;
}

export class UpdateMandateDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  rbiCircularNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  referenceNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dateOfIssue?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  subject?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  effectiveDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl()
  referLink?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  mandateStatus?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  issuingDepartment?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  categoryType?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  applicabilityAudience?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  applicabilityNarrative?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  purposeSummary?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  scopeImpact?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  sunsetDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  matchStatus?: string;

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  matchingConfidence?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  assignedSme?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  assignedSma?: string;

  @ApiPropertyOptional({ type: [AssignedSmaDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AssignedSmaDto)
  assignedSmas?: AssignedSmaDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  assignedLegal?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => normalizeDateInput(value))
  @IsDateString()
  smaDueDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => normalizeDateInput(value))
  @IsDateString()
  legalDueDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  legalNotificationSentAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  assignedCompliance?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  priorityLevel?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  internalNotes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  slaDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  changeLog?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  matchingMandateReference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  existingMandateEffectiveDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  existingMandateSubject?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  controlTags?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  legalApprovalStatus?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  smaApprovalStatus?: string;
}
