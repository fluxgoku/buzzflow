import {
  buildWorkspaceHeaders,
  businessApiClient,
} from "@/services/business-api";
import type { ActivityEvent, InvoiceStatus, TaskPriority, TaskStatus } from "@/types";
import type {
  AnalyticsSnapshot,
  DateRangeKey,
  InvoiceFinancialSummary,
  SeriesPoint,
} from "../types";

export interface ApiAnalyticsSeriesPoint {
  iso_key: string;
  label: string;
  full_label: string;
  amount: number;
  count: number;
}

export interface ApiAnalyticsInvoiceRow {
  id: string;
  invoice_number: string;
  customer_name: string;
  issue_date: string;
  due_date: string;
  total_amount: number;
  paid_amount: number;
  outstanding_amount: number;
  effective_status: InvoiceStatus;
}

export interface ApiAnalyticsSummaryDto {
  as_of_date: string;
  range: {
    key: DateRangeKey | "custom";
    label: string;
    start_date: string;
    end_date: string;
    previous_start_date: string | null;
    previous_end_date: string | null;
    granularity: "day" | "month";
  };
  overview: {
    total_customers: number;
    total_invoices: number;
    total_revenue: number;
    total_paid: number;
    total_outstanding: number;
    overdue_amount: number;
    overdue_count: number;
    pending_tasks: number;
    upcoming_meetings: number;
  };
  revenue: {
    current_period: number;
    previous_period: number | null;
    growth_percentage: number | null;
    collected_count_in_range: number;
    average_payment: number;
    monthly: ApiAnalyticsSeriesPoint[];
    invoice_series: ApiAnalyticsSeriesPoint[];
  };
  invoices: {
    total: number;
    active_count: number;
    draft_count: number;
    draft_amount: number;
    paid: number;
    partially_paid: number;
    pending: number;
    unpaid: number;
    overdue: number;
    paid_amount_applied: number;
    outstanding_balance: number;
    overdue_balance: number;
    average_invoice_value: number;
    in_range_count: number;
    overdue_invoices: ApiAnalyticsInvoiceRow[];
    recent_invoices: ApiAnalyticsInvoiceRow[];
  };
  payments: {
    total_received: number;
    paid_count: number;
    current_period_received: number;
    monthly: ApiAnalyticsSeriesPoint[];
  };
  customers: {
    total: number;
    active: number;
    inactive: number;
    new_this_month: number;
    new_in_range: number;
    with_created_at: number;
    top_customers: Array<{
      customer_id: string;
      name: string;
      company: string;
      status: string;
      invoiced_amount: number;
      collected_amount: number;
      outstanding_amount: number;
      invoice_count: number;
    }>;
  };
  tasks: {
    total: number;
    completed: number;
    pending: number;
    overdue: number;
    completion_rate: number;
    priority_counts: {
      Urgent: number;
      High: number;
      Medium: number;
      Low: number;
    };
    pending_items: Array<{
      id: string;
      title: string;
      priority: TaskPriority;
      status: TaskStatus;
      due_date: string;
      customer_name: string;
    }>;
  };
  meetings: {
    total: number;
    upcoming: number;
    completed: number;
    cancelled: number;
    next_upcoming: Array<{
      id: string;
      title: string;
      customer_name: string;
      meeting_date: string;
      start_time: string;
      platform: string;
    }>;
  };
  recent_activity: Array<{
    id: string;
    type: ActivityEvent["type"];
    title: string;
    detail: string;
    date: string;
    href: string;
    entity_id: string;
  }>;
}

export interface DashboardSummaryData {
  asOfDate: string;
  snapshot: AnalyticsSnapshot;
  overdueInvoices: InvoiceFinancialSummary[];
  recentInvoices: InvoiceFinancialSummary[];
  upcomingMeetings: Array<{
    id: string;
    title: string;
    customer: string;
    date: string;
    time: string;
    platform: string;
  }>;
  pendingTasks: Array<{
    id: string;
    title: string;
    priority: TaskPriority;
    status: TaskStatus;
    dueDate: string;
    customer: string;
  }>;
  recentActivity: ActivityEvent[];
}

function mapSeriesPoint(point: ApiAnalyticsSeriesPoint): SeriesPoint {
  return {
    isoKey: point.iso_key,
    label: point.label,
    fullLabel: point.full_label,
    amount: point.amount,
    count: point.count,
  };
}

function mapInvoiceRow(row: ApiAnalyticsInvoiceRow): InvoiceFinancialSummary {
  return {
    id: row.id,
    invoiceNo: row.invoice_number,
    customer: row.customer_name,
    issueDate: row.issue_date,
    dueDate: row.due_date,
    totalAmount: row.total_amount,
    paidAmount: row.paid_amount,
    outstandingAmount: row.outstanding_amount,
    effectiveStatus: row.effective_status,
  };
}

