import type { EntityId, InvoiceStatus } from "@/types";

export type DateRangeKey = "7d" | "30d" | "90d" | "6m" | "12m";

export interface DateRangeBounds {
  key: DateRangeKey;
  label: string;
  startIso: string; // YYYY-MM-DD (inclusive)
  endIso: string; // YYYY-MM-DD (inclusive)
}

export interface SeriesPoint {
  isoKey: string; // YYYY-MM-DD for 7d/30d, YYYY-MM for 12m
  label: string;
  fullLabel: string;
  amount: number; // rupees (derived cleanly from paise)
  count: number;
}

export interface TimeSeriesSummary {
  range: DateRangeBounds;
  points: SeriesPoint[];
  totalAmount: number;
  totalCount: number;
  peakAmount: number;
  hasData: boolean;
}

export interface InvoiceFinancialSummary {
  id: EntityId;
  invoiceNo: string;
  customer: string;
  issueDate: string;
  dueDate: string;
  totalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  effectiveStatus: InvoiceStatus;
}

export interface InvoiceStatusBreakdown {
  Paid: number;
  "Partially Paid": number;
  Pending: number;
  Overdue: number;
  Draft: number;
}

export interface InvoiceAnalytics {
  totalInvoices: number;
  totalInvoiced: number; // excludes Draft? Keep both explicit
  draftCount: number;
  draftAmount: number;
  activeInvoicesCount: number; // non-Draft
  paidAmountApplied: number;
  outstandingBalance: number;
  overdueBalance: number;
  overdueCount: number;
  partiallyPaidCount: number;
  averageInvoiceValue: number;
  statusCounts: InvoiceStatusBreakdown;
  perInvoice: InvoiceFinancialSummary[];
}

export interface TopCustomerMetric {
  customerId: EntityId | string;
  name: string;
  company: string;
  status: string;
  invoicedAmount: number;
  collectedAmount: number;
  outstandingAmount: number;
  invoiceCount: number;
}

export interface CustomerAnalytics {
  totalCustomers: number;
  activeCustomers: number;
  inactiveCustomers: number;
  newCustomersInRange: number;
  customersWithCreatedAt: number;
  topCustomers: TopCustomerMetric[];
}

export interface TaskMeetingAnalytics {
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  overdueTasks: number;
  completionRate: number;
  priorityCounts: {
    Urgent: number;
    High: number;
    Medium: number;
    Low: number;
  };
  totalMeetings: number;
  upcomingMeetings: number;
  completedMeetings: number;
  cancelledMeetings: number;
}

export interface AnalyticsSnapshot {
  range: DateRangeBounds;
  collectedInRange: number;
  collectedCountInRange: number;
  previousPeriodCollected?: number | null;
  growthPercentage?: number | null;
  averageCollectedPayment: number;
  allTimeCollected: number;
  allTimePaidPaymentsCount: number;
  revenueSeries: TimeSeriesSummary;
  invoiceCreationSeries: TimeSeriesSummary;
  invoicesInRangeCount: number;
  invoices: InvoiceAnalytics;
  customers: CustomerAnalytics;
  operations: TaskMeetingAnalytics;
}
