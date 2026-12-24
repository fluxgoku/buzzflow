import type { EntityId, Timestamps } from "./common";

export type CustomerStatus = "Active" | "Inactive";

export interface Customer extends Timestamps {
  id: EntityId;
  workspaceId?: EntityId;
  name: string;
  email: string;
  phone: string;
  company: string;
  address?: string;
  notes?: string;
  status: CustomerStatus;
}
