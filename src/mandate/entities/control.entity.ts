export interface Control {
  id: string;
  description: string;
  mandateId: string;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}
