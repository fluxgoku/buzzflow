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
import { formatDate } from "@/lib/formatters";
import { useCustomers, type CustomerSort } from "../hooks/use-customers";
import type { CustomerStatus } from "../types";

export function CustomersView() {
  const {
    customers,
    filteredCustomers,
    activeCount,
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
    openAddForm,
    openEditForm,
    submitForm,
    deleteTarget,
    setDeleteTarget,
    blockedReason,
    setBlockedReason,
    requestDelete,
    confirmDelete,
  } = useCustomers();

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitForm();
  };

  return (
    <div className="mx-auto max-w-[1500px] p-5 md:p-9">
      <PageHeader
        title="Customers"
        subtitle="Manage customers, contact details, balances, and linked business records."
        action={
          <button
            type="button"
            onClick={openAddForm}
            className="whitespace-nowrap rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-foreground shadow-sm transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            + Add Customer
          </button>
        }
      />

      <div className="mb-7 grid grid-cols-1 gap-5 sm:grid-cols-3">
        <StatCard label="Total Customers" value={customers.length} />
        <StatCard label="Active Customers" value={activeCount} valueTone="success" />
        <StatCard
          label="Inactive Customers"
          value={customers.length - activeCount}
          valueTone="warning"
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
        title="All Customers"
        subtitle="Click any customer name to open their full profile, invoices, and payment history."
        toolbar={
          <SearchFilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search customers..."
            searchAriaLabel="Search customers"
          >
            <select
              aria-label="Filter customers by status"
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(event.target.value as "All" | CustomerStatus)
              }
              className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-foreground outline-none focus:border-accent"
            >
              <option value="All">All Statuses</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>

            <select
              aria-label="Sort customers"
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value as CustomerSort)}
              className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-foreground outline-none focus:border-accent"
            >
              <option value="newest">Newest First</option>
              <option value="name-asc">Name (A–Z)</option>
              <option value="name-desc">Name (Z–A)</option>
              <option value="company">Company (A–Z)</option>
            </select>
          </SearchFilterBar>
        }
        footer={`Showing ${filteredCustomers.length} of ${customers.length} customers`}
      >
        <table className="w-full min-w-[820px] text-left">
          <thead>
            <tr className="border-b border-border bg-surface-subtle text-[11px] text-muted">
              <th className="px-6 py-4 font-semibold">CUSTOMER</th>
              <th className="px-6 py-4 font-semibold">COMPANY</th>
              <th className="px-6 py-4 font-semibold">PHONE</th>
              <th className="px-6 py-4 font-semibold">STATUS</th>
              <th className="px-6 py-4 font-semibold">CREATED</th>
              <th className="px-6 py-4 font-semibold">ACTIONS</th>
            </tr>
          </thead>

          <tbody>
            {filteredCustomers.map((customer) => (
              <tr
                key={customer.id}
                className="border-b border-border/60 transition last:border-b-0 hover:bg-surface-muted/60"
              >
                <td className="px-6 py-5">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft font-bold text-accent">
                      {customer.name.charAt(0)}
                    </div>
                    <div>
                      <Link
                        href={`/customers/${customer.id}`}
                        className="whitespace-nowrap text-sm font-semibold text-foreground hover:text-accent hover:underline"
                      >
                        {customer.name}
                      </Link>
                      <p className="mt-0.5 text-xs text-muted">{customer.email}</p>
                    </div>
                  </div>
                </td>

                <td className="whitespace-nowrap px-6 py-5 text-sm text-muted">
                  {customer.company}
                </td>
                <td className="whitespace-nowrap px-6 py-5 text-sm text-muted">
                  {customer.phone}
                </td>
                <td className="px-6 py-5">
                  <StatusBadge
                    label={customer.status}
                    tone={customer.status === "Active" ? "success" : "warning"}
                  />
                </td>
                <td className="whitespace-nowrap px-6 py-5 text-xs text-muted">
                  {customer.createdAt ? formatDate(customer.createdAt) : "—"}
                </td>
                <td className="px-6 py-5">
                  <div className="flex items-center gap-3 text-sm">
                    <Link
                      href={`/customers/${customer.id}`}
                      className="font-semibold text-info-fg hover:underline"
                    >
                      View
                    </Link>
                    <button
                      type="button"
                      onClick={() => openEditForm(customer)}
                      className="font-semibold text-accent hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => requestDelete(customer)}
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

        {filteredCustomers.length === 0 && (
          <EmptyState message="No customers match your search or filter." />
        )}
      </DataTable>

      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        title={editingId !== null ? "Edit Customer" : "Add New Customer"}
        subtitle="Enter the customer information below."
        maxWidthClassName="max-w-lg"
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

          {[
            { id: "customer-name", label: "Full Name", key: "name" as const, placeholder: "Enter customer name", type: "text" },
            { id: "customer-email", label: "Email Address", key: "email" as const, placeholder: "name@company.com", type: "email" },
            { id: "customer-phone", label: "Phone Number", key: "phone" as const, placeholder: "+91 9876543210", type: "tel" },
            { id: "customer-company", label: "Company Name", key: "company" as const, placeholder: "Enter company name", type: "text" },
          ].map((field) => (
            <div key={field.key}>
              <label htmlFor={field.id} className="mb-1.5 block text-sm font-semibold">
                {field.label}
              </label>
              <input
                id={field.id}
                required
                type={field.type}
                placeholder={field.placeholder}
                value={form[field.key]}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    [field.key]: event.target.value,
                  }))
                }
                className="w-full rounded-xl border border-border bg-surface-muted/40 px-4 py-3 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent"
              />
            </div>
          ))}

          <div>
            <label htmlFor="customer-address" className="mb-1.5 block text-sm font-semibold">
              Address <span className="font-normal text-muted">(optional)</span>
            </label>
            <input
              id="customer-address"
              type="text"
              placeholder="Street, city, state, postal code"
              value={form.address}
              onChange={(event) =>
                setForm((previous) => ({ ...previous, address: event.target.value }))
              }
              className="w-full rounded-xl border border-border bg-surface-muted/40 px-4 py-3 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent"
            />
          </div>

          <div>
            <label htmlFor="customer-notes" className="mb-1.5 block text-sm font-semibold">
              Notes <span className="font-normal text-muted">(optional)</span>
            </label>
            <textarea
              id="customer-notes"
              rows={2}
              placeholder="Payment preferences, account notes..."
              value={form.notes}
              onChange={(event) =>
                setForm((previous) => ({ ...previous, notes: event.target.value }))
              }
              className="w-full resize-none rounded-xl border border-border bg-surface-muted/40 px-4 py-3 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent"
            />
          </div>

          <div>
            <label htmlFor="customer-status" className="mb-1.5 block text-sm font-semibold">
              Customer Status
            </label>
            <select
              id="customer-status"
              value={form.status}
              onChange={(event) =>
                setForm((previous) => ({
                  ...previous,
                  status: event.target.value as CustomerStatus,
                }))
              }
              className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition focus:border-accent"
            >
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>

          <div className="flex gap-3 pt-3">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="flex-1 rounded-xl border border-border bg-surface py-3 text-sm font-semibold text-foreground transition hover:bg-surface-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 rounded-xl bg-accent py-3 text-sm font-semibold text-accent-foreground transition hover:bg-accent-hover"
            >
              {editingId !== null ? "Save Changes" : "Add Customer"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete customer?"
        message={
          deleteTarget
            ? `Permanently delete ${deleteTarget.name}? This customer has no linked invoices, payments, meetings, or tasks.`
            : ""
        }
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
