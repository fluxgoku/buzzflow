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
import { useInvoices, type InvoiceSort } from "../hooks/use-invoices";
import type { InvoiceStatus } from "../types";

export function InvoicesView() {
  const {
    customers,
    invoices,
    filteredInvoices,
    summaryById,
    analytics,
    liveTotals,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    sortBy,
    setSortBy,
    showForm,
    setShowForm,
    editingId,
    form,
    setForm,
    formError,
    addLineItem,
    updateLineItem,
    removeLineItem,
    openAddForm,
    openEditForm,
    submitForm,
    deleteTarget,
    setDeleteTarget,
    blockedReason,
    setBlockedReason,
    requestDelete,
    confirmDelete,
  } = useInvoices();

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitForm();
  };

  const statusTone = (status: InvoiceStatus) => {
    if (status === "Paid") return "success";
    if (status === "Partially Paid") return "info";
    if (status === "Overdue") return "danger";
    if (status === "Draft") return "neutral";
    return "warning";
  };

  return (
    <div className="mx-auto max-w-[1500px] p-5 md:p-9">
      <PageHeader
        title="Invoices"
        subtitle="Create itemized invoices, track payments applied, and manage outstanding balances."
        action={
          <button
            type="button"
            onClick={openAddForm}
            className="rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-foreground shadow-sm transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            + Create Invoice
          </button>
        }
      />

      <div className="mb-7 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Invoices"
          value={analytics.totalInvoices}
          helper={
            analytics.draftCount > 0 ? `${analytics.draftCount} draft` : "All active"
          }
        />
        <StatCard
          label="Total Billed"
          value={formatCurrency(analytics.totalInvoiced)}
          helper="Excludes drafts"
        />
        <StatCard
          label="Amount Paid"
          value={formatCurrency(analytics.paidAmountApplied)}
          valueTone="success"
        />
        <StatCard
          label="Outstanding Balance"
          value={formatCurrency(analytics.outstandingBalance)}
          valueTone="warning"
          helper={`${formatCurrency(analytics.overdueBalance)} overdue`}
          helperTone={analytics.overdueBalance > 0 ? "danger" : "default"}
        />
      </div>

      {blockedReason && (
        <div
          role="alert"
          className="mb-6 flex items-start justify-between gap-4 rounded-2xl border border-danger-border bg-danger-bg px-5 py-4 text-sm text-danger-fg"
        >
          <p className="font-medium">{blockedReason}</p>
          <button
            type="button"
            onClick={() => setBlockedReason(null)}
            className="shrink-0 text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <DataTable
        title="All Invoices"
        subtitle="Click an invoice number to view line items, payment history, and printable breakdown."
        toolbar={
          <SearchFilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search invoice or customer..."
            searchAriaLabel="Search invoices"
          >
            <select
              aria-label="Filter invoices by status"
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(event.target.value as "All" | InvoiceStatus)
              }
              className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-foreground outline-none focus:border-accent"
            >
              <option value="All">All Statuses</option>
              <option value="Draft">Draft</option>
              <option value="Pending">Pending</option>
              <option value="Partially Paid">Partially Paid</option>
              <option value="Paid">Paid</option>
              <option value="Overdue">Overdue</option>
            </select>

            <select
              aria-label="Sort invoices"
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value as InvoiceSort)}
              className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-foreground outline-none focus:border-accent"
            >
              <option value="issue-desc">Newest Issued</option>
              <option value="due-asc">Due Soonest</option>
              <option value="amount-desc">Highest Total</option>
              <option value="balance-desc">Highest Balance</option>
            </select>
          </SearchFilterBar>
        }
        footer={`Showing ${filteredInvoices.length} of ${invoices.length} invoices`}
      >
        <table className="w-full min-w-[980px] text-left">
          <thead>
            <tr className="border-b border-border bg-surface-subtle text-[11px] text-muted">
              <th className="px-6 py-4 font-semibold">INVOICE</th>
              <th className="px-6 py-4 font-semibold">CUSTOMER</th>
              <th className="px-6 py-4 font-semibold">ISSUE DATE</th>
              <th className="px-6 py-4 font-semibold">DUE DATE</th>
              <th className="px-6 py-4 font-semibold">TOTAL</th>
              <th className="px-6 py-4 font-semibold">PAID</th>
              <th className="px-6 py-4 font-semibold">BALANCE</th>
              <th className="px-6 py-4 font-semibold">STATUS</th>
              <th className="px-6 py-4 font-semibold">ACTIONS</th>
            </tr>
          </thead>

          <tbody>
            {filteredInvoices.map((invoice) => {
              const row = summaryById.get(invoice.id);
              const effectiveStatus = row?.effectiveStatus ?? invoice.status;
              const paidAmount = row?.paidAmount ?? 0;
              const outstandingAmount = row?.outstandingAmount ?? invoice.amount;

              return (
                <tr
                  key={invoice.id}
                  className="border-b border-border/60 text-sm transition last:border-b-0 hover:bg-surface-muted/60"
                >
                  <td className="px-6 py-5">
                    <Link
                      href={`/invoices/${invoice.id}`}
                      className="font-semibold text-accent hover:underline"
                    >
                      {invoice.invoiceNo}
                    </Link>
                  </td>
                  <td className="px-6 py-5 font-medium">
                    {invoice.customerId !== undefined ? (
                      <Link
                        href={`/customers/${invoice.customerId}`}
                        className="hover:text-accent hover:underline"
                      >
                        {invoice.customer}
                      </Link>
                    ) : (
                      invoice.customer
                    )}
                  </td>
                  <td className="whitespace-nowrap px-6 py-5 text-muted">
                    {invoice.issueDate}
                  </td>
                  <td className="whitespace-nowrap px-6 py-5 text-muted">
                    {invoice.dueDate}
                  </td>
                  <td className="px-6 py-5 font-semibold">
                    {formatCurrency(invoice.amount)}
                  </td>
                  <td className="px-6 py-5 text-success-fg font-medium">
                    {formatCurrency(paidAmount)}
                  </td>
                  <td className="px-6 py-5 font-semibold">
                    {formatCurrency(outstandingAmount)}
                  </td>
                  <td className="px-6 py-5">
                    <StatusBadge
                      label={effectiveStatus}
                      tone={statusTone(effectiveStatus)}
                    />
                  </td>
                  <td className="px-6 py-5">
                    <div className="flex gap-3">
                      <Link
                        href={`/invoices/${invoice.id}`}
                        className="font-semibold text-info-fg hover:underline"
                      >
                        View
                      </Link>
                      <button
                        type="button"
                        onClick={() => openEditForm(invoice)}
                        className="font-semibold text-accent hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => requestDelete(invoice)}
                        className="font-semibold text-danger-fg hover:underline"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {filteredInvoices.length === 0 && (
          <EmptyState message="No invoices match your search or filter." />
        )}
      </DataTable>

      {/* Create / Edit Invoice Modal with Line Items */}
      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        title={editingId !== null ? "Edit Invoice" : "Create Invoice"}
        subtitle="Add line items, tax, and discount to calculate the invoice total."
        maxWidthClassName="max-w-2xl"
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

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="invoice-customer" className="mb-1.5 block text-xs font-semibold">
                Customer
              </label>
              <select
                id="invoice-customer"
                required
                value={form.customerId}
                onChange={(event) => setForm({ ...form, customerId: event.target.value })}
                className="w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-foreground outline-none focus:border-accent"
              >
                <option value="">Select a customer</option>
                {customers.map((customer) => (
                  <option key={customer.id} value={String(customer.id)}>
                    {customer.name} ({customer.company})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="invoice-status" className="mb-1.5 block text-xs font-semibold">
                Status
              </label>
              <select
                id="invoice-status"
                value={form.status}
                onChange={(event) =>
                  setForm({ ...form, status: event.target.value as InvoiceStatus })
                }
                className="w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-foreground outline-none focus:border-accent"
              >
                <option value="Draft">Draft</option>
                <option value="Pending">Pending</option>
                <option value="Partially Paid">Partially Paid</option>
                <option value="Paid">Paid</option>
                <option value="Overdue">Overdue</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="invoice-issue-date" className="mb-1.5 block text-xs font-semibold">
                Issue Date
              </label>
              <input
                id="invoice-issue-date"
                required
                type="date"
                value={form.issueDate}
                onChange={(event) => setForm({ ...form, issueDate: event.target.value })}
                className="w-full rounded-xl border border-border bg-surface-muted/40 px-3 py-2.5 text-sm text-foreground outline-none focus:border-accent"
              />
            </div>

            <div>
              <label htmlFor="invoice-due-date" className="mb-1.5 block text-xs font-semibold">
                Due Date
              </label>
              <input
                id="invoice-due-date"
                required
                type="date"
                value={form.dueDate}
                onChange={(event) => setForm({ ...form, dueDate: event.target.value })}
                className="w-full rounded-xl border border-border bg-surface-muted/40 px-3 py-2.5 text-sm text-foreground outline-none focus:border-accent"
              />
            </div>
          </div>

          {/* Line Items */}
          <div className="space-y-3 rounded-2xl border border-border bg-surface-subtle p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-muted">
                Line Items
              </p>
              <button
                type="button"
                onClick={addLineItem}
                className="text-xs font-semibold text-accent hover:underline"
              >
                + Add Line Item
              </button>
            </div>

            {form.lineItems.map((item, idx) => (
              <div
                key={item.id}
                className="grid grid-cols-1 gap-2 rounded-xl border border-border bg-surface p-3 sm:grid-cols-12 sm:items-end"
              >
                <div className="sm:col-span-6">
                  <label
                    htmlFor={`li-desc-${item.id}`}
                    className="mb-1 block text-[11px] font-medium text-muted"
                  >
                    Description #{idx + 1}
                  </label>
                  <input
                    id={`li-desc-${item.id}`}
                    type="text"
                    required
                    placeholder="Service or product"
                    value={item.description}
                    onChange={(event) =>
                      updateLineItem(item.id, { description: event.target.value })
                    }
                    className="w-full rounded-lg border border-border bg-surface-muted/40 px-3 py-2 text-sm text-foreground outline-none focus:border-accent"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor={`li-qty-${item.id}`}
                    className="mb-1 block text-[11px] font-medium text-muted"
                  >
                    Qty
                  </label>
                  <input
                    id={`li-qty-${item.id}`}
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={item.quantity}
                    onChange={(event) =>
                      updateLineItem(item.id, {
                        quantity: Number(event.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-border bg-surface-muted/40 px-2.5 py-2 text-sm text-foreground outline-none focus:border-accent"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label
                    htmlFor={`li-price-${item.id}`}
                    className="mb-1 block text-[11px] font-medium text-muted"
                  >
                    Unit Price (₹)
                  </label>
                  <input
                    id={`li-price-${item.id}`}
                    type="number"
                    min="1"
                    step="any"
                    required
                    value={item.unitPrice || ""}
                    placeholder="0"
                    onChange={(event) =>
                      updateLineItem(item.id, {
                        unitPrice: Number(event.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-border bg-surface-muted/40 px-2.5 py-2 text-sm text-foreground outline-none focus:border-accent"
                  />
                </div>

                <div className="flex justify-end sm:col-span-1">
                  <button
                    type="button"
                    disabled={form.lineItems.length <= 1}
                    aria-label={`Remove line item ${idx + 1}`}
                    onClick={() => removeLineItem(item.id)}
                    className="rounded-lg px-2 py-2 text-sm font-bold text-danger-fg transition hover:bg-danger-bg disabled:opacity-30"
                  >
                    ×
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="invoice-tax" className="mb-1.5 block text-xs font-semibold">
                Tax / GST (%)
              </label>
              <input
                id="invoice-tax"
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={form.taxRate}
                onChange={(event) => setForm({ ...form, taxRate: event.target.value })}
                className="w-full rounded-xl border border-border bg-surface-muted/40 px-4 py-2.5 text-sm text-foreground outline-none focus:border-accent"
              />
            </div>

            <div>
              <label htmlFor="invoice-discount" className="mb-1.5 block text-xs font-semibold">
                Discount (₹)
              </label>
              <input
                id="invoice-discount"
                type="number"
                min="0"
                step="any"
                value={form.discountAmount}
                onChange={(event) =>
                  setForm({ ...form, discountAmount: event.target.value })
                }
                className="w-full rounded-xl border border-border bg-surface-muted/40 px-4 py-2.5 text-sm text-foreground outline-none focus:border-accent"
              />
            </div>
          </div>

          <div>
            <label htmlFor="invoice-notes" className="mb-1.5 block text-xs font-semibold">
              Notes <span className="font-normal text-muted">(optional)</span>
            </label>
            <textarea
              id="invoice-notes"
              rows={2}
              placeholder="Payment terms, bank details, thank-you note..."
              value={form.notes}
              onChange={(event) => setForm({ ...form, notes: event.target.value })}
              className="w-full resize-none rounded-xl border border-border bg-surface-muted/40 px-4 py-2.5 text-sm text-foreground outline-none focus:border-accent"
            />
          </div>

          {/* Live Totals Breakdown */}
          <div className="space-y-1.5 rounded-2xl border border-accent-soft-border bg-accent-soft p-4 text-sm">
            <div className="flex justify-between text-muted">
              <span>Subtotal</span>
              <span>{formatCurrency(liveTotals.subtotal)}</span>
            </div>
            <div className="flex justify-between text-muted">
              <span>Tax ({Number(form.taxRate) || 0}%)</span>
              <span>{formatCurrency(liveTotals.taxAmount)}</span>
            </div>
            <div className="flex justify-between text-muted">
              <span>Discount</span>
              <span>−{formatCurrency(liveTotals.discountAmount)}</span>
            </div>
            <div className="flex justify-between border-t border-accent-soft-border pt-2 text-base font-bold text-foreground">
              <span>Grand Total</span>
              <span>{formatCurrency(liveTotals.grandTotal)}</span>
            </div>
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
              {editingId !== null ? "Save Changes" : "Create Invoice"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete invoice?"
        message={
          deleteTarget
            ? `Permanently delete invoice ${deleteTarget.invoiceNo}? It has no recorded payments.`
            : ""
        }
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
