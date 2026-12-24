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
import { formatCurrency, formatDate, getTodayIsoLocal } from "@/lib/formatters";

const noopSubscribe = () => () => {};
const getServerToday = () => "";

export function CustomerDetailView() {
  const params = useParams<{ id: string }>();
  const { customers, invoices, payments, meetings, tasks, activityEvents } =
    useBuzzFlowData();
  const todayIso = useSyncExternalStore(noopSubscribe, getTodayIsoLocal, getServerToday);
  const referenceDateIso = todayIso || "2026-12-23";

  const customer = customers.find((c) => String(c.id) === params.id);

  if (!customer) {
    return (
      <div className="mx-auto max-w-[1200px] p-5 md:p-9">
        <Link
          href="/customers"
          className="mb-5 inline-block text-sm font-semibold text-accent hover:underline"
        >
          ← Back to Customers
        </Link>
        <div className="rounded-2xl border border-border bg-surface p-10 text-center">
          <h1 className="text-xl font-bold">Customer not found</h1>
          <p className="mt-2 text-sm text-muted">
            This customer may have been deleted or does not exist in your current session.
          </p>
        </div>
      </div>
    );
  }

  const relatedInvoices = invoices.filter((i) => i.customerId === customer.id);
  const relatedPayments = payments.filter((p) => p.customerId === customer.id);
  const relatedMeetings = meetings.filter((m) => m.customerId === customer.id);
  const relatedTasks = tasks.filter((t) => t.customerId === customer.id);
  const relatedActivity = activityEvents.filter(
    (e) => String(e.entityId) === String(customer.id) && e.type === "customer"
  );

  const invoiceAnalytics = computeInvoiceAnalytics(
    relatedInvoices,
    relatedPayments,
    referenceDateIso
  );

  return (
    <div className="mx-auto max-w-[1400px] p-5 md:p-9">
      <Link
        href="/customers"
        className="mb-5 inline-block text-sm font-semibold text-accent hover:underline"
      >
        ← Back to Customers
      </Link>

      <PageHeader
        eyebrow={customer.company}
        title={customer.name}
        subtitle={`${customer.email} · ${customer.phone}`}
        action={
          <StatusBadge
            label={customer.status}
            tone={customer.status === "Active" ? "success" : "warning"}
            bordered
          />
        }
      />

      {/* Financial summary */}
      <div className="mb-7 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Billed"
          value={formatCurrency(invoiceAnalytics.totalInvoiced)}
          helper={`${relatedInvoices.length} invoice${relatedInvoices.length === 1 ? "" : "s"}`}
        />
        <StatCard
          label="Collected"
          value={formatCurrency(invoiceAnalytics.paidAmountApplied)}
          valueTone="success"
          helper={`${relatedPayments.filter((p) => p.status === "Paid").length} paid payment(s)`}
        />
        <StatCard
          label="Outstanding Balance"
          value={formatCurrency(invoiceAnalytics.outstandingBalance)}
          valueTone={invoiceAnalytics.outstandingBalance > 0 ? "warning" : "success"}
        />
        <StatCard
          label="Overdue Balance"
          value={formatCurrency(invoiceAnalytics.overdueBalance)}
          valueTone={invoiceAnalytics.overdueBalance > 0 ? "danger" : "default"}
        />
      </div>

      {/* Contact Info */}
      <section className="mb-7 rounded-2xl border border-border bg-surface p-6">
        <h2 className="text-base font-bold">Contact Information</h2>
        <div className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-xs text-muted">Email</p>
            <p className="mt-1 font-medium">{customer.email}</p>
          </div>
          <div>
            <p className="text-xs text-muted">Phone</p>
            <p className="mt-1 font-medium">{customer.phone}</p>
          </div>
          <div>
            <p className="text-xs text-muted">Company</p>
            <p className="mt-1 font-medium">{customer.company}</p>
          </div>
          <div>
            <p className="text-xs text-muted">Created</p>
            <p className="mt-1 font-medium">
              {customer.createdAt ? formatDate(customer.createdAt) : "Not recorded"}
            </p>
          </div>
        </div>
        {(customer.address || customer.notes) && (
          <div className="mt-4 grid grid-cols-1 gap-4 border-t border-border pt-4 text-sm sm:grid-cols-2">
            {customer.address && (
              <div>
                <p className="text-xs text-muted">Address</p>
                <p className="mt-1">{customer.address}</p>
              </div>
            )}
            {customer.notes && (
              <div>
                <p className="text-xs text-muted">Notes</p>
                <p className="mt-1 text-muted">{customer.notes}</p>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Related Invoices & Payments */}
      <div className="mb-7 grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="overflow-hidden rounded-2xl border border-border bg-surface">
          <div className="border-b border-border p-5">
            <h2 className="text-base font-bold">Related Invoices</h2>
          </div>
          {invoiceAnalytics.perInvoice.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[460px] text-left text-sm">
                <thead className="bg-surface-subtle text-[11px] text-muted">
                  <tr>
                    <th className="px-5 py-3 font-semibold">INVOICE</th>
                    <th className="px-5 py-3 font-semibold">TOTAL</th>
                    <th className="px-5 py-3 font-semibold">BALANCE</th>
                    <th className="px-5 py-3 font-semibold">STATUS</th>
                  </tr>
                </thead>
                <tbody>
                  {invoiceAnalytics.perInvoice.map((inv) => (
                    <tr key={inv.id} className="border-t border-border/60">
                      <td className="px-5 py-3.5">
                        <Link
                          href={`/invoices/${inv.id}`}
                          className="font-semibold text-accent hover:underline"
                        >
                          {inv.invoiceNo}
                        </Link>
                      </td>
                      <td className="px-5 py-3.5">{formatCurrency(inv.totalAmount)}</td>
                      <td className="px-5 py-3.5 font-medium">
                        {formatCurrency(inv.outstandingAmount)}
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge
                          label={inv.effectiveStatus}
                          tone={
                            inv.effectiveStatus === "Paid"
                              ? "success"
                              : inv.effectiveStatus === "Partially Paid"
                              ? "info"
                              : inv.effectiveStatus === "Overdue"
                              ? "danger"
                              : inv.effectiveStatus === "Draft"
                              ? "neutral"
                              : "warning"
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState message="No invoices linked to this customer." />
          )}
        </section>

        <section className="overflow-hidden rounded-2xl border border-border bg-surface">
          <div className="border-b border-border p-5">
            <h2 className="text-base font-bold">Payment History</h2>
          </div>
          {relatedPayments.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[460px] text-left text-sm">
                <thead className="bg-surface-subtle text-[11px] text-muted">
                  <tr>
                    <th className="px-5 py-3 font-semibold">PAYMENT</th>
                    <th className="px-5 py-3 font-semibold">INVOICE</th>
                    <th className="px-5 py-3 font-semibold">AMOUNT</th>
                    <th className="px-5 py-3 font-semibold">STATUS</th>
                  </tr>
                </thead>
                <tbody>
                  {relatedPayments.map((pay) => (
                    <tr key={pay.id} className="border-t border-border/60">
                      <td className="px-5 py-3.5 font-semibold text-accent">
                        {pay.paymentId}
                        <p className="text-[11px] font-normal text-muted">
                          {formatDate(pay.date)} · {pay.method}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-muted">{pay.invoice}</td>
                      <td className="px-5 py-3.5 font-semibold">
                        {formatCurrency(pay.amount)}
                      </td>
                      <td className="px-5 py-3.5">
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
            <EmptyState message="No payments recorded for this customer." />
          )}
        </section>
      </div>

      {/* Meetings, Tasks & Activity */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-surface p-6">
          <h2 className="mb-4 text-base font-bold">
            Meetings &amp; Tasks ({relatedMeetings.length + relatedTasks.length})
          </h2>
          {relatedMeetings.length + relatedTasks.length > 0 ? (
            <div className="space-y-3 text-sm">
              {relatedMeetings.map((mtg) => (
                <div
                  key={`m-${mtg.id}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-subtle p-3"
                >
                  <div>
                    <p className="font-semibold">{mtg.title}</p>
                    <p className="text-xs text-muted">
                      Meeting · {formatDate(mtg.date)} · {mtg.time}
                      {mtg.endTime ? `–${mtg.endTime}` : ""}
                    </p>
                  </div>
                  <StatusBadge
                    label={mtg.status}
                    tone={
                      mtg.status === "Completed"
                        ? "success"
                        : mtg.status === "Upcoming"
                        ? "info"
                        : "danger"
                    }
                  />
                </div>
              ))}
              {relatedTasks.map((task) => (
                <div
                  key={`t-${task.id}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-subtle p-3"
                >
                  <div>
                    <p className="font-semibold">{task.title}</p>
                    <p className="text-xs text-muted">
                      Task · {task.priority} priority
                      {task.dueDate ? ` · Due ${formatDate(task.dueDate)}` : ""}
                    </p>
                  </div>
                  <StatusBadge
                    label={task.status}
                    tone={
                      task.status === "Completed"
                        ? "success"
                        : task.status === "In Progress"
                        ? "info"
                        : "warning"
                    }
                  />
                </div>
              ))}
            </div>
          ) : (
            <EmptyState message="No meetings or tasks linked yet." />
          )}
        </section>

        <section className="rounded-2xl border border-border bg-surface p-6">
          <h2 className="mb-4 text-base font-bold">Session Activity</h2>
          {relatedActivity.length > 0 ? (
            <div className="space-y-3 text-sm">
              {relatedActivity.map((event) => (
                <div
                  key={event.id}
                  className="rounded-xl border border-border bg-surface-subtle p-3"
                >
                  <p className="font-semibold">{event.title}</p>
                  <p className="mt-0.5 text-xs text-muted">{event.detail}</p>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState message="No live edits recorded for this customer in the current session." />
          )}
        </section>
      </div>
    </div>
  );
}
