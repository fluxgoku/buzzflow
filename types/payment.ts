import type { EntityId, Timestamps } from "./common";

export type PaymentMethod = "UPI" | "Cash" | "Bank Transfer" | "Card";
export type PaymentStatus = "Paid" | "Pending";

export interface Payment extends Timestamps {
  id: EntityId;
  workspaceId?: EntityId;
  paymentId: string;
  customerId?: EntityId;
  customer: string;
  invoiceId?: EntityId;
  invoice: string;
  amount: number;
  date: string;
  method: PaymentMethod;
  status: PaymentStatus;
  /** Manual transaction/UTR/receipt reference string. */
  reference?: string;
  notes?: string;
}
