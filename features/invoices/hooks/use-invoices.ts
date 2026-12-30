"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useBuzzFlowData } from "@/components/providers/buzzflow-data-provider";
import { useToast } from "@/components/shared/toast-provider";
import {
  computeInvoiceAnalytics,
} from "@/features/analytics/services/calculations";
import {
  computeInvoiceTotals,
  getInvoiceDeletionCheck,
  isValidIsoCalendarDate,
} from "@/lib/business-rules";
import { getTodayIsoLocal } from "@/lib/formatters";
import type { EntityId, Invoice, InvoiceLineItem, InvoiceStatus } from "../types";

export type InvoiceSort = "issue-desc" | "due-asc" | "amount-desc" | "balance-desc";

const noopSubscribe = () => () => {};
const getServerToday = () => "";

function makeBlankLineItem(): InvoiceLineItem {
  return {
    id: `li-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    description: "",
    quantity: 1,
    unitPrice: 0,
  };
}

export interface InvoiceFormState {
  customerId: string;
  issueDate: string;
  dueDate: string;
  status: InvoiceStatus;
  lineItems: InvoiceLineItem[];
  taxRate: string;
  discountAmount: string;
  notes: string;
}

const INITIAL_INVOICE_FORM: InvoiceFormState = {
  customerId: "",
  issueDate: "",
  dueDate: "",
  status: "Pending",
  lineItems: [{ id: "li-initial-1", description: "", quantity: 1, unitPrice: 0 }],
  taxRate: "0",
  discountAmount: "0",
  notes: "",
};

export function createEmptyInvoiceForm(): InvoiceFormState {
  return {
    customerId: "",
    issueDate: getTodayIsoLocal(),
    dueDate: "",
    status: "Pending",
    lineItems: [makeBlankLineItem()],
    taxRate: "0",
    discountAmount: "0",
    notes: "",
  };
}

export function useInvoices() {
  const { customers, invoices, payments, isMutating, addInvoice, updateInvoice, deleteInvoice } =
    useBuzzFlowData();
  const { showToast } = useToast();
  const todayIso = useSyncExternalStore(noopSubscribe, getTodayIsoLocal, getServerToday);
  const referenceDateIso = todayIso || "2026-12-23";

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | InvoiceStatus>("All");
  const [sortBy, setSortBy] = useState<InvoiceSort>("issue-desc");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<EntityId | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null);
  const [blockedReason, setBlockedReason] = useState<string | null>(null);
  const [form, setForm] = useState<InvoiceFormState>(INITIAL_INVOICE_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const analytics = useMemo(
    () => computeInvoiceAnalytics(invoices, payments, referenceDateIso),
    [invoices, payments, referenceDateIso]
  );

  const summaryById = useMemo(
    () => new Map(analytics.perInvoice.map((row) => [row.id, row])),
    [analytics.perInvoice]
  );

  const filteredInvoices = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = invoices.filter((invoice) => {
      const effectiveStatus =
        summaryById.get(invoice.id)?.effectiveStatus ?? invoice.status;
      const matchesStatus =
        statusFilter === "All" || effectiveStatus === statusFilter;
      const matchesQuery =
        query === "" ||
        invoice.invoiceNo.toLowerCase().includes(query) ||
        invoice.customer.toLowerCase().includes(query);
      return matchesStatus && matchesQuery;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "due-asc") return a.dueDate.localeCompare(b.dueDate);
      if (sortBy === "amount-desc") return b.amount - a.amount;
      if (sortBy === "balance-desc") {
        const balA = summaryById.get(a.id)?.outstandingAmount ?? 0;
        const balB = summaryById.get(b.id)?.outstandingAmount ?? 0;
        return balB - balA;
      }
      return b.issueDate.localeCompare(a.issueDate);
    });
  }, [invoices, search, statusFilter, sortBy, summaryById]);

  const liveTotals = useMemo(
    () =>
      computeInvoiceTotals({
        lineItems: form.lineItems,
        taxRate: Number(form.taxRate) || 0,
        discountAmount: Number(form.discountAmount) || 0,
      }),
    [form.lineItems, form.taxRate, form.discountAmount]
  );

  const openAddForm = () => {
    setEditingId(null);
    setFormError(null);
    setForm(createEmptyInvoiceForm());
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
      issueDate: invoice.issueDate,
      dueDate: invoice.dueDate,
      status: invoice.status,
      lineItems:
        invoice.lineItems && invoice.lineItems.length > 0
          ? invoice.lineItems.map((item) => ({ ...item }))
          : [
              {
                id: `li-legacy-${invoice.id}`,
                description: `Invoice ${invoice.invoiceNo} services`,
                quantity: 1,
                unitPrice: invoice.amount,
              },
            ],
      taxRate: String(invoice.taxRate ?? 0),
      discountAmount: String(invoice.discountAmount ?? 0),
      notes: invoice.notes ?? "",
    });
    setShowForm(true);
  };

  const addLineItem = () => {
    setForm((prev) => ({
      ...prev,
      lineItems: [...prev.lineItems, makeBlankLineItem()],
    }));
  };

  const updateLineItem = (
    id: string,
    patch: Partial<Pick<InvoiceLineItem, "description" | "quantity" | "unitPrice">>
  ) => {
    setForm((prev) => ({
      ...prev,
      lineItems: prev.lineItems.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    }));
  };

  const removeLineItem = (id: string) => {
    setForm((prev) => ({
      ...prev,
      lineItems:
        prev.lineItems.length > 1
          ? prev.lineItems.filter((item) => item.id !== id)
          : prev.lineItems,
    }));
  };

  const submitForm = async (): Promise<boolean> => {
    if (isMutating) return false;
    setFormError(null);
    const selectedCustomer = customers.find(
      (customer) => String(customer.id) === form.customerId
    );

    if (!selectedCustomer) {
      setFormError("Please select a valid customer.");
      return false;
    }
    if (!isValidIsoCalendarDate(form.issueDate) || !isValidIsoCalendarDate(form.dueDate)) {
      setFormError("Please enter valid issue and due dates.");
      return false;
    }
    if (form.dueDate < form.issueDate) {
      setFormError("Due date cannot be earlier than the issue date.");
      return false;
    }
    if (form.lineItems.length === 0) {
      setFormError("Please include at least one line item.");
      return false;
    }

    for (const item of form.lineItems) {
      if (!item.description.trim()) {
        setFormError("Every line item must have a description.");
        return false;
      }
      if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
        setFormError("Line item quantities must be greater than zero.");
        return false;
      }
      if (!Number.isFinite(item.unitPrice) || item.unitPrice <= 0) {
        setFormError("Line item unit prices must be greater than zero.");
        return false;
      }
    }

    const taxRate = Number(form.taxRate);
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
      setFormError("Tax rate must be between 0% and 100%.");
      return false;
    }

    const rawDiscount = Number(form.discountAmount);
    if (!Number.isFinite(rawDiscount) || rawDiscount < 0) {
      setFormError("Discount cannot be negative.");
      return false;
    }

    const subtotalPlusTax = liveTotals.subtotal + liveTotals.taxAmount;
    if (rawDiscount > subtotalPlusTax) {
      setFormError("Discount cannot exceed the subtotal plus tax.");
      return false;
    }

    if (liveTotals.grandTotal <= 0) {
      setFormError("Invoice grand total must be greater than zero.");
      return false;
    }

    const payload = {
      customerId: selectedCustomer.id,
      customer: selectedCustomer.name,
      amount: liveTotals.grandTotal,
      issueDate: form.issueDate,
      dueDate: form.dueDate,
      status: form.status,
      lineItems: form.lineItems.map((item) => ({
        ...item,
        description: item.description.trim(),
      })),
      taxRate,
      discountAmount: rawDiscount,
      notes: form.notes.trim(),
    };

    if (editingId !== null) {
      const result = await updateInvoice(editingId, payload);
      if (!result.ok) {
        setFormError(result.error);
        showToast(result.error, "error");
        return false;
      }
      showToast("Invoice updated.", "success");
    } else {
      const result = await addInvoice(payload);
      if (!result.ok) {
        setFormError(result.error);
        showToast(result.error, "error");
        return false;
      }
      showToast(`Invoice ${result.data.invoiceNo} created.`, "success");
    }

    setShowForm(false);
    setEditingId(null);
    setForm(createEmptyInvoiceForm());
    return true;
  };

  const requestDelete = (invoice: Invoice) => {
    const check = getInvoiceDeletionCheck(invoice, payments);
    if (!check.canDelete) {
      setBlockedReason(check.reason);
      showToast("Cannot delete invoice with recorded payments.", "error");
      return;
    }
    setBlockedReason(null);
    setDeleteTarget(invoice);
  };

  const confirmDelete = async () => {
    if (!deleteTarget || isMutating) return;
    const result = await deleteInvoice(deleteTarget.id);
    if (!result.ok) {
      setBlockedReason(result.error);
      showToast(result.error, "error");
    } else {
      showToast(`Invoice ${deleteTarget.invoiceNo} deleted.`, "success");
    }
    setDeleteTarget(null);
  };

  return {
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
  };
}
