import { AiControlDto } from '../dto/ai-control.dto';

export interface ControlExtraction {
  id: string;
  reference_number?: string;
  effective_from?: string;
  input_hash?: string;
  controls: AiControlDto[];
  createdAt?: Date;
  updatedAt?: Date;
}
