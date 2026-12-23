import type { EntityId, Timestamps } from "./common";

export type InvoiceStatus = "Paid" | "Pending" | "Overdue";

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
