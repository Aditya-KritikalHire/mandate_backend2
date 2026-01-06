export interface ControlHistoryEntry {
  changed_at?: Date;
  change_summary?: string;
  previous?: Record<string, unknown> | null;
  next?: Record<string, unknown> | null;
}

export interface Control {
  id: string;
  description?: string;
  mandateId?: string;
  isActive?: boolean;
  control_key?: string;
  reference_number?: string;
  clause_refs?: string[];
  title?: string;
  objective?: string;
  type?: string;
  nature?: string;
  frequency?: string;
  owner_role?: string;
  evidence?: string[];
  source?: string;
  last_seen_run_id?: string;
  updated_at?: Date;
  created_at?: Date;
  history?: ControlHistoryEntry[];
  createdAt?: Date;
  updatedAt?: Date;
}
