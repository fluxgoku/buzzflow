"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@/features/auth/hooks/use-auth";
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
import { customersService } from "@/features/customers/services";
import { invoicesService } from "@/features/invoices/services";
import { meetingsService } from "@/features/meetings/services";
import { paymentsService } from "@/features/payments/services";
import { tasksService } from "@/features/tasks/services";
import {
  getCustomerDependencies,
  getInvoiceDeletionCheck,
  validatePaymentAgainstInvoice,
} from "@/lib/business-rules";
import { appConfig } from "@/lib/config";
import { formatCurrency, getNextSequentialCode, getTodayIsoLocal } from "@/lib/formatters";
import { ApiError } from "@/services/api-error";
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

export type MutationResult<T = void> =
  | ([T] extends [void] ? { ok: true } : { ok: true; data: T })
  | { ok: false; error: string };

interface BuzzFlowDataContextValue {
  dataMode: "mock" | "api";
  isLoading: boolean;
  isMutating: boolean;
  loadError: string | null;
  customers: Customer[];
  invoices: Invoice[];
  payments: Payment[];
  meetings: Meeting[];
  tasks: Task[];
  activityEvents: ActivityEvent[];
  refreshData: () => Promise<void>;
  addCustomer: (input: CustomerInput) => Promise<MutationResult<Customer>>;
  updateCustomer: (id: EntityId, input: CustomerInput) => Promise<MutationResult<Customer>>;
  deleteCustomer: (id: EntityId) => Promise<MutationResult>;
  addInvoice: (input: InvoiceInput) => Promise<MutationResult<Invoice>>;
  updateInvoice: (id: EntityId, input: InvoiceInput) => Promise<MutationResult<Invoice>>;
  deleteInvoice: (id: EntityId) => Promise<MutationResult>;
  addPayment: (input: PaymentInput) => Promise<MutationResult<Payment>>;
  updatePayment: (id: EntityId, input: PaymentInput) => Promise<MutationResult<Payment>>;
  deletePayment: (id: EntityId) => Promise<MutationResult>;
  addMeeting: (input: MeetingInput) => Promise<MutationResult<Meeting>>;
  updateMeeting: (id: EntityId, input: MeetingInput) => Promise<MutationResult<Meeting>>;
  deleteMeeting: (id: EntityId) => Promise<MutationResult>;
  addTask: (input: TaskInput) => Promise<MutationResult<Task>>;
  updateTask: (id: EntityId, input: TaskInput) => Promise<MutationResult<Task>>;
  updateTaskStatus: (id: EntityId, status: TaskStatus) => Promise<MutationResult<Task>>;
  deleteTask: (id: EntityId) => Promise<MutationResult>;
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

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export function BuzzFlowDataProvider({ children }: { children: ReactNode }) {
  const useMock = appConfig.useMockData;
  const { activeWorkspaceId, status: authStatus, refreshSession } = useAuth();

  const [customers, setCustomers] = useState<Customer[]>(() =>
    useMock ? SEED_CUSTOMERS : []
  );
  const [invoices, setInvoices] = useState<Invoice[]>(() =>
    useMock ? SEED_INVOICES : []
  );
  const [payments, setPayments] = useState<Payment[]>(() =>
    useMock ? SEED_PAYMENTS : []
  );
  const [meetings, setMeetings] = useState<Meeting[]>(() =>
    useMock ? SEED_MEETINGS : []
  );
  const [tasks, setTasks] = useState<Task[]>(() => (useMock ? SEED_TASKS : []));
  const [activityEvents, setActivityEvents] = useState<ActivityEvent[]>([]);
  const [isLoading, setIsLoading] = useState(!useMock);
  const [isMutating, setIsMutating] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedWorkspaceId, setLoadedWorkspaceId] = useState<string | null>(null);

  const handleApiError = useCallback(
    (error: unknown, fallback: string): { ok: false; error: string } => {
      if (error instanceof ApiError && error.status === 401) {
        void refreshSession();
        return { ok: false, error: "Your session has expired. Please sign in again." };
      }
      return { ok: false, error: getErrorMessage(error, fallback) };
    },
    [refreshSession]
  );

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

