"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import {
  SEED_CUSTOMERS,
  SEED_INVOICES,
  SEED_MEETINGS,
  SEED_PAYMENTS,
  SEED_TASKS,
} from "@/data/mock";
import {
  deriveInvoiceStatus,
  getPaidPaiseByInvoice,
} from "@/features/analytics/services/calculations";
import {
  getCustomerDependencies,
  getInvoiceDeletionCheck,
  validatePaymentAgainstInvoice,
} from "@/lib/business-rules";
import { formatCurrency, getNextSequentialCode, getTodayIsoLocal } from "@/lib/formatters";
import type {
  ActivityEvent,
  Customer,
  EntityId,
  Invoice,
  Meeting,
  Payment,
  Task,
  TaskStatus,
} from "@/types";

export type CustomerInput = Omit<Customer, "id" | "createdAt" | "updatedAt">;
export type InvoiceInput = Omit<Invoice, "id" | "invoiceNo" | "createdAt" | "updatedAt">;
export type PaymentInput = Omit<Payment, "id" | "paymentId" | "createdAt" | "updatedAt">;
export type MeetingInput = Omit<Meeting, "id" | "createdAt" | "updatedAt">;
export type TaskInput = Omit<Task, "id" | "createdAt" | "updatedAt">;

export type MutationResult = { ok: true } | { ok: false; error: string };

interface BuzzFlowDataContextValue {
  customers: Customer[];
  invoices: Invoice[];
  payments: Payment[];
  meetings: Meeting[];
  tasks: Task[];
  activityEvents: ActivityEvent[];
  addCustomer: (input: CustomerInput) => Customer;
  updateCustomer: (id: EntityId, input: CustomerInput) => void;
  deleteCustomer: (id: EntityId) => MutationResult;
  addInvoice: (input: InvoiceInput) => Invoice;
  updateInvoice: (id: EntityId, input: InvoiceInput) => void;
  deleteInvoice: (id: EntityId) => MutationResult;
  addPayment: (input: PaymentInput) => MutationResult & { payment?: Payment };
  updatePayment: (id: EntityId, input: PaymentInput) => MutationResult;
  deletePayment: (id: EntityId) => void;
  addMeeting: (input: MeetingInput) => Meeting;
  updateMeeting: (id: EntityId, input: MeetingInput) => void;
  deleteMeeting: (id: EntityId) => void;
  addTask: (input: TaskInput) => Task;
  updateTask: (id: EntityId, input: TaskInput) => void;
  updateTaskStatus: (id: EntityId, status: TaskStatus) => void;
  deleteTask: (id: EntityId) => void;
}

const BuzzFlowDataContext = createContext<BuzzFlowDataContextValue | null>(null);

function reconcileInvoiceStatus(
  invoices: Invoice[],
  payments: Payment[],
  invoiceId: EntityId | undefined
): Invoice[] {
  if (invoiceId === undefined) return invoices;
  const paidMap = getPaidPaiseByInvoice(invoices, payments);
  const todayIso = getTodayIsoLocal();

  return invoices.map((inv) => {
    if (inv.id !== invoiceId || inv.status === "Draft") return inv;
    const paidPaise = paidMap.get(inv.id) ?? 0;
    const nextStatus = deriveInvoiceStatus(
      { ...inv, status: paidPaise > 0 ? "Partially Paid" : "Pending" },
      paidPaise,
      todayIso
    );
    return { ...inv, status: nextStatus };
  });
}

