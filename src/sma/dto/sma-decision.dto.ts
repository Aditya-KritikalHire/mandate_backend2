import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';

export class SmaDecisionDto {
  @ApiProperty({ enum: ['accept', 'reject', 'review'] })
  @IsIn(['accept', 'reject', 'review'])
  decision: 'accept' | 'reject' | 'review';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(5)
  comment?: string;
}