  const refreshData = useCallback(async () => {
    if (useMock || !activeWorkspaceId) return;

    setIsLoading(true);
    setLoadError(null);
    try {
      const [nextCustomers, nextInvoices, nextPayments, nextMeetings, nextTasks] =
        await Promise.all([
          customersService.list(activeWorkspaceId),
          invoicesService.list(activeWorkspaceId),
          paymentsService.list(activeWorkspaceId),
          meetingsService.list(activeWorkspaceId),
          tasksService.list(activeWorkspaceId),
        ]);
      setCustomers(nextCustomers);
      setInvoices(nextInvoices);
      setPayments(nextPayments);
      setMeetings(nextMeetings);
      setTasks(nextTasks);
      setLoadedWorkspaceId(activeWorkspaceId);
    } catch (error) {
      const res = handleApiError(error, "Failed to load workspace business data.");
      setLoadError(res.error);
      setLoadedWorkspaceId(activeWorkspaceId);
    } finally {
      setIsLoading(false);
    }
  }, [useMock, activeWorkspaceId, handleApiError]);

  useEffect(() => {
    if (useMock) return;
    if (authStatus !== "authenticated" || !activeWorkspaceId) return;
    let active = true;
    Promise.all([
      customersService.list(activeWorkspaceId),
      invoicesService.list(activeWorkspaceId),
      paymentsService.list(activeWorkspaceId),
      meetingsService.list(activeWorkspaceId),
      tasksService.list(activeWorkspaceId),
    ])
      .then(([nextCustomers, nextInvoices, nextPayments, nextMeetings, nextTasks]) => {
        if (!active) return;
        setCustomers(nextCustomers);
        setInvoices(nextInvoices);
        setPayments(nextPayments);
        setMeetings(nextMeetings);
        setTasks(nextTasks);
        setLoadedWorkspaceId(activeWorkspaceId);
        setLoadError(null);
        setIsLoading(false);
      })
      .catch((error: unknown) => {
        if (!active) return;
        const res = handleApiError(error, "Failed to load workspace business data.");
        setLoadedWorkspaceId(activeWorkspaceId);
        setLoadError(res.error);
        setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [useMock, authStatus, activeWorkspaceId, handleApiError]);

  const apiReady = useMock || (authStatus === "authenticated" && Boolean(activeWorkspaceId));
  const workspaceMatched = useMock || (apiReady && loadedWorkspaceId === activeWorkspaceId);
  const exposedCustomers = useMemo(() => (workspaceMatched ? customers : []), [workspaceMatched, customers]);
  const exposedInvoices = useMemo(() => (workspaceMatched ? invoices : []), [workspaceMatched, invoices]);
  const exposedPayments = useMemo(() => (workspaceMatched ? payments : []), [workspaceMatched, payments]);
  const exposedMeetings = useMemo(() => (workspaceMatched ? meetings : []), [workspaceMatched, meetings]);
  const exposedTasks = useMemo(() => (workspaceMatched ? tasks : []), [workspaceMatched, tasks]);
  const exposedLoading = useMock
    ? false
    : authStatus === "loading" || (apiReady && (!workspaceMatched || isLoading));

  // ------------------------------------------------------------------
  // Customers
  // ------------------------------------------------------------------

  const addCustomer = useCallback(
    async (input: CustomerInput): Promise<MutationResult<Customer>> => {
      if (useMock) {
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
        return { ok: true, data: created };
      }

      setIsMutating(true);
      try {
        const created = await customersService.create(activeWorkspaceId, input);
        setCustomers((prev) => [created, ...prev]);
        recordActivity({
          type: "customer",
          title: `New customer added: ${created.name}`,
          detail: created.company,
          href: `/customers/${created.id}`,
          entityId: created.id,
        });
        return { ok: true, data: created };
      } catch (error) {
        return handleApiError(error, "Failed to create customer.");
      } finally {
        setIsMutating(false);
      }
    },
    [useMock, activeWorkspaceId, recordActivity, handleApiError]
  );

  const updateCustomer = useCallback(
    async (id: EntityId, input: CustomerInput): Promise<MutationResult<Customer>> => {
      if (useMock) {
        const todayIso = getTodayIsoLocal();
        const updated: Customer = { id, ...input, updatedAt: todayIso };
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
        return { ok: true, data: updated };
      }

      setIsMutating(true);
      try {
        const updated = await customersService.update(activeWorkspaceId, id, input);
        setCustomers((prev) => prev.map((c) => (c.id === id ? updated : c)));
        setInvoices((prev) =>
          prev.map((inv) => (inv.customerId === id ? { ...inv, customer: updated.name } : inv))
        );
        setPayments((prev) =>
          prev.map((pay) => (pay.customerId === id ? { ...pay, customer: updated.name } : pay))
        );
        setMeetings((prev) =>
          prev.map((mtg) => (mtg.customerId === id ? { ...mtg, customer: updated.name } : mtg))
        );
        setTasks((prev) =>
          prev.map((tsk) => (tsk.customerId === id ? { ...tsk, customer: updated.name } : tsk))
        );
        recordActivity({
          type: "customer",
          title: `Customer updated: ${updated.name}`,
          detail: updated.company,
          href: `/customers/${id}`,
          entityId: id,
        });
        return { ok: true, data: updated };
      } catch (error) {
        return handleApiError(error, "Failed to update customer.");
      } finally {
        setIsMutating(false);
      }
    },
    [useMock, activeWorkspaceId, recordActivity, handleApiError]
  );

  const deleteCustomer = useCallback(
    async (id: EntityId): Promise<MutationResult> => {
      if (useMock) {
        const deps = getCustomerDependencies(id, { invoices, payments, meetings, tasks });
        if (!deps.canDelete) {
          return { ok: false, error: deps.reason };
        }
        setCustomers((prev) => prev.filter((customer) => customer.id !== id));
        return { ok: true };
      }

      setIsMutating(true);
      try {
        await customersService.remove(activeWorkspaceId, id);
        setCustomers((prev) => prev.filter((customer) => customer.id !== id));
        return { ok: true };
      } catch (error) {
        return handleApiError(error, "Failed to delete customer.");
      } finally {
        setIsMutating(false);
      }
    },
    [useMock, activeWorkspaceId, invoices, payments, meetings, tasks, handleApiError]
  );

  // ------------------------------------------------------------------
  // Invoices
  // ------------------------------------------------------------------

  const addInvoice = useCallback(
    async (input: InvoiceInput): Promise<MutationResult<Invoice>> => {
      if (useMock) {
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
        return { ok: true, data: created };
      }

      setIsMutating(true);
      try {
        const created = await invoicesService.create(activeWorkspaceId, input);
        setInvoices((prev) => [created, ...prev]);
        recordActivity({
          type: "invoice",
          title: `Invoice created (${created.invoiceNo})`,
          detail: `${created.customer} · ${formatCurrency(created.amount)}`,
          href: `/invoices/${created.id}`,
          entityId: created.id,
        });
        return { ok: true, data: created };
      } catch (error) {
        return handleApiError(error, "Failed to create invoice.");
      } finally {
        setIsMutating(false);
      }
    },
    [useMock, activeWorkspaceId, invoices, recordActivity, handleApiError]
  );

  const updateInvoice = useCallback(
    async (id: EntityId, input: InvoiceInput): Promise<MutationResult<Invoice>> => {
      if (useMock) {
        const todayIso = getTodayIsoLocal();
        const nextInvoices = invoices.map((inv) =>
          inv.id === id ? { ...inv, ...input, updatedAt: todayIso } : inv
        );
        const reconciled =
          input.status === "Draft"
            ? nextInvoices
            : reconcileInvoiceStatus(nextInvoices, payments, id);
        setInvoices(reconciled);
        setPayments((prev) =>
          prev.map((pay) =>
            pay.invoiceId === id
              ? { ...pay, customerId: input.customerId, customer: input.customer }
              : pay
          )
        );
        const updated = reconciled.find((inv) => inv.id === id)!;
        recordActivity({
          type: "invoice",
          title: "Invoice updated",
          detail: `${input.customer} · ${formatCurrency(input.amount)}`,
          href: `/invoices/${id}`,
          entityId: id,
        });
        return { ok: true, data: updated };
      }

      setIsMutating(true);
      try {
        const updated = await invoicesService.update(activeWorkspaceId, id, input);
        setInvoices((prev) => prev.map((inv) => (inv.id === id ? updated : inv)));
        setPayments((prev) =>
          prev.map((pay) =>
            pay.invoiceId === id
              ? { ...pay, customerId: updated.customerId, customer: updated.customer }
              : pay
          )
        );
        recordActivity({
          type: "invoice",
          title: "Invoice updated",
          detail: `${updated.customer} · ${formatCurrency(updated.amount)}`,
          href: `/invoices/${id}`,
          entityId: id,
        });
        return { ok: true, data: updated };
      } catch (error) {
        return handleApiError(error, "Failed to update invoice.");
      } finally {
        setIsMutating(false);
      }
    },
    [useMock, activeWorkspaceId, invoices, payments, recordActivity, handleApiError]
  );

  const deleteInvoice = useCallback(
    async (id: EntityId): Promise<MutationResult> => {
      if (useMock) {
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
      }

      setIsMutating(true);
      try {
        await invoicesService.remove(activeWorkspaceId, id);
        setInvoices((prev) => prev.filter((inv) => inv.id !== id));
        return { ok: true };
      } catch (error) {
        return handleApiError(error, "Failed to delete invoice.");
      } finally {
        setIsMutating(false);
      }
    },
    [useMock, activeWorkspaceId, invoices, payments, handleApiError]
  );

  // ------------------------------------------------------------------
  // Payments (server recalculates linked invoice balances in API mode)
  // ------------------------------------------------------------------

  const addPayment = useCallback(
    async (input: PaymentInput): Promise<MutationResult<Payment>> => {
      if (useMock) {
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
        return { ok: true, data: created };
      }

      setIsMutating(true);
      try {
        const created = await paymentsService.create(activeWorkspaceId, input);
        setPayments((prev) => [created, ...prev]);
        if (created.invoiceId !== undefined) {
          const refreshedInv = await invoicesService.getById(
            activeWorkspaceId,
            created.invoiceId
          );
          setInvoices((prev) =>
            prev.map((inv) => (inv.id === refreshedInv.id ? refreshedInv : inv))
          );
        }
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
        return { ok: true, data: created };
      } catch (error) {
        return handleApiError(error, "Failed to record payment.");
      } finally {
        setIsMutating(false);
      }
    },
    [useMock, activeWorkspaceId, invoices, payments, recordActivity, handleApiError]
  );

  const updatePayment = useCallback(
    async (id: EntityId, input: PaymentInput): Promise<MutationResult<Payment>> => {
      if (useMock) {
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
        const updated = nextPayments.find((pay) => pay.id === id)!;
        recordActivity({
          type: "payment",
          title: "Payment updated",
          detail: `${input.customer} · ${input.status}`,
          href: "/payments",
          entityId: id,
        });
        return { ok: true, data: updated };
      }

      setIsMutating(true);
      try {
        const previous = payments.find((pay) => pay.id === id);
        const updated = await paymentsService.update(activeWorkspaceId, id, input);
        setPayments((prev) => prev.map((pay) => (pay.id === id ? updated : pay)));
        const invoiceIdsToRefresh = new Set<EntityId>();
        if (updated.invoiceId !== undefined) invoiceIdsToRefresh.add(updated.invoiceId);
        if (previous?.invoiceId !== undefined) invoiceIdsToRefresh.add(previous.invoiceId);
        const refreshed = await Promise.all(
          Array.from(invoiceIdsToRefresh).map((invId) =>
            invoicesService.getById(activeWorkspaceId, invId)
          )
        );
        const refreshedMap = new Map(refreshed.map((inv) => [inv.id, inv]));
        setInvoices((prev) => prev.map((inv) => refreshedMap.get(inv.id) ?? inv));
        recordActivity({
          type: "payment",
          title: "Payment updated",
          detail: `${updated.customer} · ${updated.status}`,
          href: "/payments",
          entityId: id,
        });
        return { ok: true, data: updated };
      } catch (error) {
        return handleApiError(error, "Failed to update payment.");
      } finally {
        setIsMutating(false);
      }
    },
    [useMock, activeWorkspaceId, invoices, payments, recordActivity, handleApiError]
  );

  const deletePayment = useCallback(
    async (id: EntityId): Promise<MutationResult> => {
      if (useMock) {
        const target = payments.find((pay) => pay.id === id);
        const remaining = payments.filter((pay) => pay.id !== id);
        setPayments(remaining);
        if (target?.invoiceId !== undefined) {
          setInvoices((prev) =>
            reconcileInvoiceStatus(prev, remaining, target.invoiceId)
          );
        }
        return { ok: true };
      }

      setIsMutating(true);
      try {
        const target = payments.find((pay) => pay.id === id);
        await paymentsService.remove(activeWorkspaceId, id);
        setPayments((prev) => prev.filter((pay) => pay.id !== id));
        if (target?.invoiceId !== undefined) {
          const refreshedInv = await invoicesService.getById(
            activeWorkspaceId,
            target.invoiceId
          );
          setInvoices((prev) =>
            prev.map((inv) => (inv.id === refreshedInv.id ? refreshedInv : inv))
          );
        }
        return { ok: true };
      } catch (error) {
        return handleApiError(error, "Failed to delete payment.");
      } finally {
        setIsMutating(false);
      }
    },
    [useMock, activeWorkspaceId, payments, handleApiError]
  );

  // ------------------------------------------------------------------
  // Meetings
  // ------------------------------------------------------------------

  const addMeeting = useCallback(
    async (input: MeetingInput): Promise<MutationResult<Meeting>> => {
      if (useMock) {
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
        return { ok: true, data: created };
      }

      setIsMutating(true);
      try {
        const created = await meetingsService.create(activeWorkspaceId, input);
        setMeetings((prev) => [created, ...prev]);
        recordActivity({
          type: "meeting",
          title: `Meeting scheduled: ${created.title}`,
          detail: `${created.customer} · ${created.date}`,
          href: "/meetings",
          entityId: created.id,
        });
        return { ok: true, data: created };
      } catch (error) {
        return handleApiError(error, "Failed to schedule meeting.");
      } finally {
        setIsMutating(false);
      }
    },
    [useMock, activeWorkspaceId, recordActivity, handleApiError]
  );

  const updateMeeting = useCallback(
    async (id: EntityId, input: MeetingInput): Promise<MutationResult<Meeting>> => {
      if (useMock) {
        const updated: Meeting = { id, ...input, updatedAt: getTodayIsoLocal() };
        setMeetings((prev) =>
          prev.map((meeting) =>
            meeting.id === id ? { ...meeting, ...input, updatedAt: getTodayIsoLocal() } : meeting
          )
        );
        return { ok: true, data: updated };
      }

      setIsMutating(true);
      try {
        const updated = await meetingsService.update(activeWorkspaceId, id, input);
        setMeetings((prev) => prev.map((m) => (m.id === id ? updated : m)));
        return { ok: true, data: updated };
      } catch (error) {
        return handleApiError(error, "Failed to update meeting.");
      } finally {
        setIsMutating(false);
      }
    },
    [useMock, activeWorkspaceId, handleApiError]
  );

  const deleteMeeting = useCallback(
    async (id: EntityId): Promise<MutationResult> => {
      if (useMock) {
        setMeetings((prev) => prev.filter((meeting) => meeting.id !== id));
        return { ok: true };
      }

      setIsMutating(true);
      try {
        await meetingsService.remove(activeWorkspaceId, id);
        setMeetings((prev) => prev.filter((meeting) => meeting.id !== id));
        return { ok: true };
      } catch (error) {
        return handleApiError(error, "Failed to delete meeting.");
      } finally {
        setIsMutating(false);
      }
    },
    [useMock, activeWorkspaceId, handleApiError]
  );

  // ------------------------------------------------------------------
  // Tasks
  // ------------------------------------------------------------------

  const addTask = useCallback(
    async (input: TaskInput): Promise<MutationResult<Task>> => {
      if (useMock) {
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
        return { ok: true, data: created };
      }

      setIsMutating(true);
      try {
        const created = await tasksService.create(activeWorkspaceId, input);
        setTasks((prev) => [created, ...prev]);
        recordActivity({
          type: "task",
          title: `Task created: ${created.title}`,
          detail: created.customer || created.assignee,
          href: "/tasks",
          entityId: created.id,
        });
        return { ok: true, data: created };
      } catch (error) {
        return handleApiError(error, "Failed to create task.");
      } finally {
        setIsMutating(false);
      }
    },
    [useMock, activeWorkspaceId, recordActivity, handleApiError]
  );

  const updateTask = useCallback(
    async (id: EntityId, input: TaskInput): Promise<MutationResult<Task>> => {
      if (useMock) {
        const updated: Task = { id, ...input, updatedAt: getTodayIsoLocal() };
        setTasks((prev) =>
          prev.map((task) =>
            task.id === id ? { ...task, ...input, updatedAt: getTodayIsoLocal() } : task
          )
        );
        return { ok: true, data: updated };
      }

      setIsMutating(true);
      try {
        const updated = await tasksService.update(activeWorkspaceId, id, input);
        setTasks((prev) => prev.map((t) => (t.id === id ? updated : t)));
        return { ok: true, data: updated };
      } catch (error) {
        return handleApiError(error, "Failed to update task.");
      } finally {
        setIsMutating(false);
      }
    },
    [useMock, activeWorkspaceId, handleApiError]
  );

  const updateTaskStatus = useCallback(
    async (id: EntityId, status: TaskStatus): Promise<MutationResult<Task>> => {
      if (useMock) {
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
        return {
          ok: true,
          data: { ...(target as Task), status, updatedAt: getTodayIsoLocal() },
        };
      }

      setIsMutating(true);
      try {
        const updated = await tasksService.updateStatus(activeWorkspaceId, id, status);
        setTasks((prev) => prev.map((t) => (t.id === id ? updated : t)));
        if (status === "Completed") {
          recordActivity({
            type: "task",
            title: `Task completed: ${updated.title}`,
            detail: updated.customer || updated.assignee,
            href: "/tasks",
            entityId: id,
          });
        }
        return { ok: true, data: updated };
      } catch (error) {
        return handleApiError(error, "Failed to update task status.");
      } finally {
        setIsMutating(false);
      }
    },
    [useMock, activeWorkspaceId, tasks, recordActivity, handleApiError]
  );

  const deleteTask = useCallback(
    async (id: EntityId): Promise<MutationResult> => {
      if (useMock) {
        setTasks((prev) => prev.filter((task) => task.id !== id));
        return { ok: true };
      }

      setIsMutating(true);
      try {
        await tasksService.remove(activeWorkspaceId, id);
        setTasks((prev) => prev.filter((task) => task.id !== id));
        return { ok: true };
      } catch (error) {
        return handleApiError(error, "Failed to delete task.");
      } finally {
        setIsMutating(false);
      }
    },
    [useMock, activeWorkspaceId, handleApiError]
  );

  const value = useMemo<BuzzFlowDataContextValue>(
    () => ({
      dataMode: useMock ? "mock" : "api",
      isLoading: exposedLoading,
      isMutating,
      loadError: workspaceMatched ? loadError : null,
      customers: exposedCustomers,
      invoices: exposedInvoices,
      payments: exposedPayments,
      meetings: exposedMeetings,
      tasks: exposedTasks,
      activityEvents,
      refreshData,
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
      useMock,
      exposedLoading,
      isMutating,
      workspaceMatched,
      loadError,
      exposedCustomers,
      exposedInvoices,
      exposedPayments,
      exposedMeetings,
      exposedTasks,
      activityEvents,
      refreshData,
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
