"use client";

import { useMemo, useState } from "react";
import { useBuzzFlowData } from "@/components/providers/buzzflow-data-provider";
import type { Customer, CustomerInput, CustomerStatus, EntityId } from "../types";

export const EMPTY_CUSTOMER_FORM = {
  name: "",
  email: "",
  phone: "",
  company: "",
  status: "Active" as CustomerStatus,
};

export function useCustomers() {
  const { customers, addCustomer, updateCustomer, deleteCustomer } =
    useBuzzFlowData();

  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<EntityId | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [form, setForm] = useState(EMPTY_CUSTOMER_FORM);

  const filteredCustomers = useMemo(() => {
    const query = search.toLowerCase();
    return customers.filter((customer) =>
      `${customer.name} ${customer.email} ${customer.company}`
        .toLowerCase()
        .includes(query)
    );
  }, [customers, search]);

  const activeCount = useMemo(
    () => customers.filter((customer) => customer.status === "Active").length,
    [customers]
  );

  const openAddForm = () => {
    setEditingId(null);
    setForm(EMPTY_CUSTOMER_FORM);
    setShowForm(true);
  };

  const openEditForm = (customer: Customer) => {
    setEditingId(customer.id);
    setForm({
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
      company: customer.company,
      status: customer.status,
    });
    setShowForm(true);
  };

  const submitForm = (input: CustomerInput) => {
    if (editingId !== null) {
      updateCustomer(editingId, input);
    } else {
      addCustomer(input);
    }
    setShowForm(false);
    setEditingId(null);
  };

  return {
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
    confirmDelete: () => {
      if (deleteTarget) deleteCustomer(deleteTarget.id);
    },
  };
}
