"use client";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { Modal } from "@/components/shared/modal";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { useCustomers } from "../hooks/use-customers";
import type { CustomerStatus } from "../types";

export function CustomersView() {
  const {
    customers,
    filteredCustomers,
    activeCount,
    search,
    setSearch,
    showForm,
    setShowForm,
    editingId,
    form,
    setForm,
    openAddForm,
    openEditForm,
    submitForm,
    deleteTarget,
    setDeleteTarget,
    confirmDelete,
  } = useCustomers();

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitForm(form);
  };

  return (
    <div className="mx-auto max-w-[1500px] p-5 md:p-9">
      <PageHeader
        title="Customers"
        subtitle="Manage and organize your business customers."
        action={
          <button
            type="button"
            onClick={openAddForm}
            className="rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-foreground shadow-sm transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center md:p-6">
          <div>
            <h2 className="text-lg font-bold">All Customers</h2>
            <p className="mt-1 text-xs text-muted">Your customer directory</p>
          </div>

          <input
            type="text"
            aria-label="Search customers"
            placeholder="Search customers..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent sm:w-[280px]"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left">
            <thead>
              <tr className="border-y border-border bg-surface-subtle text-[11px] text-muted">
                <th className="px-6 py-4 font-semibold">CUSTOMER</th>
                <th className="px-6 py-4 font-semibold">COMPANY</th>
                <th className="px-6 py-4 font-semibold">PHONE</th>
                <th className="px-6 py-4 font-semibold">STATUS</th>
                <th className="px-6 py-4 font-semibold">ACTIONS</th>
              </tr>
            </thead>

            <tbody>
              {filteredCustomers.map((customer) => (
                <tr
                  key={customer.id}
                  className="border-b border-border/60 transition hover:bg-surface-muted/60"
                >
                  <td className="px-6 py-5">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft font-bold text-accent">
                        {customer.name.charAt(0)}
                      </div>
                      <div>
                        <p className="whitespace-nowrap text-sm font-semibold">
                          {customer.name}
                        </p>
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
                  <td className="px-6 py-5">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => openEditForm(customer)}
                        className="text-sm font-semibold text-accent hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(customer)}
                        className="text-sm font-semibold text-danger-fg hover:underline"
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
            <EmptyState message="No customers found." />
          )}
        </div>

        <div className="border-t border-border p-5 text-xs text-muted">
          Showing {filteredCustomers.length} of {customers.length} customers
        </div>
      </div>

      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        title={editingId !== null ? "Edit Customer" : "Add New Customer"}
        subtitle="Enter the customer information below."
        maxWidthClassName="max-w-[500px]"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {[
            { id: "customer-name", label: "Full Name", key: "name" as const, placeholder: "Enter customer name", type: "text" },
            { id: "customer-email", label: "Email Address", key: "email" as const, placeholder: "Enter email address", type: "email" },
            { id: "customer-phone", label: "Phone Number", key: "phone" as const, placeholder: "Enter phone number", type: "tel" },
            { id: "customer-company", label: "Company Name", key: "company" as const, placeholder: "Enter company name", type: "text" },
          ].map((field) => (
            <div key={field.key}>
              <label htmlFor={field.id} className="mb-2 block text-sm font-semibold">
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
            <label htmlFor="customer-status" className="mb-2 block text-sm font-semibold">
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
            ? `Remove ${deleteTarget.name} from your customer directory? Existing invoice history will keep the customer name.`
            : ""
        }
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
