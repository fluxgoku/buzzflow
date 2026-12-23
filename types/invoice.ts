import type { EntityId, Timestamps } from "./common";

export type InvoiceStatus =
  | "Draft"
  | "Pending"
  | "Partially Paid"
  | "Paid"
  | "Overdue";

export interface Invoice extends Timestamps {
  id: EntityId;
  workspaceId?: EntityId;
  invoiceNo: string;
  customerId?: EntityId;
  customer: string;
  amount: number;
  issueDate: string;
  dueDate: string;
  status: InvoiceStatus;
}
