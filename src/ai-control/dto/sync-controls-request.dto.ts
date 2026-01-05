import { Type } from 'class-transformer';
import {
  IsArray,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { AIControlDto } from './ai-control.dto';

export class SyncControlsRequestDto {
  @IsOptional()
  @IsString()
  reference_number?: string;

  @IsOptional()
  @IsString()
  referenceNumber?: string;

  @IsOptional()
  @IsString()
  effective_from?: string;

  @IsOptional()
  @IsString()
  effectiveFrom?: string;

  @IsOptional()
  @IsString()
  input_hash?: string;

  @IsOptional()
  @IsString()
  inputHash?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AIControlDto)
  controls: AIControlDto[];
}
