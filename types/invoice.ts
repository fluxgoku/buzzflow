import type { EntityId, Timestamps } from "./common";

export type InvoiceStatus =
  | "Draft"
  | "Pending"
  | "Partially Paid"
  | "Paid"
  | "Overdue";

export interface InvoiceLineItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
}

export interface Invoice extends Timestamps {
  id: EntityId;
  workspaceId?: EntityId;
  invoiceNo: string;
  customerId?: EntityId;
  customer: string;
  /** Grand total (authoritative across Dashboard/Analytics). */
  amount: number;
  issueDate: string;
  dueDate: string;
  status: InvoiceStatus;
  lineItems?: InvoiceLineItem[];
  /** Percentage tax rate (e.g. 18 for 18% GST). */
  taxRate?: number;
  /** Flat discount amount in rupees. */
  discountAmount?: number;
  notes?: string;
}
