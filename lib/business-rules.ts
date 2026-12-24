import type {
  Customer,
  EntityId,
  Invoice,
  InvoiceLineItem,
  Meeting,
  Payment,
  Task,
} from "../types";
import {
  extractIsoDate,
  fromPaise,
  getPaidPaiseByInvoice,
  toPaise,
} from "../features/analytics/services/calculations";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(email.trim());
}

export function hasDuplicateEmail(
  customers: Customer[],
  email: string,
  excludeId?: EntityId | null
): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return customers.some(
    (customer) =>
      customer.id !== excludeId &&
      customer.email.trim().toLowerCase() === normalized
  );
}

export interface InvoiceTotalsBreakdown {
  subtotal: number;
  taxAmount: number;
  discountAmount: number;
  grandTotal: number;
}

/** Integer minor-unit (paise) invoice totals computation. */
export function computeInvoiceTotals(input: {
  lineItems: InvoiceLineItem[];
  taxRate?: number;
  discountAmount?: number;
}): InvoiceTotalsBreakdown {
  const subtotalPaise = input.lineItems.reduce((sum, item) => {
    const qty = Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 0;
    const pricePaise = toPaise(item.unitPrice);
    return sum + Math.round(qty * pricePaise);
  }, 0);

  const safeTaxRate =
    Number.isFinite(input.taxRate) && (input.taxRate ?? 0) > 0
      ? Math.min(100, input.taxRate ?? 0)
      : 0;
  const taxPaise = Math.round((subtotalPaise * safeTaxRate) / 100);
  const rawDiscountPaise = toPaise(input.discountAmount ?? 0);
  const maxDiscountPaise = subtotalPaise + taxPaise;
  const discountPaise = Math.min(rawDiscountPaise, maxDiscountPaise);
  const grandTotalPaise = Math.max(0, subtotalPaise + taxPaise - discountPaise);

  return {
    subtotal: fromPaise(subtotalPaise),
    taxAmount: fromPaise(taxPaise),
    discountAmount: fromPaise(discountPaise),
    grandTotal: fromPaise(grandTotalPaise),
  };
}

export function isEndTimeAfterStartTime(startTime: string, endTime: string): boolean {
  if (!startTime || !endTime) return false;
  return endTime > startTime;
}

export function isValidIsoCalendarDate(value: string): boolean {
  return extractIsoDate(value) !== null;
}

export function getCustomerDependencies(
  customerId: EntityId,
  data: {
    invoices: Invoice[];
    payments: Payment[];
    meetings: Meeting[];
    tasks: Task[];
  }
) {
  const invoiceCount = data.invoices.filter((i) => i.customerId === customerId).length;
  const paymentCount = data.payments.filter((p) => p.customerId === customerId).length;
  const meetingCount = data.meetings.filter((m) => m.customerId === customerId).length;
  const taskCount = data.tasks.filter((t) => t.customerId === customerId).length;

  const parts: string[] = [];
  if (invoiceCount > 0) parts.push(`${invoiceCount} invoice${invoiceCount === 1 ? "" : "s"}`);
  if (paymentCount > 0) parts.push(`${paymentCount} payment${paymentCount === 1 ? "" : "s"}`);
  if (meetingCount > 0) parts.push(`${meetingCount} meeting${meetingCount === 1 ? "" : "s"}`);
  if (taskCount > 0) parts.push(`${taskCount} task${taskCount === 1 ? "" : "s"}`);

  return {
    invoiceCount,
    paymentCount,
    meetingCount,
    taskCount,
    totalCount: invoiceCount + paymentCount + meetingCount + taskCount,
    canDelete: parts.length === 0,
    reason:
      parts.length > 0
        ? `Cannot delete this customer because they are linked to ${parts.join(", ")}. Remove or reassign those records first.`
        : "",
  };
}

export function getInvoiceDeletionCheck(invoice: Invoice, payments: Payment[]) {
  const linkedPayments = payments.filter(
    (p) => p.invoiceId === invoice.id || (!p.invoiceId && p.invoice === invoice.invoiceNo)
  );
  return {
    paymentCount: linkedPayments.length,
    canDelete: linkedPayments.length === 0,
    reason:
      linkedPayments.length > 0
        ? `Cannot delete ${invoice.invoiceNo} because ${linkedPayments.length} payment record${linkedPayments.length === 1 ? "" : "s"} reference${linkedPayments.length === 1 ? "s" : ""} it. Delete or reassign the payment${linkedPayments.length === 1 ? "" : "s"} first.`
        : "",
  };
}

export function getRemainingBalanceForPayment(
  invoice: Invoice,
  payments: Payment[],
  excludePaymentId?: EntityId | null
): number {
  const filtered =
    excludePaymentId !== undefined && excludePaymentId !== null
      ? payments.filter((p) => p.id !== excludePaymentId)
      : payments;
  const paidMap = getPaidPaiseByInvoice([invoice], filtered);
  const paidPaise = paidMap.get(invoice.id) ?? 0;
  return fromPaise(Math.max(0, toPaise(invoice.amount) - paidPaise));
}

export function validatePaymentAgainstInvoice(input: {
  invoice: Invoice | undefined;
  payments: Payment[];
  amount: number;
  status: Payment["status"];
  date: string;
  excludePaymentId?: EntityId | null;
}): string | null {
  if (!input.invoice) {
    return "Please select an existing invoice.";
  }
  if (input.invoice.status === "Draft") {
    return "Cannot record a payment against a Draft invoice. Issue the invoice first.";
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return "Payment amount must be greater than zero.";
  }
  if (!isValidIsoCalendarDate(input.date)) {
    return "Please enter a valid payment date.";
  }

  const remaining = getRemainingBalanceForPayment(
    input.invoice,
    input.payments,
    input.excludePaymentId
  );

  if (input.status === "Paid" && toPaise(input.amount) > toPaise(remaining)) {
    return `Payment exceeds the remaining balance of ₹${remaining.toLocaleString("en-IN")}.`;
  }

  if (input.status === "Pending" && toPaise(input.amount) > toPaise(input.invoice.amount)) {
    return `Payment amount cannot exceed the invoice total of ₹${input.invoice.amount.toLocaleString("en-IN")}.`;
  }

  return null;
}
