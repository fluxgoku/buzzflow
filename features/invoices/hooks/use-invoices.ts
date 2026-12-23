"use client";

import { useMemo, useState } from "react";
import { useBuzzFlowData } from "@/components/providers/buzzflow-data-provider";
import { getTodayIsoLocal } from "@/lib/formatters";
import type { EntityId, Invoice, InvoiceStatus } from "../types";

export const EMPTY_INVOICE_FORM = {
  customerId: "",
  amount: "",
  issueDate: "",
  dueDate: "",
  status: "Pending" as InvoiceStatus,
};

export function useInvoices() {
  const { customers, invoices, addInvoice, updateInvoice, deleteInvoice } =
    useBuzzFlowData();

  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<EntityId | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null);
  const [form, setForm] = useState(EMPTY_INVOICE_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const filteredInvoices = useMemo(() => {
    const query = search.toLowerCase();
    return invoices.filter(
      (invoice) =>
        invoice.invoiceNo.toLowerCase().includes(query) ||
        invoice.customer.toLowerCase().includes(query)
    );
  }, [invoices, search]);

  const totals = useMemo(() => {
    const active = invoices.filter((inv) => inv.status !== "Draft");
    const totalAmount = active.reduce((sum, inv) => sum + inv.amount, 0);
    const paidAmount = active
      .filter((inv) => inv.status === "Paid")
      .reduce((sum, inv) => sum + inv.amount, 0);
    const unpaidAmount = active
      .filter((inv) => inv.status !== "Paid")
      .reduce((sum, inv) => sum + inv.amount, 0);

    return { totalAmount, paidAmount, unpaidAmount };
  }, [invoices]);

  const openAddForm = () => {
    setEditingId(null);
    setFormError(null);
    setForm({
      ...EMPTY_INVOICE_FORM,
      issueDate: getTodayIsoLocal(),
    });
    setShowForm(true);
  };

  const openEditForm = (invoice: Invoice) => {
    setEditingId(invoice.id);
    setFormError(null);
    const matchedCustomer =
      customers.find((c) => c.id === invoice.customerId) ??
      customers.find((c) => c.name === invoice.customer);
    setForm({
      customerId: matchedCustomer ? String(matchedCustomer.id) : "",
      amount: String(invoice.amount),
      issueDate: invoice.issueDate,
      dueDate: invoice.dueDate,
      status: invoice.status,
    });
    setShowForm(true);
  };

  const submitForm = (): boolean => {
    setFormError(null);
    const selectedCustomer = customers.find(
      (customer) => String(customer.id) === form.customerId
    );

    if (!selectedCustomer || !form.amount || !form.issueDate || !form.dueDate) {
      setFormError("Please complete all required fields.");
      return false;
    }

    if (Number(form.amount) <= 0) {
      setFormError("Please enter a valid positive amount.");
      return false;
    }

    if (form.dueDate < form.issueDate) {
      setFormError("Due date cannot be earlier than the issue date.");
      return false;
    }

    const payload = {
      customerId: selectedCustomer.id,
      customer: selectedCustomer.name,
      amount: Number(form.amount),
      issueDate: form.issueDate,
      dueDate: form.dueDate,
      status: form.status,
    };

    if (editingId !== null) {
      updateInvoice(editingId, payload);
    } else {
      addInvoice(payload);
    }

    setShowForm(false);
    setEditingId(null);
    setForm(EMPTY_INVOICE_FORM);
    return true;
  };

  return {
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
    confirmDelete: () => {
      if (deleteTarget) deleteInvoice(deleteTarget.id);
    },
  };
}