export function mapAnalyticsSummaryFromApi(
  dto: ApiAnalyticsSummaryDto,
  fallbackRangeKey: DateRangeKey
): DashboardSummaryData {
  const rangeKey: DateRangeKey =
    dto.range.key === "custom" ? fallbackRangeKey : dto.range.key;
  const rangeBounds = {
    key: rangeKey,
    label: dto.range.label,
    startIso: dto.range.start_date,
    endIso: dto.range.end_date,
  };

  const revenuePoints = dto.revenue.monthly.map(mapSeriesPoint);
  const invoicePoints = dto.revenue.invoice_series.map(mapSeriesPoint);

  const revenuePeak = revenuePoints.reduce((m, p) => (p.amount > m ? p.amount : m), 0);
  const invoicePeak = invoicePoints.reduce((m, p) => (p.count > m ? p.count : m), 0);
  const invoiceTotalAmount = invoicePoints.reduce((s, p) => s + p.amount, 0);

  const overdueInvoices = dto.invoices.overdue_invoices.map(mapInvoiceRow);
  const recentInvoices = dto.invoices.recent_invoices.map(mapInvoiceRow);

  const snapshot: AnalyticsSnapshot = {
    range: rangeBounds,
    collectedInRange: dto.revenue.current_period,
    collectedCountInRange: dto.revenue.collected_count_in_range,
    previousPeriodCollected: dto.revenue.previous_period,
    growthPercentage: dto.revenue.growth_percentage,
    averageCollectedPayment: dto.revenue.average_payment,
    allTimeCollected: dto.payments.total_received,
    allTimePaidPaymentsCount: dto.payments.paid_count,
    revenueSeries: {
      range: rangeBounds,
      points: revenuePoints,
      totalAmount: dto.revenue.current_period,
      totalCount: dto.revenue.collected_count_in_range,
      peakAmount: revenuePeak,
      hasData: dto.revenue.collected_count_in_range > 0 && dto.revenue.current_period > 0,
    },
    invoiceCreationSeries: {
      range: rangeBounds,
      points: invoicePoints,
      totalAmount: invoiceTotalAmount,
      totalCount: dto.invoices.in_range_count,
      peakAmount: invoicePeak,
      hasData: dto.invoices.in_range_count > 0,
    },
    invoicesInRangeCount: dto.invoices.in_range_count,
    invoices: {
      totalInvoices: dto.invoices.total,
      totalInvoiced: dto.overview.total_revenue,
      draftCount: dto.invoices.draft_count,
      draftAmount: dto.invoices.draft_amount,
      activeInvoicesCount: dto.invoices.active_count,
      paidAmountApplied: dto.invoices.paid_amount_applied,
      outstandingBalance: dto.invoices.outstanding_balance,
      overdueBalance: dto.invoices.overdue_balance,
      overdueCount: dto.invoices.overdue,
      partiallyPaidCount: dto.invoices.partially_paid,
      averageInvoiceValue: dto.invoices.average_invoice_value,
      statusCounts: {
        Paid: dto.invoices.paid,
        "Partially Paid": dto.invoices.partially_paid,
        Pending: dto.invoices.pending,
        Overdue: dto.invoices.overdue,
        Draft: dto.invoices.draft_count,
      },
      perInvoice: recentInvoices,
    },
    customers: {
      totalCustomers: dto.customers.total,
      activeCustomers: dto.customers.active,
      inactiveCustomers: dto.customers.inactive,
      newCustomersInRange: dto.customers.new_in_range,
      customersWithCreatedAt: dto.customers.with_created_at,
      topCustomers: dto.customers.top_customers.map((c) => ({
        customerId: c.customer_id,
        name: c.name,
        company: c.company,
        status: c.status,
        invoicedAmount: c.invoiced_amount,
        collectedAmount: c.collected_amount,
        outstandingAmount: c.outstanding_amount,
        invoiceCount: c.invoice_count,
      })),
    },
    operations: {
      totalTasks: dto.tasks.total,
      completedTasks: dto.tasks.completed,
      pendingTasks: dto.tasks.pending,
      overdueTasks: dto.tasks.overdue,
      completionRate: dto.tasks.completion_rate,
      priorityCounts: dto.tasks.priority_counts,
      totalMeetings: dto.meetings.total,
      upcomingMeetings: dto.meetings.upcoming,
      completedMeetings: dto.meetings.completed,
      cancelledMeetings: dto.meetings.cancelled,
    },
  };

  return {
    asOfDate: dto.as_of_date,
    snapshot,
    overdueInvoices,
    recentInvoices,
    upcomingMeetings: dto.meetings.next_upcoming.map((m) => ({
      id: m.id,
      title: m.title,
      customer: m.customer_name || "Client",
      date: m.meeting_date,
      time: m.start_time,
      platform: m.platform,
    })),
    pendingTasks: dto.tasks.pending_items.map((t) => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      status: t.status,
      dueDate: t.due_date,
      customer: t.customer_name,
    })),
    recentActivity: dto.recent_activity.map((a) => ({
      id: a.id,
      type: a.type,
      title: a.title,
      detail: a.detail,
      date: a.date,
      href: a.href,
      entityId: a.entity_id,
    })),
  };
}

export const analyticsApiService = {
  async getSummary(
    workspaceId: string | null | undefined,
    params: {
      period: DateRangeKey | "custom";
      startDate?: string;
      endDate?: string;
      comparePrevious?: boolean;
    }
  ): Promise<DashboardSummaryData> {
    const dto = await businessApiClient.get<ApiAnalyticsSummaryDto>(
      "/analytics/summary",
      {
        headers: buildWorkspaceHeaders(workspaceId),
        params: {
          period: params.period,
          start_date: params.startDate,
          end_date: params.endDate,
          compare_previous: params.comparePrevious ?? true,
        },
      }
    );
    const fallback: DateRangeKey =
      params.period === "custom" ? "30d" : params.period;
    return mapAnalyticsSummaryFromApi(dto, fallback);
  },
};
