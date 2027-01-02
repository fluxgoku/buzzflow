import type {
  ActivityEvent,
  Customer,
  EntityId,
  Invoice,
  InvoiceStatus,
  Meeting,
  Payment,
  Task,
} from "@/types";
import type {
  AnalyticsSnapshot,
  CustomerAnalytics,
  DateRangeBounds,
  DateRangeKey,
  InvoiceAnalytics,
  InvoiceFinancialSummary,
  InvoiceStatusBreakdown,
  SeriesPoint,
  TaskMeetingAnalytics,
  TimeSeriesSummary,
  TopCustomerMetric,
} from "../types";

// ---------------------------------------------------------------------------
// Currency helpers (integer minor units / paise to avoid floating-point drift)
// ---------------------------------------------------------------------------

export function toPaise(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.round(amount * 100);
}

export function fromPaise(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return paise / 100;
}

// ---------------------------------------------------------------------------
// Timezone-safe calendar date helpers (strictly local YYYY-MM-DD)
// ---------------------------------------------------------------------------

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})/;

export function extractIsoDate(value: string | undefined): string | null {
  if (!value) return null;
  const match = value.match(ISO_DATE_RE);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const probe = new Date(year, month - 1, day);
  if (
    probe.getFullYear() !== year ||
    probe.getMonth() !== month - 1 ||
    probe.getDate() !== day
  ) {
    return null;
  }
  return `${match[1]}-${match[2]}-${match[3]}`;
}