export function BuzzFlowDataProvider({ children }: { children: ReactNode }) {
  const [customers, setCustomers] = useState<Customer[]>(SEED_CUSTOMERS);
  const [invoices, setInvoices] = useState<Invoice[]>(SEED_INVOICES);
  const [payments, setPayments] = useState<Payment[]>(SEED_PAYMENTS);
  const [meetings, setMeetings] = useState<Meeting[]>(SEED_MEETINGS);
  const [tasks, setTasks] = useState<Task[]>(SEED_TASKS);
  const [activityEvents, setActivityEvents] = useState<ActivityEvent[]>([]);

  const recordActivity = useCallback((event: Omit<ActivityEvent, "id" | "date" | "isLive">) => {
    setActivityEvents((prev) => [
      {
        ...event,
        id: `live-${Date.now()}-${prev.length}`,
        date: new Date().toISOString(),
        isLive: true,
      },
      ...prev,
    ]);
  }, []);

  const addCustomer = useCallback(
    (input: CustomerInput): Customer => {
      const todayIso = getTodayIsoLocal();
      const created: Customer = {
        id: Date.now(),
        createdAt: todayIso,
        updatedAt: todayIso,
        ...input,
      };
      setCustomers((prev) => [created, ...prev]);
      recordActivity({
        type: "customer",
        title: `New customer added: ${created.name}`,
        detail: created.company,
        href: `/customers/${created.id}`,
        entityId: created.id,
      });
      return created;
    },
    [recordActivity]
  );

  const updateCustomer = useCallback(
    (id: EntityId, input: CustomerInput) => {
      const todayIso = getTodayIsoLocal();
      setCustomers((prev) =>
        prev.map((customer) =>
          customer.id === id ? { ...customer, ...input, updatedAt: todayIso } : customer
        )
      );
      setInvoices((prev) =>
        prev.map((inv) => (inv.customerId === id ? { ...inv, customer: input.name } : inv))
      );
      setPayments((prev) =>
        prev.map((pay) => (pay.customerId === id ? { ...pay, customer: input.name } : pay))
      );
      setMeetings((prev) =>
        prev.map((mtg) => (mtg.customerId === id ? { ...mtg, customer: input.name } : mtg))
      );
      setTasks((prev) =>
        prev.map((tsk) => (tsk.customerId === id ? { ...tsk, customer: input.name } : tsk))
      );
      recordActivity({
        type: "customer",
        title: `Customer updated: ${input.name}`,
        detail: input.company,
        href: `/customers/${id}`,
        entityId: id,
      });
    },
    [recordActivity]
  );

  const deleteCustomer = useCallback(
    (id: EntityId): MutationResult => {
      const deps = getCustomerDependencies(id, { invoices, payments, meetings, tasks });
      if (!deps.canDelete) {
        return { ok: false, error: deps.reason };
      }
      setCustomers((prev) => prev.filter((customer) => customer.id !== id));
      return { ok: true };
    },
    [invoices, payments, meetings, tasks]
  );

  const addInvoice = useCallback(
    (input: InvoiceInput): Invoice => {
      const todayIso = getTodayIsoLocal();
      const created: Invoice = {
        id: Date.now(),
        invoiceNo: getNextSequentialCode(
          invoices.map((inv) => inv.invoiceNo),
          "INV"
        ),
        createdAt: todayIso,
        updatedAt: todayIso,
        ...input,
      };
      setInvoices((prev) => [created, ...prev]);
      recordActivity({
        type: "invoice",
        title: `Invoice created (${created.invoiceNo})`,
        detail: `${created.customer} · ${formatCurrency(created.amount)}`,
        href: `/invoices/${created.id}`,
        entityId: created.id,
      });
      return created;
    },
    [invoices, recordActivity]
  );

  const updateInvoice = useCallback(
    (id: EntityId, input: InvoiceInput) => {
      const todayIso = getTodayIsoLocal();
      const nextInvoices = invoices.map((inv) =>
        inv.id === id ? { ...inv, ...input, updatedAt: todayIso } : inv
      );
      setInvoices(
        input.status === "Draft"
          ? nextInvoices
          : reconcileInvoiceStatus(nextInvoices, payments, id)
      );
      setPayments((prev) =>
        prev.map((pay) =>
          pay.invoiceId === id
            ? { ...pay, customerId: input.customerId, customer: input.customer }
            : pay
        )
      );
      recordActivity({
        type: "invoice",
        title: `Invoice updated`,
        detail: `${input.customer} · ${formatCurrency(input.amount)}`,
        href: `/invoices/${id}`,
        entityId: id,
      });
    },
    [invoices, payments, recordActivity]
  );

  const deleteInvoice = useCallback(
    (id: EntityId): MutationResult => {
      const target = invoices.find((inv) => inv.id === id);
      if (!target) {
        return { ok: false, error: "Invoice not found." };
      }
      const check = getInvoiceDeletionCheck(target, payments);
      if (!check.canDelete) {
        return { ok: false, error: check.reason };
      }
      setInvoices((prev) => prev.filter((inv) => inv.id !== id));
      return { ok: true };
    },
    [invoices, payments]
  );

  const addPayment = useCallback(
    (input: PaymentInput): MutationResult & { payment?: Payment } => {
      const targetInvoice = invoices.find((inv) => inv.id === input.invoiceId);
      const validationError = validatePaymentAgainstInvoice({
        invoice: targetInvoice,
        payments,
        amount: input.amount,
        status: input.status,
        date: input.date,
      });
      if (validationError) {
        return { ok: false, error: validationError };
      }

      const todayIso = getTodayIsoLocal();
      const created: Payment = {
        id: Date.now(),
        paymentId: getNextSequentialCode(
          payments.map((pay) => pay.paymentId),
          "PAY"
        ),
        createdAt: todayIso,
        updatedAt: todayIso,
        ...input,
      };
      const nextPayments = [created, ...payments];
      setPayments(nextPayments);
      setInvoices((prev) => reconcileInvoiceStatus(prev, nextPayments, input.invoiceId));
      recordActivity({
        type: "payment",
        title:
          created.status === "Paid"
            ? `Payment recorded (${created.paymentId})`
            : `Pending payment logged (${created.paymentId})`,
        detail: `${created.customer} · ${formatCurrency(created.amount)}`,
        href: "/payments",
        entityId: created.id,
      });
      return { ok: true, payment: created };
    },
    [invoices, payments, recordActivity]
  );

  const updatePayment = useCallback(
    (id: EntityId, input: PaymentInput): MutationResult => {
      const targetInvoice = invoices.find((inv) => inv.id === input.invoiceId);
      const validationError = validatePaymentAgainstInvoice({
        invoice: targetInvoice,
        payments,
        amount: input.amount,
        status: input.status,
        date: input.date,
        excludePaymentId: id,
      });
      if (validationError) {
        return { ok: false, error: validationError };
      }

      const previous = payments.find((pay) => pay.id === id);
      const nextPayments = payments.map((pay) =>
        pay.id === id ? { ...pay, ...input, updatedAt: getTodayIsoLocal() } : pay
      );
      setPayments(nextPayments);
      setInvoices((prev) => {
        const afterNew = reconcileInvoiceStatus(prev, nextPayments, input.invoiceId);
        if (previous?.invoiceId !== undefined && previous.invoiceId !== input.invoiceId) {
          return reconcileInvoiceStatus(afterNew, nextPayments, previous.invoiceId);
        }
        return afterNew;
      });
      recordActivity({
        type: "payment",
        title: `Payment updated`,
        detail: `${input.customer} · ${input.status}`,
        href: "/payments",
        entityId: id,
      });
      return { ok: true };
    },
    [invoices, payments, recordActivity]
  );

  const deletePayment = useCallback(
    (id: EntityId) => {
      const target = payments.find((pay) => pay.id === id);
      const remaining = payments.filter((pay) => pay.id !== id);
      setPayments(remaining);
      if (target?.invoiceId !== undefined) {
        setInvoices((prev) =>
          reconcileInvoiceStatus(prev, remaining, target.invoiceId)
        );
      }
    },
    [payments]
  );

  const addMeeting = useCallback(
    (input: MeetingInput): Meeting => {
      const todayIso = getTodayIsoLocal();
      const created: Meeting = {
        id: Date.now(),
        createdAt: todayIso,
        updatedAt: todayIso,
        ...input,
      };
      setMeetings((prev) => [created, ...prev]);
      recordActivity({
        type: "meeting",
        title: `Meeting scheduled: ${created.title}`,
        detail: `${created.customer} · ${created.date}`,
        href: "/meetings",
        entityId: created.id,
      });
      return created;
    },
    [recordActivity]
  );

  const updateMeeting = useCallback((id: EntityId, input: MeetingInput) => {
    setMeetings((prev) =>
      prev.map((meeting) =>
        meeting.id === id ? { ...meeting, ...input, updatedAt: getTodayIsoLocal() } : meeting
      )
    );
  }, []);

  const deleteMeeting = useCallback((id: EntityId) => {
    setMeetings((prev) => prev.filter((meeting) => meeting.id !== id));
  }, []);

  const addTask = useCallback(
    (input: TaskInput): Task => {
      const todayIso = getTodayIsoLocal();
      const created: Task = {
        id: Date.now(),
        createdAt: todayIso,
        updatedAt: todayIso,
        ...input,
      };
      setTasks((prev) => [created, ...prev]);
      recordActivity({
        type: "task",
        title: `Task created: ${created.title}`,
        detail: created.customer || created.assignee,
        href: "/tasks",
        entityId: created.id,
      });
      return created;
    },
    [recordActivity]
  );

  const updateTask = useCallback((id: EntityId, input: TaskInput) => {
    setTasks((prev) =>
      prev.map((task) =>
        task.id === id ? { ...task, ...input, updatedAt: getTodayIsoLocal() } : task
      )
    );
  }, []);

  const updateTaskStatus = useCallback(
    (id: EntityId, status: TaskStatus) => {
      const target = tasks.find((task) => task.id === id);
      setTasks((prev) =>
        prev.map((task) =>
          task.id === id ? { ...task, status, updatedAt: getTodayIsoLocal() } : task
        )
      );
      if (target && status === "Completed") {
        recordActivity({
          type: "task",
          title: `Task completed: ${target.title}`,
          detail: target.customer || target.assignee,
          href: "/tasks",
          entityId: id,
        });
      }
    },
    [tasks, recordActivity]
  );

  const deleteTask = useCallback((id: EntityId) => {
    setTasks((prev) => prev.filter((task) => task.id !== id));
  }, []);

  const value = useMemo<BuzzFlowDataContextValue>(
    () => ({
      customers,
      invoices,
      payments,
      meetings,
      tasks,
      activityEvents,
      addCustomer,
      updateCustomer,
      deleteCustomer,
      addInvoice,
      updateInvoice,
      deleteInvoice,
      addPayment,
      updatePayment,
      deletePayment,
      addMeeting,
      updateMeeting,
      deleteMeeting,
      addTask,
      updateTask,
      updateTaskStatus,
      deleteTask,
    }),
    [
      customers,
      invoices,
      payments,
      meetings,
      tasks,
      activityEvents,
      addCustomer,
      updateCustomer,
      deleteCustomer,
      addInvoice,
      updateInvoice,
      deleteInvoice,
      addPayment,
      updatePayment,
      deletePayment,
      addMeeting,
      updateMeeting,
      deleteMeeting,
      addTask,
      updateTask,
      updateTaskStatus,
      deleteTask,
    ]
  );

  return (
    <BuzzFlowDataContext.Provider value={value}>
      {children}
    </BuzzFlowDataContext.Provider>
  );
}

export function useBuzzFlowData(): BuzzFlowDataContextValue {
  const context = useContext(BuzzFlowDataContext);
  if (!context) {
    throw new Error("useBuzzFlowData must be used inside BuzzFlowDataProvider.");
  }
  return context;
}
