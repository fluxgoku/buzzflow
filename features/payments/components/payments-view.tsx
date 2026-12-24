"use client";

import Link from "next/link";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { Modal } from "@/components/shared/modal";
import { PageHeader } from "@/components/shared/page-header";
import { SearchFilterBar } from "@/components/shared/search-filter-bar";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatCurrency } from "@/lib/formatters";
import { usePayments, type PaymentSort } from "../hooks/use-payments";
import type { PaymentMethod, PaymentStatus } from "../types";

export function PaymentsView() {
  const {
    nonDraftInvoices,
    selectedInvoice,
    selectedRemaining,
    payments,
    filteredPayments,
    totals,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    methodFilter,
    setMethodFilter,
    sortBy,
    setSortBy,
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
        subtitle="Manual payment-recording ledger synced with invoice balances (no real money is transferred)."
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

      <div className="mb-7 grid grid-cols-1 gap-5 sm:grid-cols-3">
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
          label="Pending Confirmation"
          value={formatCurrency(totals.totalPending)}
          valueTone="warning"
        />
      </div>

      <DataTable
        title="All Payments"
        subtitle="Paid amounts automatically reconcile invoice balances and prevent overpayments."
        toolbar={
          <SearchFilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search ID, ref, customer..."
            searchAriaLabel="Search payments"
          >
            <select
              aria-label="Filter payments by status"
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(event.target.value as "All" | PaymentStatus)
              }
              className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-foreground outline-none focus:border-accent"
            >
              <option value="All">All Statuses</option>
              <option value="Paid">Paid</option>
              <option value="Pending">Pending</option>
            </select>

            <select
              aria-label="Filter payments by method"
              value={methodFilter}
              onChange={(event) =>
                setMethodFilter(event.target.value as "All" | PaymentMethod)
              }
              className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-foreground outline-none focus:border-accent"
            >
              <option value="All">All Methods</option>
              <option value="UPI">UPI</option>
              <option value="Cash">Cash</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Card">Card</option>
            </select>

            <select
              aria-label="Sort payments"
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value as PaymentSort)}
              className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-foreground outline-none focus:border-accent"
            >
              <option value="date-desc">Newest Date</option>
              <option value="date-asc">Oldest Date</option>
              <option value="amount-desc">Highest Amount</option>
            </select>
          </SearchFilterBar>
        }
        footer={`Showing ${filteredPayments.length} of ${payments.length} payments`}
      >
        <table className="w-full min-w-[920px] text-left">
          <thead>
            <tr className="border-b border-border bg-surface-subtle text-[11px] text-muted">
              <th className="px-6 py-4 font-semibold">PAYMENT / REF</th>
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
                className="border-b border-border/60 text-sm transition last:border-b-0 hover:bg-surface-muted/60"
              >
                <td className="px-6 py-5">
                  <p className="font-semibold text-accent">{payment.paymentId}</p>
                  {payment.reference && (
                    <p className="mt-0.5 text-[11px] text-muted">{payment.reference}</p>
                  )}
                </td>
                <td className="px-6 py-5 font-medium">
                  {payment.customerId !== undefined ? (
                    <Link
                      href={`/customers/${payment.customerId}`}
                      className="hover:text-accent hover:underline"
                    >
                      {payment.customer}
                    </Link>
                  ) : (
                    payment.customer
                  )}
                </td>
                <td className="px-6 py-5">
                  {payment.invoiceId !== undefined ? (
                    <Link
                      href={`/invoices/${payment.invoiceId}`}
                      className="font-medium text-info-fg hover:underline"
                    >
                      {payment.invoice}
                    </Link>
                  ) : (
                    <span className="text-muted">{payment.invoice}</span>
                  )}
                </td>
                <td className="px-6 py-5 font-semibold">
                  {formatCurrency(payment.amount)}
                </td>
                <td className="whitespace-nowrap px-6 py-5 text-muted">{payment.date}</td>
                <td className="whitespace-nowrap px-6 py-5 text-muted">{payment.method}</td>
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
          <EmptyState message="No payments match your search or filters." />
        )}
      </DataTable>

      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        title={editingId !== null ? "Edit Payment Record" : "Record Payment"}
        subtitle="Manual/simulated recording only — no payment gateway transfer is executed."
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-xs font-medium text-danger-fg"
            >
              {formError}
            </div>
          )}

          <div>
            <label htmlFor="payment-invoice" className="mb-1.5 block text-sm font-semibold">
              Invoice
            </label>
            <select
              id="payment-invoice"
              required
              value={form.invoiceId}
              onChange={(event) => handleInvoiceChange(event.target.value)}
              className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none focus:border-accent"
            >
              <option value="">Select an active invoice</option>
              {nonDraftInvoices.map((invoice) => (
                <option key={invoice.id} value={String(invoice.id)}>
                  {invoice.invoiceNo} — {invoice.customer} ({formatCurrency(invoice.amount)} · {invoice.status})
                </option>
              ))}
            </select>
            {selectedInvoice && selectedRemaining !== null && (
              <p className="mt-1.5 text-xs text-muted">
                Customer: <strong className="text-foreground">{selectedInvoice.customer}</strong> · Remaining unpaid balance:{" "}
                <strong className={selectedRemaining > 0 ? "text-warning-fg" : "text-success-fg"}>
                  {formatCurrency(selectedRemaining)}
                </strong>
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="payment-amount" className="mb-1.5 block text-sm font-semibold">
                Amount (₹)
              </label>
              <input
                id="payment-amount"
                required
                type="number"
                min="1"
                step="any"
                placeholder="Enter amount"
                value={form.amount}
                onChange={(event) => setForm({ ...form, amount: event.target.value })}
                className="w-full rounded-xl border border-border bg-surface-muted/40 px-4 py-3 text-sm text-foreground outline-none placeholder:text-muted-subtle focus:border-accent"
              />
            </div>

            <div>
              <label htmlFor="payment-date" className="mb-1.5 block text-sm font-semibold">
                Payment Date
              </label>
              <input
                id="payment-date"
                required
                type="date"
                value={form.date}
                onChange={(event) => setForm({ ...form, date: event.target.value })}
                className="w-full rounded-xl border border-border bg-surface-muted/40 px-3 py-3 text-sm text-foreground outline-none focus:border-accent"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="payment-method" className="mb-1.5 block text-sm font-semibold">
                Payment Method
              </label>
              <select
                id="payment-method"
                value={form.method}
                onChange={(event) =>
                  setForm({ ...form, method: event.target.value as PaymentMethod })
                }
                className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none focus:border-accent"
              >
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Card">Card</option>
              </select>
            </div>

            <div>
              <label htmlFor="payment-status" className="mb-1.5 block text-sm font-semibold">
                Payment Status
              </label>
              <select
                id="payment-status"
                value={form.status}
                onChange={(event) =>
                  setForm({ ...form, status: event.target.value as PaymentStatus })
                }
                className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none focus:border-accent"
              >
                <option value="Paid">Paid</option>
                <option value="Pending">Pending</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="payment-reference" className="mb-1.5 block text-sm font-semibold">
              Transaction Reference <span className="font-normal text-muted">(optional)</span>
            </label>
            <input
              id="payment-reference"
              type="text"
              placeholder="e.g. UTR-433701928374"
              value={form.reference}
              onChange={(event) => setForm({ ...form, reference: event.target.value })}
              className="w-full rounded-xl border border-border bg-surface-muted/40 px-4 py-3 text-sm text-foreground outline-none placeholder:text-muted-subtle focus:border-accent"
            />
          </div>

          <div>
            <label htmlFor="payment-notes" className="mb-1.5 block text-sm font-semibold">
              Notes <span className="font-normal text-muted">(optional)</span>
            </label>
            <textarea
              id="payment-notes"
              rows={2}
              placeholder="Partial payment notes, bank receipt info..."
              value={form.notes}
              onChange={(event) => setForm({ ...form, notes: event.target.value })}
              className="w-full resize-none rounded-xl border border-border bg-surface-muted/40 px-4 py-3 text-sm text-foreground outline-none placeholder:text-muted-subtle focus:border-accent"
            />
          </div>

          <div className="flex gap-3 pt-2">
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
            ? `Delete payment ${deleteTarget.paymentId} for invoice ${deleteTarget.invoice}? The invoice balance and status will automatically recalculate.`
            : ""
        }
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
