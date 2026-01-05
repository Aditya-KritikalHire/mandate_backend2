import { IsArray, IsEnum, IsOptional, IsString } from 'class-validator';

export enum ControlType {
  Preventive = 'Preventive',
  Detective = 'Detective',
  Corrective = 'Corrective',
}

export enum ControlNature {
  Manual = 'Manual',
  Automated = 'Automated',
  Hybrid = 'Hybrid',
}

export class AIControlDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  clause_refs: string[] = [];

  @IsString()
  title: string;

  @IsString()
  objective: string;

  @IsString()
  description: string;

  @IsEnum(ControlType)
  type: ControlType;

  @IsEnum(ControlNature)
  nature: ControlNature;

  @IsString()
  frequency: string;

  @IsString()
  owner_role: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  evidence: string[] = [];
}
