"use client";

import { useMemo, useState } from "react";
import { useBuzzFlowData } from "@/components/providers/buzzflow-data-provider";
import { getTodayIsoLocal } from "@/lib/formatters";
import type { EntityId, Payment, PaymentMethod, PaymentStatus } from "../types";

export const EMPTY_PAYMENT_FORM = {
  customerId: "",
  invoiceId: "",
  amount: "",
  date: "",
  method: "UPI" as PaymentMethod,
  status: "Paid" as PaymentStatus,
};

export function usePayments() {
  const { customers, invoices, payments, addPayment, updatePayment, deletePayment } =
    useBuzzFlowData();

  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<EntityId | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Payment | null>(null);
  const [form, setForm] = useState(EMPTY_PAYMENT_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const filteredPayments = useMemo(() => {
    const query = search.toLowerCase();
    return payments.filter(
      (payment) =>
        payment.paymentId.toLowerCase().includes(query) ||
        payment.customer.toLowerCase().includes(query) ||
        payment.invoice.toLowerCase().includes(query)
    );
  }, [payments, search]);

  const totals = useMemo(() => {
    const totalReceived = payments
      .filter((pay) => pay.status === "Paid")
      .reduce((sum, pay) => sum + pay.amount, 0);
    const totalPending = payments
      .filter((pay) => pay.status === "Pending")
      .reduce((sum, pay) => sum + pay.amount, 0);

    return { totalReceived, totalPending };
  }, [payments]);

  const openAddForm = () => {
    setEditingId(null);
    setFormError(null);
    setForm({
      ...EMPTY_PAYMENT_FORM,
      date: getTodayIsoLocal(),
    });
    setShowForm(true);
  };

  const openEditForm = (payment: Payment) => {
    setEditingId(payment.id);
    setFormError(null);
    const matchedCustomer =
      customers.find((c) => c.id === payment.customerId) ??
      customers.find((c) => c.name === payment.customer);
    const matchedInvoice =
      invoices.find((i) => i.id === payment.invoiceId) ??
      invoices.find((i) => i.invoiceNo === payment.invoice);

    setForm({
      customerId: matchedCustomer ? String(matchedCustomer.id) : "",
      invoiceId: matchedInvoice ? String(matchedInvoice.id) : "",
      amount: String(payment.amount),
      date: payment.date,
      method: payment.method,
      status: payment.status,
    });
    setShowForm(true);
  };

  const handleInvoiceChange = (invoiceId: string) => {
    const selectedInvoice = invoices.find((inv) => String(inv.id) === invoiceId);
    if (!selectedInvoice) {
      setForm((prev) => ({ ...prev, invoiceId }));
      return;
    }

    setForm((prev) => ({
      ...prev,
      invoiceId,
      customerId:
        selectedInvoice.customerId !== undefined
          ? String(selectedInvoice.customerId)
          : prev.customerId,
      amount: String(selectedInvoice.amount),
    }));
  };

  const submitForm = (): boolean => {
    setFormError(null);
    const selectedInvoice = invoices.find((inv) => String(inv.id) === form.invoiceId);
    const selectedCustomer = customers.find((c) => String(c.id) === form.customerId);

    if (!selectedInvoice || !selectedCustomer) {
      setFormError("Please select both a customer and an invoice.");
      return false;
    }

    if (Number(form.amount) <= 0) {
      setFormError("Please enter a valid payment amount.");
      return false;
    }

    const payload = {
      customerId: selectedCustomer.id,
      customer: selectedCustomer.name,
      invoiceId: selectedInvoice.id,
      invoice: selectedInvoice.invoiceNo,
      amount: Number(form.amount),
      date: form.date,
      method: form.method,
      status: form.status,
    };

    if (editingId !== null) {
      updatePayment(editingId, payload);
    } else {
      addPayment(payload);
    }

    setShowForm(false);
    setEditingId(null);
    setForm(EMPTY_PAYMENT_FORM);
    return true;
  };

  return {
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
    confirmDelete: () => {
      if (deleteTarget) deletePayment(deleteTarget.id);
    },
  };
}
