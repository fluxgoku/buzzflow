"use client";

import { useMemo, useState } from "react";
import { useBuzzFlowData } from "@/components/providers/buzzflow-data-provider";
import { useToast } from "@/components/shared/toast-provider";
import {
  getCustomerDependencies,
  hasDuplicateEmail,
  isValidEmail,
} from "@/lib/business-rules";
import type { Customer, CustomerStatus, EntityId } from "../types";

export type CustomerSort = "newest" | "name-asc" | "name-desc" | "company";

export const EMPTY_CUSTOMER_FORM = {
  name: "",
  email: "",
  phone: "",
  company: "",
  address: "",
  notes: "",
  status: "Active" as CustomerStatus,
};

export function useCustomers() {
  const {
    customers,
    invoices,
    payments,
    meetings,
    tasks,
    isMutating,
    addCustomer,
    updateCustomer,
    deleteCustomer,
  } = useBuzzFlowData();
  const { showToast } = useToast();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | CustomerStatus>("All");
  const [sortBy, setSortBy] = useState<CustomerSort>("newest");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<EntityId | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [blockedReason, setBlockedReason] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_CUSTOMER_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const filteredCustomers = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = customers.filter((customer) => {
      const matchesStatus =
        statusFilter === "All" || customer.status === statusFilter;
      const matchesQuery =
        query === "" ||
        `${customer.name} ${customer.email} ${customer.company} ${customer.phone}`
          .toLowerCase()
          .includes(query);
      return matchesStatus && matchesQuery;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "name-asc") return a.name.localeCompare(b.name);
      if (sortBy === "name-desc") return b.name.localeCompare(a.name);
      if (sortBy === "company") return a.company.localeCompare(b.company);
      return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
    });
  }, [customers, search, statusFilter, sortBy]);

  const activeCount = useMemo(
    () => customers.filter((customer) => customer.status === "Active").length,
    [customers]
  );

  const openAddForm = () => {
    setEditingId(null);
    setFormError(null);
    setForm(EMPTY_CUSTOMER_FORM);
    setShowForm(true);
  };

  const openEditForm = (customer: Customer) => {
    setEditingId(customer.id);
    setFormError(null);
    setForm({
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
      company: customer.company,
      address: customer.address ?? "",
      notes: customer.notes ?? "",
      status: customer.status,
    });
    setShowForm(true);
  };

  const submitForm = async (): Promise<boolean> => {
    if (isMutating) return false;
    setFormError(null);

    if (!form.name.trim() || !form.email.trim() || !form.phone.trim() || !form.company.trim()) {
      setFormError("Name, email, phone number, and company are required.");
      return false;
    }

    if (!isValidEmail(form.email)) {
      setFormError("Please enter a valid email address.");
      return false;
    }

    if (hasDuplicateEmail(customers, form.email, editingId)) {
      setFormError("A customer with this email address already exists.");
      return false;
    }

    const payload = {
      name: form.name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      company: form.company.trim(),
      address: form.address.trim(),
      notes: form.notes.trim(),
      status: form.status,
    };

    const result =
      editingId !== null
        ? await updateCustomer(editingId, payload)
        : await addCustomer(payload);

    if (!result.ok) {
      setFormError(result.error);
      showToast(result.error, "error");
      return false;
    }

    showToast(
      editingId !== null
        ? `Customer "${payload.name}" updated.`
        : `Customer "${payload.name}" added.`,
      "success"
    );

    setShowForm(false);
    setEditingId(null);
    setForm(EMPTY_CUSTOMER_FORM);
    return true;
  };

  const requestDelete = (customer: Customer) => {
    const deps = getCustomerDependencies(customer.id, {
      invoices,
      payments,
      meetings,
      tasks,
    });
    if (!deps.canDelete) {
      setBlockedReason(deps.reason);
      showToast("Deletion blocked — dependent records exist.", "error");
      return;
    }
    setBlockedReason(null);
    setDeleteTarget(customer);
  };

  const confirmDelete = async () => {
    if (!deleteTarget || isMutating) return;
    const result = await deleteCustomer(deleteTarget.id);
    if (!result.ok) {
      setBlockedReason(result.error);
      showToast(result.error, "error");
    } else {
      showToast(`Customer "${deleteTarget.name}" deleted.`, "success");
    }
    setDeleteTarget(null);
  };

  return {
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
    getDependencies: (customerId: EntityId) =>
      getCustomerDependencies(customerId, { invoices, payments, meetings, tasks }),
  };
}