export function parseIsoDateLocal(isoDate: string): Date | null {
  const clean = extractIsoDate(isoDate);
  if (!clean) return null;
  const [y, m, d] = clean.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function formatIsoDateLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatYearMonthLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function buildDateRange(
  key: DateRangeKey,
  referenceDateIso: string
): DateRangeBounds {
  const end = parseIsoDateLocal(referenceDateIso) ?? new Date();
  const safeEnd = new Date(end.getFullYear(), end.getMonth(), end.getDate());

  if (key === "7d") {
    const start = new Date(safeEnd);
    start.setDate(safeEnd.getDate() - 6);
    return {
      key,
      label: "Last 7 days",
      startIso: formatIsoDateLocal(start),
      endIso: formatIsoDateLocal(safeEnd),
    };
  }

  if (key === "30d") {
    const start = new Date(safeEnd);
    start.setDate(safeEnd.getDate() - 29);
    return {
      key,
      label: "Last 30 days",
      startIso: formatIsoDateLocal(start),
      endIso: formatIsoDateLocal(safeEnd),
    };
  }

  if (key === "90d") {
    const start = new Date(safeEnd);
    start.setDate(safeEnd.getDate() - 89);
    return {
      key,
      label: "Last 90 days",
      startIso: formatIsoDateLocal(start),
      endIso: formatIsoDateLocal(safeEnd),
    };
  }

  if (key === "6m") {
    const start = new Date(safeEnd.getFullYear(), safeEnd.getMonth() - 5, 1);
    return {
      key,
      label: "Last 6 months",
      startIso: formatIsoDateLocal(start),
      endIso: formatIsoDateLocal(safeEnd),
    };
  }

  const start = new Date(safeEnd.getFullYear(), safeEnd.getMonth() - 11, 1);
  return {
    key: "12m",
    label: "Last 12 months",
    startIso: formatIsoDateLocal(start),
    endIso: formatIsoDateLocal(safeEnd),
  };
}

export function isIsoDateInRange(
  isoValue: string | undefined,
  bounds: DateRangeBounds
): boolean {
  const date = extractIsoDate(isoValue);
  if (!date) return false;
  return date >= bounds.startIso && date <= bounds.endIso;
}

// ---------------------------------------------------------------------------
// Invoice + Payment reconciliation (supports Paid, Partially Paid, Pending, Overdue, Draft)
// ---------------------------------------------------------------------------

export function getPaidPaiseByInvoice(
  invoices: Invoice[],
  payments: Payment[]
): Map<EntityId, number> {
  const validInvoiceIds = new Set(invoices.map((inv) => inv.id));
  const byInvoiceNo = new Map(invoices.map((inv) => [inv.invoiceNo, inv.id]));
  const paidByInvoice = new Map<EntityId, number>();

  for (const payment of payments) {
    if (payment.status !== "Paid") continue;
    const amountPaise = toPaise(payment.amount);
    if (amountPaise <= 0) continue;

    let invoiceId: EntityId | undefined;
    if (payment.invoiceId !== undefined && validInvoiceIds.has(payment.invoiceId)) {
      invoiceId = payment.invoiceId;
    } else if (payment.invoice && byInvoiceNo.has(payment.invoice)) {
      invoiceId = byInvoiceNo.get(payment.invoice);
    }

    if (invoiceId === undefined) continue;
    paidByInvoice.set(invoiceId, (paidByInvoice.get(invoiceId) ?? 0) + amountPaise);
  }

  return paidByInvoice;
}

export function deriveInvoiceStatus(
  invoice: Invoice,
  paidPaise: number,
  referenceDateIso: string
): InvoiceStatus {
  if (invoice.status === "Draft") return "Draft";

  const totalPaise = toPaise(invoice.amount);
  const dueIso = extractIsoDate(invoice.dueDate);
  const isPastDue = Boolean(dueIso && referenceDateIso && dueIso < referenceDateIso);

  if (paidPaise > 0) {
    if (paidPaise >= totalPaise && totalPaise > 0) return "Paid";
    return isPastDue ? "Overdue" : "Partially Paid";
  }

  // Respect an invoice explicitly marked Paid even if no payment row exists yet.
  if (invoice.status === "Paid") return "Paid";
  if (isPastDue || invoice.status === "Overdue") return "Overdue";
  return "Pending";
}

export function getInvoiceRemainingAmount(
  invoice: Invoice,
  payments: Payment[]
): number {
  const paidMap = getPaidPaiseByInvoice([invoice], payments);
  const paidPaise = paidMap.get(invoice.id) ?? 0;
  return fromPaise(Math.max(0, toPaise(invoice.amount) - paidPaise));
}

export function computeInvoiceAnalytics(
  invoices: Invoice[],
  payments: Payment[],
  referenceDateIso: string
): InvoiceAnalytics {
  const paidMap = getPaidPaiseByInvoice(invoices, payments);
  const statusCounts: InvoiceStatusBreakdown = {
    Paid: 0,
    "Partially Paid": 0,
    Pending: 0,
    Overdue: 0,
    Draft: 0,
  };

  let totalInvoicedPaise = 0;
  let draftAmountPaise = 0;
  let paidAmountAppliedPaise = 0;
  let outstandingBalancePaise = 0;
  let overdueBalancePaise = 0;
  let activeInvoicesCount = 0;

  const perInvoice: InvoiceFinancialSummary[] = invoices.map((invoice) => {
    const totalPaise = toPaise(invoice.amount);
    const linkedPaidPaise = paidMap.get(invoice.id) ?? 0;
    const effectiveStatus = deriveInvoiceStatus(
      invoice,
      linkedPaidPaise,
      referenceDateIso
    );
    statusCounts[effectiveStatus] += 1;

    // Count applied paid strictly capped at invoice total so overpayments don't create negative balances.
    const appliedPaidPaise =
      effectiveStatus === "Paid" && linkedPaidPaise === 0
        ? totalPaise
        : Math.min(totalPaise, linkedPaidPaise);
    const outstandingPaise =
      effectiveStatus === "Draft" ? 0 : Math.max(0, totalPaise - appliedPaidPaise);

    if (effectiveStatus === "Draft") {
      draftAmountPaise += totalPaise;
    } else {
      activeInvoicesCount += 1;
      totalInvoicedPaise += totalPaise;
      paidAmountAppliedPaise += appliedPaidPaise;
      outstandingBalancePaise += outstandingPaise;
      if (effectiveStatus === "Overdue") {
        overdueBalancePaise += outstandingPaise;
      }
    }

    return {
      id: invoice.id,
      invoiceNo: invoice.invoiceNo,
      customer: invoice.customer,
      issueDate: invoice.issueDate,
      dueDate: invoice.dueDate,
      totalAmount: fromPaise(totalPaise),
      paidAmount: fromPaise(appliedPaidPaise),
      outstandingAmount: fromPaise(outstandingPaise),
      effectiveStatus,
    };
  });

  const averageInvoiceValue =
    activeInvoicesCount > 0
      ? fromPaise(Math.round(totalInvoicedPaise / activeInvoicesCount))
      : 0;

  return {
    totalInvoices: invoices.length,
    totalInvoiced: fromPaise(totalInvoicedPaise),
    draftCount: statusCounts.Draft,
    draftAmount: fromPaise(draftAmountPaise),
    activeInvoicesCount,
    paidAmountApplied: fromPaise(paidAmountAppliedPaise),
    outstandingBalance: fromPaise(outstandingBalancePaise),
    overdueBalance: fromPaise(overdueBalancePaise),
    overdueCount: statusCounts.Overdue,
    partiallyPaidCount: perInvoice.filter(
      (inv) => inv.paidAmount > 0 && inv.outstandingAmount > 0
    ).length,
    averageInvoiceValue,
    statusCounts,
    perInvoice,
  };
}

// ---------------------------------------------------------------------------
// Time-series aggregations (strict date semantics: payment.date vs invoice.issueDate)
// ---------------------------------------------------------------------------

function createEmptyBuckets(bounds: DateRangeBounds): Map<string, {
  label: string;
  fullLabel: string;
  amountPaise: number;
  count: number;
}> {
  const buckets = new Map<
    string,
    { label: string; fullLabel: string; amountPaise: number; count: number }
  >();
  const start = parseIsoDateLocal(bounds.startIso);
  const end = parseIsoDateLocal(bounds.endIso);
  if (!start || !end) return buckets;

  if (bounds.key === "12m" || bounds.key === "6m") {
    const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
    while (cursor <= end) {
      const isoKey = formatYearMonthLocal(cursor);
      const label = cursor.toLocaleDateString("en-IN", { month: "short" });
      const fullLabel = cursor.toLocaleDateString("en-IN", {
        month: "short",
        year: "numeric",
      });
      buckets.set(isoKey, { label, fullLabel, amountPaise: 0, count: 0 });
      cursor.setMonth(cursor.getMonth() + 1);
    }
    return buckets;
  }

  const cursor = new Date(start);
  while (cursor <= end) {
    const isoKey = formatIsoDateLocal(cursor);
    const label =
      bounds.key === "7d"
        ? cursor.toLocaleDateString("en-IN", { weekday: "short" })
        : cursor.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
    const fullLabel = cursor.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
    buckets.set(isoKey, { label, fullLabel, amountPaise: 0, count: 0 });
    cursor.setDate(cursor.getDate() + 1);
  }
  return buckets;
}

function aggregateByBuckets(
  items: Array<{ date: string; amount: number }>,
  bounds: DateRangeBounds
): TimeSeriesSummary {
  const buckets = createEmptyBuckets(bounds);
  let totalPaise = 0;
  let totalCount = 0;

  for (const item of items) {
    const isoDate = extractIsoDate(item.date);
    if (!isoDate || isoDate < bounds.startIso || isoDate > bounds.endIso) continue;
    const key =
      bounds.key === "12m" || bounds.key === "6m" ? isoDate.slice(0, 7) : isoDate;
    const bucket = buckets.get(key);
    if (!bucket) continue;

    const amountPaise = toPaise(item.amount);
    bucket.amountPaise += amountPaise;
    bucket.count += 1;
    totalPaise += amountPaise;
    totalCount += 1;
  }

  const points: SeriesPoint[] = Array.from(buckets.entries()).map(([isoKey, data]) => ({
    isoKey,
    label: data.label,
    fullLabel: data.fullLabel,
    amount: fromPaise(data.amountPaise),
    count: data.count,
  }));

  const peakAmount = points.reduce((max, p) => (p.amount > max ? p.amount : max), 0);

  return {
    range: bounds,
    points,
    totalAmount: fromPaise(totalPaise),
    totalCount,
    peakAmount,
    hasData: totalCount > 0 && totalPaise > 0,
  };
}

/** Collected revenue strictly uses Paid payments grouped by payment.date. */
export function computeRevenueSeries(
  payments: Payment[],
  bounds: DateRangeBounds
): TimeSeriesSummary {
  const paidItems = payments
    .filter((payment) => payment.status === "Paid")
    .map((payment) => ({ date: payment.date, amount: payment.amount }));
  return aggregateByBuckets(paidItems, bounds);
}

/** Invoice creation trends strictly use non-Draft invoices grouped by issueDate. */
export function computeInvoiceCreationSeries(
  invoices: Invoice[],
  bounds: DateRangeBounds
): TimeSeriesSummary {
  const issuedItems = invoices
    .filter((invoice) => invoice.status !== "Draft")
    .map((invoice) => ({ date: invoice.issueDate, amount: invoice.amount }));
  return aggregateByBuckets(issuedItems, bounds);
}

// ---------------------------------------------------------------------------
// Customer analytics
// ---------------------------------------------------------------------------

export function computeCustomerAnalytics(
  customers: Customer[],
  invoices: Invoice[],
  payments: Payment[],
  bounds: DateRangeBounds
): CustomerAnalytics {
  const activeCustomers = customers.filter((c) => c.status === "Active").length;
  const customersWithCreatedAt = customers.filter((c) =>
    Boolean(extractIsoDate(c.createdAt))
  ).length;
  const newCustomersInRange = customers.filter((c) =>
    isIsoDateInRange(c.createdAt, bounds)
  ).length;

  const customerMap = new Map<
    string,
    {
      customerId: EntityId | string;
      name: string;
      company: string;
      status: string;
      invoicedPaise: number;
      collectedPaise: number;
      invoiceCount: number;
    }
  >();

  for (const customer of customers) {
    customerMap.set(`id:${customer.id}`, {
      customerId: customer.id,
      name: customer.name,
      company: customer.company,
      status: customer.status,
      invoicedPaise: 0,
      collectedPaise: 0,
      invoiceCount: 0,
    });
  }

  const getKey = (customerId: EntityId | undefined, fallbackName: string) => {
    if (customerId !== undefined && customerMap.has(`id:${customerId}`)) {
      return `id:${customerId}`;
    }
    const nameKey = `name:${fallbackName.toLowerCase()}`;
    if (!customerMap.has(nameKey)) {
      customerMap.set(nameKey, {
        customerId: nameKey,
        name: fallbackName || "Unknown",
        company: "Archived / external",
        status: "Archived",
        invoicedPaise: 0,
        collectedPaise: 0,
        invoiceCount: 0,
      });
    }
    return nameKey;
  };

  for (const invoice of invoices) {
    if (invoice.status === "Draft") continue;
    const entry = customerMap.get(getKey(invoice.customerId, invoice.customer));
    if (!entry) continue;
    entry.invoicedPaise += toPaise(invoice.amount);
    entry.invoiceCount += 1;
  }

  for (const payment of payments) {
    if (payment.status !== "Paid") continue;
    const entry = customerMap.get(getKey(payment.customerId, payment.customer));
    if (!entry) continue;
    entry.collectedPaise += toPaise(payment.amount);
  }

  const topCustomers: TopCustomerMetric[] = Array.from(customerMap.values())
    .map((entry) => ({
      customerId: entry.customerId,
      name: entry.name,
      company: entry.company,
      status: entry.status,
      invoicedAmount: fromPaise(entry.invoicedPaise),
      collectedAmount: fromPaise(entry.collectedPaise),
      outstandingAmount: fromPaise(
        Math.max(0, entry.invoicedPaise - entry.collectedPaise)
      ),
      invoiceCount: entry.invoiceCount,
    }))
    .filter((c) => c.invoicedAmount > 0 || c.collectedAmount > 0)
    .sort((a, b) => b.collectedAmount - a.collectedAmount || b.invoicedAmount - a.invoicedAmount)
    .slice(0, 5);

  return {
    totalCustomers: customers.length,
    activeCustomers,
    inactiveCustomers: customers.length - activeCustomers,
    newCustomersInRange,
    customersWithCreatedAt,
    topCustomers,
  };
}

// ---------------------------------------------------------------------------
// Task & meeting analytics
// ---------------------------------------------------------------------------

export function computeTaskAndMeetingAnalytics(
  tasks: Task[],
  meetings: Meeting[],
  referenceDateIso: string
): TaskMeetingAnalytics {
  const completedTasks = tasks.filter((t) => t.status === "Completed").length;
  const pendingTasks = tasks.length - completedTasks;
  const overdueTasks = tasks.filter((t) => {
    if (t.status === "Completed") return false;
    const due = extractIsoDate(t.dueDate);
    return Boolean(due && referenceDateIso && due < referenceDateIso);
  }).length;

  const priorityCounts = {
    Urgent: 0,
    High: 0,
    Medium: 0,
    Low: 0,
  };
  for (const task of tasks) {
    if (task.status !== "Completed") {
      priorityCounts[task.priority] += 1;
    }
  }

  const upcomingMeetings = meetings.filter((m) => m.status === "Upcoming").length;
  const completedMeetings = meetings.filter((m) => m.status === "Completed").length;
  const cancelledMeetings = meetings.filter((m) => m.status === "Cancelled").length;

  return {
    totalTasks: tasks.length,
    completedTasks,
    pendingTasks,
    overdueTasks,
    completionRate:
      tasks.length === 0 ? 0 : Math.round((completedTasks / tasks.length) * 100),
    priorityCounts,
    totalMeetings: meetings.length,
    upcomingMeetings,
    completedMeetings,
    cancelledMeetings,
  };
}

// ---------------------------------------------------------------------------
// Recent activity (derived strictly from live session events + real record dates)
// ---------------------------------------------------------------------------

export function computeRecentActivity(
  invoices: Invoice[],
  payments: Payment[],
  meetings: Meeting[],
  tasks: Task[],
  liveEvents: ActivityEvent[],
  limit = 6
): ActivityEvent[] {
  const derived: ActivityEvent[] = [];

  for (const payment of payments) {
    const date = extractIsoDate(payment.date);
    if (!date) continue;
    derived.push({
      id: `seed-pay-${payment.id}`,
      type: "payment",
      title:
        payment.status === "Paid"
          ? `Payment recorded (${payment.paymentId})`
          : `Pending payment logged (${payment.paymentId})`,
      detail: `${payment.customer} · ${payment.invoice}`,
      date,
      href: "/payments",
      entityId: payment.id,
    });
  }

  for (const invoice of invoices) {
    const date = extractIsoDate(invoice.issueDate);
    if (!date) continue;
    derived.push({
      id: `seed-inv-${invoice.id}`,
      type: "invoice",
      title: `Invoice issued (${invoice.invoiceNo})`,
      detail: `${invoice.customer} · ${invoice.status}`,
      date,
      href: "/invoices",
      entityId: invoice.id,
    });
  }

  for (const meeting of meetings) {
    const date = extractIsoDate(meeting.date);
    if (!date) continue;
    derived.push({
      id: `seed-mtg-${meeting.id}`,
      type: "meeting",
      title:
        meeting.status === "Completed"
          ? `Meeting completed: ${meeting.title}`
          : `Meeting scheduled: ${meeting.title}`,
      detail: `${meeting.customer} · ${meeting.platform}`,
      date,
      href: "/meetings",
      entityId: meeting.id,
    });
  }

  for (const task of tasks) {
    if (task.status !== "Completed") continue;
    const date = extractIsoDate(task.updatedAt ?? task.dueDate);
    if (!date) continue;
    derived.push({
      id: `seed-tsk-${task.id}`,
      type: "task",
      title: `Task completed: ${task.title}`,
      detail: task.customer || task.assignee,
      date,
      href: "/tasks",
      entityId: task.id,
    });
  }

  const combined = [...liveEvents, ...derived];
  return combined
    .sort((a, b) => {
      if (a.isLive && !b.isLive) return -1;
      if (!a.isLive && b.isLive) return 1;
      return b.date.localeCompare(a.date);
    })
    .slice(0, limit);
}

// ---------------------------------------------------------------------------
// Complete analytics snapshot
// ---------------------------------------------------------------------------

export function computeAnalyticsSnapshot(input: {
  customers: Customer[];
  invoices: Invoice[];
  payments: Payment[];
  meetings: Meeting[];
  tasks: Task[];
  rangeKey: DateRangeKey;
  referenceDateIso: string;
}): AnalyticsSnapshot {
  const { customers, invoices, payments, meetings, tasks, rangeKey, referenceDateIso } =
    input;
  const range = buildDateRange(rangeKey, referenceDateIso);
  const revenueSeries = computeRevenueSeries(payments, range);
  const invoiceCreationSeries = computeInvoiceCreationSeries(invoices, range);

  const allPaidPayments = payments.filter((p) => p.status === "Paid");
  const allTimeCollectedPaise = allPaidPayments.reduce(
    (sum, p) => sum + toPaise(p.amount),
    0
  );

  const averageCollectedPayment =
    allPaidPayments.length > 0
      ? fromPaise(Math.round(allTimeCollectedPaise / allPaidPayments.length))
      : 0;

  return {
    range,
    collectedInRange: revenueSeries.totalAmount,
    collectedCountInRange: revenueSeries.totalCount,
    averageCollectedPayment,
    allTimeCollected: fromPaise(allTimeCollectedPaise),
    allTimePaidPaymentsCount: allPaidPayments.length,
    revenueSeries,
    invoiceCreationSeries,
    invoicesInRangeCount: invoiceCreationSeries.totalCount,
    invoices: computeInvoiceAnalytics(invoices, payments, referenceDateIso),
    customers: computeCustomerAnalytics(customers, invoices, payments, range),
    operations: computeTaskAndMeetingAnalytics(tasks, meetings, referenceDateIso),
  };
}
