import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { AiControlDto } from './ai-control.dto';

export class SyncControlsRequestDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reference_number?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  effective_from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  input_hash?: string;

  @ApiProperty({ type: [AiControlDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AiControlDto)
  controls: AiControlDto[];
}
