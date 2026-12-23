"use client";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { Modal } from "@/components/shared/modal";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatCurrency } from "@/lib/formatters";
import { usePayments } from "../hooks/use-payments";
import type { PaymentMethod, PaymentStatus } from "../types";

export function PaymentsView() {
  const {
    customers,
    invoices,
    payments,
    filteredPayments,
    totals,
    search,
    setSearch,
    showForm,
    setShowForm,
    editingId,
    form,
    setForm,
    formError,
    openAddForm,
    openEditForm,
    handleInvoiceChange,
    submitForm,
    deleteTarget,
    setDeleteTarget,
    confirmDelete,
  } = usePayments();

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitForm();
  };

  return (
    <div className="mx-auto max-w-[1500px] p-5 md:p-9">
      <PageHeader
        title="Payments"
        subtitle="Track and manage all your business payments."
        action={
          <button
            type="button"
            onClick={openAddForm}
            className="rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-foreground shadow-sm transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            + Record Payment
          </button>
        }
      />

      <div className="mb-8 grid grid-cols-1 gap-5 sm:grid-cols-3">
        <StatCard
          label="Total Payments"
          value={payments.length.toLocaleString("en-IN")}
        />
        <StatCard
          label="Amount Received"
          value={formatCurrency(totals.totalReceived)}
          valueTone="success"
        />
        <StatCard
          label="Pending Amount"
          value={formatCurrency(totals.totalPending)}
          valueTone="warning"
        />
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center md:p-6">
          <div>
            <h2 className="text-lg font-bold">All Payments</h2>
            <p className="mt-1 text-xs text-muted">
              View and manage your payment records. Paid amounts automatically reconcile linked invoice balances.
            </p>
          </div>

          <input
            type="text"
            aria-label="Search payments"
            placeholder="Search payments..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent sm:max-w-xs"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left">
            <thead>
              <tr className="border-y border-border bg-surface-subtle text-[11px] text-muted">
                <th className="px-6 py-4 font-semibold">PAYMENT ID</th>
                <th className="px-6 py-4 font-semibold">CUSTOMER</th>
                <th className="px-6 py-4 font-semibold">INVOICE</th>
                <th className="px-6 py-4 font-semibold">AMOUNT</th>
                <th className="px-6 py-4 font-semibold">DATE</th>
                <th className="px-6 py-4 font-semibold">METHOD</th>
                <th className="px-6 py-4 font-semibold">STATUS</th>
                <th className="px-6 py-4 font-semibold">ACTIONS</th>
              </tr>
            </thead>

            <tbody>
              {filteredPayments.map((payment) => (
                <tr
                  key={payment.id}
                  className="border-b border-border/60 text-sm transition hover:bg-surface-muted/60"
                >
                  <td className="px-6 py-5 font-semibold text-accent">
                    {payment.paymentId}
                  </td>
                  <td className="px-6 py-5 font-medium">{payment.customer}</td>
                  <td className="px-6 py-5 text-muted">{payment.invoice}</td>
                  <td className="px-6 py-5 font-semibold">
                    {formatCurrency(payment.amount)}
                  </td>
                  <td className="px-6 py-5 text-muted">{payment.date}</td>
                  <td className="px-6 py-5 text-muted">{payment.method}</td>
                  <td className="px-6 py-5">
                    <StatusBadge
                      label={payment.status}
                      tone={payment.status === "Paid" ? "success" : "warning"}
                    />
                  </td>
                  <td className="px-6 py-5">
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() => openEditForm(payment)}
                        className="font-semibold text-accent hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(payment)}
                        className="font-semibold text-danger-fg hover:underline"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {filteredPayments.length === 0 && (
            <EmptyState message="No payments found." />
          )}
        </div>

        <div className="border-t border-border p-5 text-xs text-muted">
          Showing {filteredPayments.length} of {payments.length} payments
        </div>
      </div>

      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        title={editingId !== null ? "Edit Payment" : "Record Payment"}
        subtitle="Select an invoice to auto-fill its customer and amount."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-xs font-medium text-danger-fg">
              {formError}
            </div>
          )}

          <div>
            <label htmlFor="payment-invoice" className="mb-2 block text-sm font-semibold">
              Invoice Number
            </label>
            <select
              id="payment-invoice"
              required
              value={form.invoiceId}
              onChange={(event) => handleInvoiceChange(event.target.value)}
              className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition focus:border-accent"
            >
              <option value="">Select invoice</option>
              {invoices.map((invoice) => (
                <option key={invoice.id} value={String(invoice.id)}>
                  {invoice.invoiceNo} — {invoice.customer} ({formatCurrency(invoice.amount)} · {invoice.status})
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-muted">
              Partial payments mark the invoice Partially Paid until the full balance is received.
            </p>
          </div>

          <div>
            <label htmlFor="payment-customer" className="mb-2 block text-sm font-semibold">
              Customer
            </label>
            <select
              id="payment-customer"
              required
              value={form.customerId}
              onChange={(event) => setForm({ ...form, customerId: event.target.value })}
              className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition focus:border-accent"
            >
              <option value="">Select customer</option>
              {customers.map((customer) => (
                <option key={customer.id} value={String(customer.id)}>
                  {customer.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="payment-amount" className="mb-2 block text-sm font-semibold">
              Payment Amount (₹)
            </label>
            <input
              id="payment-amount"
              required
              type="number"
              min="1"
              placeholder="Enter amount"
              value={form.amount}
              onChange={(event) => setForm({ ...form, amount: event.target.value })}
              className="w-full rounded-xl border border-border bg-surface-muted/40 px-4 py-3 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent"
            />
          </div>

          <div>
            <label htmlFor="payment-date" className="mb-2 block text-sm font-semibold">
              Payment Date
            </label>
            <input
              id="payment-date"
              required
              type="date"
              value={form.date}
              onChange={(event) => setForm({ ...form, date: event.target.value })}
              className="w-full rounded-xl border border-border bg-surface-muted/40 px-4 py-3 text-sm text-foreground outline-none transition focus:border-accent"
            />
          </div>

          <div>
            <label htmlFor="payment-method" className="mb-2 block text-sm font-semibold">
              Payment Method
            </label>
            <select
              id="payment-method"
              value={form.method}
              onChange={(event) =>
                setForm({ ...form, method: event.target.value as PaymentMethod })
              }
              className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition focus:border-accent"
            >
              <option value="UPI">UPI</option>
              <option value="Cash">Cash</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Card">Card</option>
            </select>
          </div>

          <div>
            <label htmlFor="payment-status" className="mb-2 block text-sm font-semibold">
              Payment Status
            </label>
            <select
              id="payment-status"
              value={form.status}
              onChange={(event) =>
                setForm({ ...form, status: event.target.value as PaymentStatus })
              }
              className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition focus:border-accent"
            >
              <option value="Paid">Paid</option>
              <option value="Pending">Pending</option>
            </select>
          </div>

          <div className="flex gap-3 pt-3">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="w-1/2 rounded-xl border border-border bg-surface py-3 text-sm font-semibold text-foreground transition hover:bg-surface-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="w-1/2 rounded-xl bg-accent py-3 text-sm font-semibold text-accent-foreground transition hover:bg-accent-hover"
            >
              {editingId !== null ? "Save Changes" : "Record Payment"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete payment?"
        message={
          deleteTarget
            ? `Delete payment ${deleteTarget.paymentId} for invoice ${deleteTarget.invoice}? If this was the only Paid record, the invoice will revert to Pending.`
            : ""
        }
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
