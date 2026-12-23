"use client";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { Modal } from "@/components/shared/modal";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatCurrency } from "@/lib/formatters";
import { useInvoices } from "../hooks/use-invoices";
import type { InvoiceStatus } from "../types";

export function InvoicesView() {
  const {
    customers,
    invoices,
    filteredInvoices,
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
    submitForm,
    deleteTarget,
    setDeleteTarget,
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
        subtitle="Create, manage and track your business invoices."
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

      <div className="mb-8 grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Invoices"
          value={invoices.length.toLocaleString("en-IN")}
        />
        <StatCard label="Total Amount" value={formatCurrency(totals.totalAmount)} />
        <StatCard
          label="Paid Amount"
          value={formatCurrency(totals.paidAmount)}
          valueTone="success"
        />
        <StatCard
          label="Pending & Overdue"
          value={formatCurrency(totals.unpaidAmount)}
          valueTone="warning"
        />
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center md:p-6">
          <div>
            <h2 className="text-lg font-bold">All Invoices</h2>
            <p className="mt-1 text-xs text-muted">
              Manage all your invoices in one place.
            </p>
          </div>

          <input
            type="text"
            aria-label="Search invoices"
            placeholder="Search invoice or customer..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent sm:max-w-xs"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left">
            <thead>
              <tr className="border-y border-border bg-surface-subtle text-[11px] text-muted">
                <th className="px-6 py-4 font-semibold">INVOICE</th>
                <th className="px-6 py-4 font-semibold">CUSTOMER</th>
                <th className="px-6 py-4 font-semibold">AMOUNT</th>
                <th className="px-6 py-4 font-semibold">ISSUE DATE</th>
                <th className="px-6 py-4 font-semibold">DUE DATE</th>
                <th className="px-6 py-4 font-semibold">STATUS</th>
                <th className="px-6 py-4 font-semibold">ACTIONS</th>
              </tr>
            </thead>

            <tbody>
              {filteredInvoices.map((invoice) => (
                <tr
                  key={invoice.id}
                  className="border-b border-border/60 text-sm transition hover:bg-surface-muted/60"
                >
                  <td className="px-6 py-5 font-semibold text-accent">
                    {invoice.invoiceNo}
                  </td>
                  <td className="px-6 py-5 font-medium">{invoice.customer}</td>
                  <td className="px-6 py-5 font-semibold">
                    {formatCurrency(invoice.amount)}
                  </td>
                  <td className="px-6 py-5 text-muted">{invoice.issueDate}</td>
                  <td className="px-6 py-5 text-muted">{invoice.dueDate}</td>
                  <td className="px-6 py-5">
                    <StatusBadge
                      label={invoice.status}
                      tone={statusTone(invoice.status)}
                    />
                  </td>
                  <td className="px-6 py-5">
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() => openEditForm(invoice)}
                        className="font-semibold text-accent hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(invoice)}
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

          {filteredInvoices.length === 0 && (
            <EmptyState message="No invoices found." />
          )}
        </div>

        <div className="border-t border-border p-5 text-xs text-muted">
          Showing {filteredInvoices.length} of {invoices.length} invoices
        </div>
      </div>

      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        title={editingId !== null ? "Edit Invoice" : "Create Invoice"}
        subtitle="Enter billing details for this invoice."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-xs font-medium text-danger-fg">
              {formError}
            </div>
          )}

          <div>
            <label htmlFor="invoice-customer" className="mb-2 block text-sm font-semibold">
              Customer
            </label>
            <select
              id="invoice-customer"
              required
              value={form.customerId}
              onChange={(event) => setForm({ ...form, customerId: event.target.value })}
              className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition focus:border-accent"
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
            <label htmlFor="invoice-amount" className="mb-2 block text-sm font-semibold">
              Invoice Amount (₹)
            </label>
            <input
              id="invoice-amount"
              required
              type="number"
              min="1"
              placeholder="Enter amount"
              value={form.amount}
              onChange={(event) => setForm({ ...form, amount: event.target.value })}
              className="w-full rounded-xl border border-border bg-surface-muted/40 px-4 py-3 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="invoice-issue-date" className="mb-2 block text-sm font-semibold">
                Issue Date
              </label>
              <input
                id="invoice-issue-date"
                required
                type="date"
                value={form.issueDate}
                onChange={(event) => setForm({ ...form, issueDate: event.target.value })}
                className="w-full rounded-xl border border-border bg-surface-muted/40 px-3 py-3 text-sm text-foreground outline-none transition focus:border-accent"
              />
            </div>

            <div>
              <label htmlFor="invoice-due-date" className="mb-2 block text-sm font-semibold">
                Due Date
              </label>
              <input
                id="invoice-due-date"
                required
                type="date"
                value={form.dueDate}
                onChange={(event) => setForm({ ...form, dueDate: event.target.value })}
                className="w-full rounded-xl border border-border bg-surface-muted/40 px-3 py-3 text-sm text-foreground outline-none transition focus:border-accent"
              />
            </div>
          </div>

          <div>
            <label htmlFor="invoice-status" className="mb-2 block text-sm font-semibold">
              Payment Status
            </label>
            <select
              id="invoice-status"
              value={form.status}
              onChange={(event) =>
                setForm({ ...form, status: event.target.value as InvoiceStatus })
              }
              className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition focus:border-accent"
            >
              <option value="Draft">Draft</option>
              <option value="Pending">Pending</option>
              <option value="Partially Paid">Partially Paid</option>
              <option value="Paid">Paid</option>
              <option value="Overdue">Overdue</option>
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
            ? `Delete invoice ${deleteTarget.invoiceNo} for ${deleteTarget.customer}?`
            : ""
        }
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
