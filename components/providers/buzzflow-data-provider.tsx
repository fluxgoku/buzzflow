"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import {
  SEED_CUSTOMERS,
  SEED_INVOICES,
  SEED_MEETINGS,
  SEED_PAYMENTS,
  SEED_TASKS,
} from "@/data/mock";
import { getNextSequentialCode } from "@/lib/formatters";
import type {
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

interface BuzzFlowDataContextValue {
  customers: Customer[];
  invoices: Invoice[];
  payments: Payment[];
  meetings: Meeting[];
  tasks: Task[];
  addCustomer: (input: CustomerInput) => Customer;
  updateCustomer: (id: EntityId, input: CustomerInput) => void;
  deleteCustomer: (id: EntityId) => void;
  addInvoice: (input: InvoiceInput) => Invoice;
  updateInvoice: (id: EntityId, input: InvoiceInput) => void;
  deleteInvoice: (id: EntityId) => void;
  addPayment: (input: PaymentInput) => Payment;
  updatePayment: (id: EntityId, input: PaymentInput) => void;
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

export function BuzzFlowDataProvider({ children }: { children: ReactNode }) {
  const [customers, setCustomers] = useState<Customer[]>(SEED_CUSTOMERS);
  const [invoices, setInvoices] = useState<Invoice[]>(SEED_INVOICES);
  const [payments, setPayments] = useState<Payment[]>(SEED_PAYMENTS);
  const [meetings, setMeetings] = useState<Meeting[]>(SEED_MEETINGS);
  const [tasks, setTasks] = useState<Task[]>(SEED_TASKS);

  const addCustomer = useCallback((input: CustomerInput): Customer => {
    const created: Customer = { id: Date.now(), ...input };
    setCustomers((prev) => [created, ...prev]);
    return created;
  }, []);

  const updateCustomer = useCallback((id: EntityId, input: CustomerInput) => {
    setCustomers((prev) =>
      prev.map((customer) => (customer.id === id ? { ...customer, ...input } : customer))
    );
    // Keep linked display names in sync when a customer is renamed.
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
  }, []);

  const deleteCustomer = useCallback((id: EntityId) => {
    setCustomers((prev) => prev.filter((customer) => customer.id !== id));
    setInvoices((prev) =>
      prev.map((inv) => (inv.customerId === id ? { ...inv, customerId: undefined } : inv))
    );
    setPayments((prev) =>
      prev.map((pay) => (pay.customerId === id ? { ...pay, customerId: undefined } : pay))
    );
    setMeetings((prev) =>
      prev.map((mtg) => (mtg.customerId === id ? { ...mtg, customerId: undefined } : mtg))
    );
    setTasks((prev) =>
      prev.map((tsk) => (tsk.customerId === id ? { ...tsk, customerId: undefined } : tsk))
    );
  }, []);

  const addInvoice = useCallback(
    (input: InvoiceInput): Invoice => {
      const created: Invoice = {
        id: Date.now(),
        invoiceNo: getNextSequentialCode(
          invoices.map((inv) => inv.invoiceNo),
          "INV"
        ),
        ...input,
      };
      setInvoices((prev) => [created, ...prev]);
      return created;
    },
    [invoices]
  );

  const updateInvoice = useCallback((id: EntityId, input: InvoiceInput) => {
    setInvoices((prev) =>
      prev.map((inv) => (inv.id === id ? { ...inv, ...input } : inv))
    );
    setPayments((prev) =>
      prev.map((pay) =>
        pay.invoiceId === id
          ? { ...pay, customerId: input.customerId, customer: input.customer }
          : pay
      )
    );
  }, []);

  const deleteInvoice = useCallback((id: EntityId) => {
    setInvoices((prev) => prev.filter((inv) => inv.id !== id));
    setPayments((prev) =>
      prev.map((pay) => (pay.invoiceId === id ? { ...pay, invoiceId: undefined } : pay))
    );
  }, []);

  const addPayment = useCallback(
    (input: PaymentInput): Payment => {
      const created: Payment = {
        id: Date.now(),
        paymentId: getNextSequentialCode(
          payments.map((pay) => pay.paymentId),
          "PAY"
        ),
        ...input,
      };
      setPayments((prev) => [created, ...prev]);

      // Keep linked invoice status consistent when a payment is recorded as Paid.
      if (input.status === "Paid" && input.invoiceId !== undefined) {
        setInvoices((prev) =>
          prev.map((inv) =>
            inv.id === input.invoiceId ? { ...inv, status: "Paid" } : inv
          )
        );
      }
      return created;
    },
    [payments]
  );

  const updatePayment = useCallback(
    (id: EntityId, input: PaymentInput) => {
      const updatedList = payments.map((pay) =>
        pay.id === id ? { ...pay, ...input } : pay
      );
      setPayments(updatedList);

      if (input.invoiceId !== undefined) {
        const hasPaid = updatedList.some(
          (pay) => pay.invoiceId === input.invoiceId && pay.status === "Paid"
        );
        setInvoices((prev) =>
          prev.map((inv) => {
            if (inv.id !== input.invoiceId) return inv;
            if (hasPaid) return { ...inv, status: "Paid" };
            return inv.status === "Paid" ? { ...inv, status: "Pending" } : inv;
          })
        );
      }
    },
    [payments]
  );

  const deletePayment = useCallback(
    (id: EntityId) => {
      const target = payments.find((pay) => pay.id === id);
      const remaining = payments.filter((pay) => pay.id !== id);
      setPayments(remaining);

      if (target?.invoiceId !== undefined && target.status === "Paid") {
        const stillPaid = remaining.some(
          (pay) => pay.invoiceId === target.invoiceId && pay.status === "Paid"
        );
        if (!stillPaid) {
          setInvoices((prev) =>
            prev.map((inv) =>
              inv.id === target.invoiceId && inv.status === "Paid"
                ? { ...inv, status: "Pending" }
                : inv
            )
          );
        }
      }
    },
    [payments]
  );

  const addMeeting = useCallback((input: MeetingInput): Meeting => {
    const created: Meeting = { id: Date.now(), ...input };
    setMeetings((prev) => [created, ...prev]);
    return created;
  }, []);

  const updateMeeting = useCallback((id: EntityId, input: MeetingInput) => {
    setMeetings((prev) =>
      prev.map((meeting) => (meeting.id === id ? { ...meeting, ...input } : meeting))
    );
  }, []);

  const deleteMeeting = useCallback((id: EntityId) => {
    setMeetings((prev) => prev.filter((meeting) => meeting.id !== id));
  }, []);

  const addTask = useCallback((input: TaskInput): Task => {
    const created: Task = { id: Date.now(), ...input };
    setTasks((prev) => [created, ...prev]);
    return created;
  }, []);

  const updateTask = useCallback((id: EntityId, input: TaskInput) => {
    setTasks((prev) =>
      prev.map((task) => (task.id === id ? { ...task, ...input } : task))
    );
  }, []);

  const updateTaskStatus = useCallback((id: EntityId, status: TaskStatus) => {
    setTasks((prev) =>
      prev.map((task) => (task.id === id ? { ...task, status } : task))
    );
  }, []);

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
