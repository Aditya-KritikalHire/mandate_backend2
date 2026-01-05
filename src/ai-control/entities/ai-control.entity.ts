import { ControlNature, ControlType } from '../dto/ai-control.dto';

export interface AIControl {
  id: string;
  clause_refs: string[];
  title: string;
  objective: string;
  description: string;
  type: ControlType;
  nature: ControlNature;
  frequency: string;
  owner_role: string;
  evidence: string[];
  createdAt?: Date;
  updatedAt?: Date;
}
