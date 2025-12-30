import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';

export class SmaDecisionDto {
  @IsIn(['accept', 'reject', 'review'])
  decision: 'accept' | 'reject' | 'review';

  @IsOptional()
  @IsString()
  @MinLength(5)
  comment?: string;
}
