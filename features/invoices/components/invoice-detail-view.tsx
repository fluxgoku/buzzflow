"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useSyncExternalStore } from "react";
import { useBuzzFlowData } from "@/components/providers/buzzflow-data-provider";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { computeInvoiceAnalytics } from "@/features/analytics/services/calculations";
import { computeInvoiceTotals } from "@/lib/business-rules";
import { formatCurrency, formatDate, getTodayIsoLocal } from "@/lib/formatters";

const noopSubscribe = () => () => {};
const getServerToday = () => "";

export function InvoiceDetailView() {
  const params = useParams<{ id: string }>();
  const { customers, invoices, payments } = useBuzzFlowData();
  const todayIso = useSyncExternalStore(noopSubscribe, getTodayIsoLocal, getServerToday);
  const referenceDateIso = todayIso || "2026-12-23";

  const invoice = invoices.find((inv) => String(inv.id) === params.id);

  if (!invoice) {
    return (
      <div className="mx-auto max-w-[1200px] p-5 md:p-9">
        <Link
          href="/invoices"
          className="mb-5 inline-block text-sm font-semibold text-accent hover:underline"
        >
          ← Back to Invoices
        </Link>
        <div className="rounded-2xl border border-border bg-surface p-10 text-center">
          <h1 className="text-xl font-bold">Invoice not found</h1>
          <p className="mt-2 text-sm text-muted">
            This invoice may have been deleted or does not exist in your current session.
          </p>
        </div>
      </div>
    );
  }

  const customer = customers.find((c) => c.id === invoice.customerId);
  const linkedPayments = payments.filter(
    (p) => p.invoiceId === invoice.id || (!p.invoiceId && p.invoice === invoice.invoiceNo)
  );
  const summary = computeInvoiceAnalytics(
    [invoice],
    linkedPayments,
    referenceDateIso
  ).perInvoice[0];

  const lineItems =
    invoice.lineItems && invoice.lineItems.length > 0
      ? invoice.lineItems
      : [
          {
            id: `legacy-${invoice.id}`,
            description: `Services billed under ${invoice.invoiceNo}`,
            quantity: 1,
            unitPrice: invoice.amount,
          },
        ];

  const breakdown = computeInvoiceTotals({
    lineItems,
    taxRate: invoice.taxRate ?? 0,
    discountAmount: invoice.discountAmount ?? 0,
  });

  const effectiveStatus = summary?.effectiveStatus ?? invoice.status;
  const statusTone =
    effectiveStatus === "Paid"
      ? "success"
      : effectiveStatus === "Partially Paid"
      ? "info"
      : effectiveStatus === "Overdue"
      ? "danger"
      : effectiveStatus === "Draft"
      ? "neutral"
      : "warning";

  return (
    <div className="mx-auto max-w-[1200px] p-5 md:p-9">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/invoices"
          className="text-sm font-semibold text-accent hover:underline"
        >
          ← Back to Invoices
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="rounded-xl border border-border bg-surface px-4 py-2 text-xs font-semibold text-foreground transition hover:bg-surface-muted"
        >
          Print Invoice
        </button>
      </div>

      <PageHeader
        eyebrow="Invoice Detail"
        title={invoice.invoiceNo}
        subtitle={`Issued ${formatDate(invoice.issueDate)} · Due ${formatDate(invoice.dueDate)}`}
        action={<StatusBadge label={effectiveStatus} tone={statusTone} bordered />}
      />

      <div className="mb-7 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Invoice Total" value={formatCurrency(invoice.amount)} />
        <StatCard
          label="Amount Paid"
          value={formatCurrency(summary?.paidAmount ?? 0)}
          valueTone="success"
        />
        <StatCard
          label="Remaining Balance"
          value={formatCurrency(summary?.outstandingAmount ?? invoice.amount)}
          valueTone={(summary?.outstandingAmount ?? 0) > 0 ? "warning" : "success"}
        />
      </div>

      {/* Customer & Line Items */}
      <section className="mb-7 overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="border-b border-border p-6">
          <p className="text-xs font-bold uppercase tracking-wider text-muted">
            Billed To
          </p>
          {customer ? (
            <div className="mt-2 text-sm">
              <Link
                href={`/customers/${customer.id}`}
                className="text-base font-bold text-accent hover:underline"
              >
                {customer.name}
              </Link>
              <p className="text-muted">{customer.company}</p>
              <p className="text-muted">
                {customer.email} · {customer.phone}
              </p>
              {customer.address && <p className="mt-1 text-muted">{customer.address}</p>}
            </div>
          ) : (
            <p className="mt-2 text-base font-bold">{invoice.customer}</p>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-left text-sm">
            <thead className="bg-surface-subtle text-[11px] text-muted">
              <tr>
                <th className="px-6 py-3 font-semibold">DESCRIPTION</th>
                <th className="px-6 py-3 font-semibold">QTY</th>
                <th className="px-6 py-3 font-semibold">UNIT PRICE</th>
                <th className="px-6 py-3 text-right font-semibold">AMOUNT</th>
              </tr>
            </thead>
            <tbody>
              {lineItems.map((item) => (
                <tr key={item.id} className="border-t border-border/60">
                  <td className="px-6 py-4 font-medium">{item.description}</td>
                  <td className="px-6 py-4 text-muted">{item.quantity}</td>
                  <td className="px-6 py-4 text-muted">
                    {formatCurrency(item.unitPrice)}
                  </td>
                  <td className="px-6 py-4 text-right font-semibold">
                    {formatCurrency(item.quantity * item.unitPrice)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="border-t border-border bg-surface-subtle p-6">
          <div className="ml-auto max-w-xs space-y-2 text-sm">
            <div className="flex justify-between text-muted">
              <span>Subtotal</span>
              <span>{formatCurrency(breakdown.subtotal)}</span>
            </div>
            <div className="flex justify-between text-muted">
              <span>Tax ({invoice.taxRate ?? 0}%)</span>
              <span>{formatCurrency(breakdown.taxAmount)}</span>
            </div>
            <div className="flex justify-between text-muted">
              <span>Discount</span>
              <span>−{formatCurrency(breakdown.discountAmount)}</span>
            </div>
            <div className="flex justify-between border-t border-border pt-2 text-base font-bold text-foreground">
              <span>Grand Total</span>
              <span>{formatCurrency(invoice.amount)}</span>
            </div>
          </div>
          {invoice.notes && (
            <p className="mt-5 border-t border-border pt-4 text-xs text-muted">
              <strong className="text-foreground">Notes:</strong> {invoice.notes}
            </p>
          )}
        </div>
      </section>

      {/* Payment History */}
      <section className="overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="flex items-center justify-between border-b border-border p-5">
          <div>
            <h2 className="text-base font-bold">Payment History</h2>
            <p className="mt-0.5 text-xs text-muted">
              Manual payment records linked to {invoice.invoiceNo}
            </p>
          </div>
          <Link
            href="/payments"
            className="text-xs font-semibold text-accent hover:underline print:hidden"
          >
            Record payment →
          </Link>
        </div>
        {linkedPayments.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-surface-subtle text-[11px] text-muted">
                <tr>
                  <th className="px-6 py-3 font-semibold">PAYMENT ID</th>
                  <th className="px-6 py-3 font-semibold">REFERENCE</th>
                  <th className="px-6 py-3 font-semibold">DATE</th>
                  <th className="px-6 py-3 font-semibold">METHOD</th>
                  <th className="px-6 py-3 font-semibold">AMOUNT</th>
                  <th className="px-6 py-3 font-semibold">STATUS</th>
                </tr>
              </thead>
              <tbody>
                {linkedPayments.map((pay) => (
                  <tr key={pay.id} className="border-t border-border/60">
                    <td className="px-6 py-4 font-semibold text-accent">
                      {pay.paymentId}
                    </td>
                    <td className="px-6 py-4 text-muted">
                      {pay.reference || "—"}
                    </td>
                    <td className="px-6 py-4 text-muted">{formatDate(pay.date)}</td>
                    <td className="px-6 py-4 text-muted">{pay.method}</td>
                    <td className="px-6 py-4 font-semibold">
                      {formatCurrency(pay.amount)}
                    </td>
                    <td className="px-6 py-4">
                      <StatusBadge
                        label={pay.status}
                        tone={pay.status === "Paid" ? "success" : "warning"}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState message="No payments recorded for this invoice yet." />
        )}
      </section>
    </div>
  );
}
