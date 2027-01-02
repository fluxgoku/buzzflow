from __future__ import annotations

from typing import Literal

from pydantic import BaseModel

AnalyticsPeriod = Literal["7d", "30d", "90d", "6m", "12m", "custom"]


class AnalyticsRangeInfo(BaseModel):
    key: AnalyticsPeriod
    label: str
    start_date: str
    end_date: str
    previous_start_date: str | None = None
    previous_end_date: str | None = None
    granularity: Literal["day", "month"]


class AnalyticsOverview(BaseModel):
    total_customers: int
    total_invoices: int
    total_revenue: float  # Non-draft invoiced revenue (all-time)
    total_paid: float  # Paid payments actually received (all-time)
    total_outstanding: float  # Unpaid balance on non-draft invoices
    overdue_amount: float
    overdue_count: int
    pending_tasks: int
    upcoming_meetings: int


class AnalyticsSeriesPoint(BaseModel):
    iso_key: str
    label: str
    full_label: str
    amount: float
    count: int


class AnalyticsRevenue(BaseModel):
    current_period: float  # Paid payments received within active period
    previous_period: float | None = None  # Paid payments in equivalent previous period
    growth_percentage: float | None = None  # None when previous == 0 and current > 0
    collected_count_in_range: int
    average_payment: float
    monthly: list[AnalyticsSeriesPoint]  # Daily for 7d/30d/90d, monthly for 6m/12m (or custom > 92d)
    invoice_series: list[AnalyticsSeriesPoint]  # Non-draft invoices grouped by issue_date


class AnalyticsInvoiceRow(BaseModel):
    id: str
    invoice_number: str
    customer_name: str
    issue_date: str
    due_date: str
    total_amount: float
    paid_amount: float
    outstanding_amount: float
    effective_status: Literal["Draft", "Pending", "Partially Paid", "Paid", "Overdue"]


class AnalyticsInvoices(BaseModel):
    total: int
    active_count: int
    draft_count: int
    draft_amount: float
    paid: int
    partially_paid: int
    pending: int
    unpaid: int  # partially_paid + pending + overdue
    overdue: int
    paid_amount_applied: float
    outstanding_balance: float
    overdue_balance: float
    average_invoice_value: float
    in_range_count: int
    overdue_invoices: list[AnalyticsInvoiceRow]
    recent_invoices: list[AnalyticsInvoiceRow]


class AnalyticsPayments(BaseModel):
    total_received: float
    paid_count: int
    current_period_received: float
    monthly: list[AnalyticsSeriesPoint]


class AnalyticsTopCustomer(BaseModel):
    customer_id: str
    name: str
    company: str
    status: str
    invoiced_amount: float
    collected_amount: float
    outstanding_amount: float
    invoice_count: int


class AnalyticsCustomers(BaseModel):
    total: int
    active: int
    inactive: int
    new_this_month: int
    new_in_range: int
    with_created_at: int
    top_customers: list[AnalyticsTopCustomer]


class AnalyticsTaskPriorityCounts(BaseModel):
    Urgent: int
    High: int
    Medium: int
    Low: int


class AnalyticsPendingTaskItem(BaseModel):
    id: str
    title: str
    priority: Literal["Low", "Medium", "High", "Urgent"]
    status: Literal["To Do", "In Progress", "Completed"]
    due_date: str
    customer_name: str


class AnalyticsTasks(BaseModel):
    total: int
    completed: int
    pending: int
    overdue: int
    completion_rate: int
    priority_counts: AnalyticsTaskPriorityCounts
    pending_items: list[AnalyticsPendingTaskItem]


class AnalyticsUpcomingMeetingItem(BaseModel):
    id: str
    title: str
    customer_name: str
    meeting_date: str
    start_time: str
    platform: str


class AnalyticsMeetings(BaseModel):
    total: int
    upcoming: int
    completed: int
    cancelled: int
    next_upcoming: list[AnalyticsUpcomingMeetingItem]


class AnalyticsActivityItem(BaseModel):
    id: str
    type: Literal["customer", "invoice", "payment", "meeting", "task"]
    title: str
    detail: str
    date: str
    href: str
    entity_id: str


class AnalyticsSummaryResponse(BaseModel):
    as_of_date: str
    range: AnalyticsRangeInfo
    overview: AnalyticsOverview
    revenue: AnalyticsRevenue
    invoices: AnalyticsInvoices
    payments: AnalyticsPayments
    customers: AnalyticsCustomers
    tasks: AnalyticsTasks
    meetings: AnalyticsMeetings
    recent_activity: list[AnalyticsActivityItem]
