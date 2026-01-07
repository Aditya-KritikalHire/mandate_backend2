import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsOptional, IsString, ValidateNested } from 'class-validator';
import { AiControlDto } from './ai-control.dto';

export class SingleControlCompareRequestDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reference_number?: string;

  @ApiProperty({ type: AiControlDto })
  @ValidateNested()
  @Type(() => AiControlDto)
  control: AiControlDto;
}
