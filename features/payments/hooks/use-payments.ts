"use client";

import { useMemo, useState } from "react";
import { useBuzzFlowData } from "@/components/providers/buzzflow-data-provider";
import { useToast } from "@/components/shared/toast-provider";
import { getRemainingBalanceForPayment } from "@/lib/business-rules";
import { getTodayIsoLocal } from "@/lib/formatters";
import type { EntityId, Payment, PaymentMethod, PaymentStatus } from "../types";

export type PaymentSort = "date-desc" | "date-asc" | "amount-desc";

export const EMPTY_PAYMENT_FORM = {
  invoiceId: "",
  customerId: "",
  amount: "",
  date: "",
  method: "UPI" as PaymentMethod,
  status: "Paid" as PaymentStatus,
  reference: "",
  notes: "",
};

export function usePayments() {
  const { customers, invoices, payments, isMutating, addPayment, updatePayment, deletePayment } =
    useBuzzFlowData();
  const { showToast } = useToast();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | PaymentStatus>("All");
  const [methodFilter, setMethodFilter] = useState<"All" | PaymentMethod>("All");
  const [sortBy, setSortBy] = useState<PaymentSort>("date-desc");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<EntityId | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Payment | null>(null);
  const [form, setForm] = useState(EMPTY_PAYMENT_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const nonDraftInvoices = useMemo(
    () => invoices.filter((inv) => inv.status !== "Draft"),
    [invoices]
  );

  const selectedInvoice = useMemo(
    () => invoices.find((inv) => String(inv.id) === form.invoiceId),
    [invoices, form.invoiceId]
  );

  const selectedRemaining = useMemo(() => {
    if (!selectedInvoice) return null;
    return getRemainingBalanceForPayment(selectedInvoice, payments, editingId);
  }, [selectedInvoice, payments, editingId]);

  const filteredPayments = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = payments.filter((payment) => {
      const matchesStatus =
        statusFilter === "All" || payment.status === statusFilter;
      const matchesMethod =
        methodFilter === "All" || payment.method === methodFilter;
      const matchesQuery =
        query === "" ||
        `${payment.paymentId} ${payment.reference ?? ""} ${payment.customer} ${payment.invoice}`
          .toLowerCase()
          .includes(query);
      return matchesStatus && matchesMethod && matchesQuery;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "date-asc") return a.date.localeCompare(b.date);
      if (sortBy === "amount-desc") return b.amount - a.amount;
      return b.date.localeCompare(a.date);
    });
  }, [payments, search, statusFilter, methodFilter, sortBy]);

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
      invoiceId: matchedInvoice ? String(matchedInvoice.id) : "",
      customerId: matchedCustomer ? String(matchedCustomer.id) : "",
      amount: String(payment.amount),
      date: payment.date,
      method: payment.method,
      status: payment.status,
      reference: payment.reference ?? "",
      notes: payment.notes ?? "",
    });
    setShowForm(true);
  };

  const handleInvoiceChange = (invoiceId: string) => {
    setFormError(null);
    const invoice = invoices.find((inv) => String(inv.id) === invoiceId);
    if (!invoice) {
      setForm((prev) => ({ ...prev, invoiceId }));
      return;
    }

    const remaining = getRemainingBalanceForPayment(invoice, payments, editingId);
    setForm((prev) => ({
      ...prev,
      invoiceId,
      customerId:
        invoice.customerId !== undefined
          ? String(invoice.customerId)
          : prev.customerId,
      amount: remaining > 0 ? String(remaining) : String(invoice.amount),
    }));
  };

  const submitForm = async (): Promise<boolean> => {
    if (isMutating) return false;
    setFormError(null);
    const invoice = invoices.find((inv) => String(inv.id) === form.invoiceId);
    const customer =
      customers.find((c) => String(c.id) === form.customerId) ??
      customers.find((c) => c.id === invoice?.customerId);

    if (!invoice) {
      setFormError("Please select an existing invoice.");
      return false;
    }

    const payload = {
      customerId: customer?.id ?? invoice.customerId,
      customer: customer?.name ?? invoice.customer,
      invoiceId: invoice.id,
      invoice: invoice.invoiceNo,
      amount: Number(form.amount),
      date: form.date,
      method: form.method,
      status: form.status,
      reference: form.reference.trim(),
      notes: form.notes.trim(),
    };

    const result =
      editingId !== null
        ? await updatePayment(editingId, payload)
        : await addPayment(payload);

    if (!result.ok) {
      setFormError(result.error);
      showToast(result.error, "error");
      return false;
    }

    showToast(
      editingId !== null
        ? "Payment record updated."
        : `Payment recorded for ${invoice.invoiceNo}.`,
      "success"
    );
    setShowForm(false);
    setEditingId(null);
    setForm(EMPTY_PAYMENT_FORM);
    return true;
  };

  const confirmDelete = async () => {
    if (!deleteTarget || isMutating) return;
    const result = await deletePayment(deleteTarget.id);
    if (!result.ok) {
      showToast(result.error, "error");
    } else {
      showToast(`Payment ${deleteTarget.paymentId} deleted.`, "success");
    }
    setDeleteTarget(null);
  };

  return {
    customers,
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
  };
}
