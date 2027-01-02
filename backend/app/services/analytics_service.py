from __future__ import annotations

from calendar import monthrange
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP

from sqlalchemy import and_, case, func, literal, select
from sqlalchemy.orm import Session

from app.db.business_db import BusinessDatabase
from app.models.sqlalchemy_models import (
    Customer,
    Invoice,
    Meeting,
    Payment,
    Task,
)
from app.services.business_rules import (
    CENT,
    BusinessRuleError,
    to_decimal_money,
    today_iso_utc,
    validate_iso_date,
)

PERIOD_LABELS = {
    "7d": "Last 7 days",
    "30d": "Last 30 days",
    "90d": "Last 90 days",
    "6m": "Last 6 months",
    "12m": "Last 12 months",
}

MAX_CUSTOM_RANGE_DAYS = 731


def _add_months(d: date, months: int) -> date:
    total_month = (d.year * 12 + (d.month - 1)) + months
    year = total_month // 12
    month = total_month % 12 + 1
    day = min(d.day, monthrange(year, month)[1])
    return date(year, month, day)


def _money_float(value: Decimal | int | float | None) -> float:
    return float(to_decimal_money(value or 0))


def _compute_growth_pct(current: Decimal, previous: Decimal) -> float | None:
    if previous == Decimal("0.00"):
        return 0.0 if current == Decimal("0.00") else None
    pct = ((current - previous) / previous) * Decimal("100")
    return float(pct.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


def _resolve_date_range(
    *,
    period: str,
    start_date: str | None,
    end_date: str | None,
    compare_previous: bool,
    as_of_date: date,
) -> dict:
    if bool(start_date) != bool(end_date):
        raise BusinessRuleError(
            "Both start_date and end_date are required for a custom date range.", 400
        )

    if start_date and end_date:
        start_d = date.fromisoformat(validate_iso_date(start_date, "start_date"))
        end_d = date.fromisoformat(validate_iso_date(end_date, "end_date"))
        if start_d > end_d:
            raise BusinessRuleError("start_date cannot be later than end_date.", 400)
        span_days = (end_d - start_d).days + 1
        if span_days > MAX_CUSTOM_RANGE_DAYS:
            raise BusinessRuleError(
                f"Custom date range cannot exceed {MAX_CUSTOM_RANGE_DAYS} days.", 400
            )
        key = "custom"
        label = f"{start_d.isoformat()} to {end_d.isoformat()}"
        granularity = "month" if span_days > 92 else "day"
    elif period == "7d":
        end_d = as_of_date
        start_d = end_d - timedelta(days=6)
        key, label, granularity = "7d", PERIOD_LABELS["7d"], "day"
    elif period == "30d":
        end_d = as_of_date
        start_d = end_d - timedelta(days=29)
        key, label, granularity = "30d", PERIOD_LABELS["30d"], "day"
    elif period == "90d":
        end_d = as_of_date
        start_d = end_d - timedelta(days=89)
        key, label, granularity = "90d", PERIOD_LABELS["90d"], "day"
    elif period == "6m":
        end_d = as_of_date
        start_d = _add_months(date(end_d.year, end_d.month, 1), -5)
        key, label, granularity = "6m", PERIOD_LABELS["6m"], "month"
    elif period == "12m":
        end_d = as_of_date
        start_d = _add_months(date(end_d.year, end_d.month, 1), -11)
        key, label, granularity = "12m", PERIOD_LABELS["12m"], "month"
    else:
        raise BusinessRuleError(
            "Invalid period. Expected one of: 7d, 30d, 90d, 6m, 12m, custom.", 400
        )

    prev_start: date | None = None
    prev_end: date | None = None
    if compare_previous:
        span_days = (end_d - start_d).days + 1
        prev_end = start_d - timedelta(days=1)
        prev_start = prev_end - timedelta(days=span_days - 1)

    return {
        "key": key,
        "label": label,
        "start_d": start_d,
        "end_d": end_d,
        "start_iso": start_d.isoformat(),
        "end_iso": end_d.isoformat(),
        "prev_start_iso": prev_start.isoformat() if prev_start else None,
        "prev_end_iso": prev_end.isoformat() if prev_end else None,
        "granularity": granularity,
    }


def _build_empty_buckets(start_d: date, end_d: date, granularity: str) -> dict[str, dict]:
    buckets: dict[str, dict] = {}
    if granularity == "month":
        cursor = date(start_d.year, start_d.month, 1)
        end_month = date(end_d.year, end_d.month, 1)
        while cursor <= end_month:
            iso_key = cursor.strftime("%Y-%m")
            buckets[iso_key] = {
                "iso_key": iso_key,
                "label": cursor.strftime("%b"),
                "full_label": cursor.strftime("%b %Y"),
                "amount": Decimal("0.00"),
                "count": 0,
            }
            cursor = _add_months(cursor, 1)
        return buckets

    span_days = (end_d - start_d).days + 1
    cursor = start_d
    while cursor <= end_d:
        iso_key = cursor.isoformat()
        label = cursor.strftime("%a") if span_days <= 7 else cursor.strftime("%d %b")
        buckets[iso_key] = {
            "iso_key": iso_key,
            "label": label,
            "full_label": cursor.strftime("%d %b %Y"),
            "amount": Decimal("0.00"),
            "count": 0,
        }
        cursor += timedelta(days=1)
    return buckets


def _serialize_buckets(buckets: dict[str, dict]) -> list[dict]:
    return [
        {
            "iso_key": b["iso_key"],
            "label": b["label"],
            "full_label": b["full_label"],
            "amount": _money_float(b["amount"]),
            "count": b["count"],
        }
        for b in buckets.values()
    ]


class AnalyticsService:
    """
    Workspace-scoped SQL aggregation service for Dashboard and /analytics.
    All monetary aggregations execute in the database with Decimal rounding
    on the server — never loads entire business tables into Python.
    """

    def __init__(self, db: BusinessDatabase) -> None:
        self.db = db

    def get_summary(
        self,
        workspace_id: str,
        *,
        period: str = "30d",
        start_date: str | None = None,
        end_date: str | None = None,
        compare_previous: bool = True,
        reference_date: str | None = None,
    ) -> dict:
        as_of_iso = (
            validate_iso_date(reference_date, "reference_date")
            if reference_date
            else today_iso_utc()
        )
        as_of_d = date.fromisoformat(as_of_iso)
        bounds = _resolve_date_range(
            period=period,
            start_date=start_date,
            end_date=end_date,
            compare_previous=compare_previous,
            as_of_date=as_of_d,
        )
        start_iso = bounds["start_iso"]
        end_iso = bounds["end_iso"]
        granularity = bounds["granularity"]

        month_start_dt = datetime(as_of_d.year, as_of_d.month, 1, tzinfo=timezone.utc)
        range_start_dt = datetime(
            bounds["start_d"].year,
            bounds["start_d"].month,
            bounds["start_d"].day,
            tzinfo=timezone.utc,
        )
        range_end_exclusive_dt = datetime(
            bounds["end_d"].year,
            bounds["end_d"].month,
            bounds["end_d"].day,
            tzinfo=timezone.utc,
        ) + timedelta(days=1)

        with self.db.session() as session:
            # 1. Invoice + linked Paid payment SQL subquery (zero double-counting!)
            paid_sub = (
                select(
                    Payment.invoice_id.label("invoice_id"),
                    func.coalesce(func.sum(Payment.amount), 0).label("paid_sum"),
                )
                .where(
                    Payment.workspace_id == workspace_id,
                    Payment.status == "Paid",
                )
                .group_by(Payment.invoice_id)
                .subquery()
            )

            paid_expr = func.coalesce(paid_sub.c.paid_sum, 0)
            applied_paid_expr = case(
                (Invoice.status == "Draft", literal(0)),
                (paid_expr > Invoice.total, Invoice.total),
                else_=paid_expr,
            )
            outstanding_expr = case(
                (Invoice.status == "Draft", literal(0)),
                (Invoice.total > applied_paid_expr, Invoice.total - applied_paid_expr),
                else_=literal(0),
            )
            # Authoritative effective status computed directly in SQL
            effective_status_expr = case(
                (Invoice.status == "Draft", literal("Draft")),
                (
                    and_(paid_expr > 0, paid_expr >= Invoice.total, Invoice.total > 0),
                    literal("Paid"),
                ),
                (
                    and_(paid_expr > 0, Invoice.due_date < as_of_iso),
                    literal("Overdue"),
                ),
                (paid_expr > 0, literal("Partially Paid")),
                (and_(Invoice.status == "Paid", Invoice.total == 0), literal("Paid")),
                (Invoice.due_date < as_of_iso, literal("Overdue")),
                (Invoice.status == "Overdue", literal("Overdue")),
                else_=literal("Pending"),
            )

            inv_agg = session.execute(
                select(
                    func.count(Invoice.id).label("total_count"),
                    func.coalesce(
                        func.sum(case((Invoice.status != "Draft", 1), else_=0)), 0
                    ).label("active_count"),
                    func.coalesce(
                        func.sum(case((Invoice.status == "Draft", 1), else_=0)), 0
                    ).label("draft_count"),
                    func.coalesce(
                        func.sum(case((Invoice.status == "Draft", Invoice.total), else_=0)),
                        0,
                    ).label("draft_amount"),
                    func.coalesce(
                        func.sum(case((Invoice.status != "Draft", Invoice.total), else_=0)),
                        0,
                    ).label("total_invoiced"),
                    func.coalesce(func.sum(applied_paid_expr), 0).label("paid_applied"),
                    func.coalesce(func.sum(outstanding_expr), 0).label("outstanding_total"),
                    func.coalesce(
                        func.sum(
                            case(
                                (effective_status_expr == "Overdue", outstanding_expr),
                                else_=0,
                            )
                        ),
                        0,
                    ).label("overdue_total"),
                    func.coalesce(
                        func.sum(case((effective_status_expr == "Paid", 1), else_=0)), 0
                    ).label("paid_count"),
                    func.coalesce(
                        func.sum(
                            case((effective_status_expr == "Partially Paid", 1), else_=0)
                        ),
                        0,
                    ).label("partial_count"),
                    func.coalesce(
                        func.sum(case((effective_status_expr == "Pending", 1), else_=0)), 0
                    ).label("pending_count"),
                    func.coalesce(
                        func.sum(case((effective_status_expr == "Overdue", 1), else_=0)), 0
                    ).label("overdue_count"),
                    func.coalesce(
                        func.sum(
                            case(
                                (
                                    and_(
                                        Invoice.status != "Draft",
                                        Invoice.issue_date >= start_iso,
                                        Invoice.issue_date <= end_iso,
                                    ),
                                    1,
                                ),
                                else_=0,
                            )
                        ),
                        0,
                    ).label("in_range_count"),
                )
                .select_from(Invoice)
                .outerjoin(paid_sub, paid_sub.c.invoice_id == Invoice.id)
                .where(Invoice.workspace_id == workspace_id)
            ).one()

            total_invoiced = to_decimal_money(inv_agg.total_invoiced)
            active_count = int(inv_agg.active_count or 0)
            avg_invoice_value = (
                (total_invoiced / Decimal(active_count)).quantize(
                    CENT, rounding=ROUND_HALF_UP
                )
                if active_count > 0
                else Decimal("0.00")
            )

            # Bounded overdue invoices (top 10) & recent invoices (top 4)
            overdue_rows = session.execute(
                select(
                    Invoice.id,
                    Invoice.invoice_number,
                    Customer.name.label("customer_name"),
                    Invoice.issue_date,
                    Invoice.due_date,
                    Invoice.total,
                    applied_paid_expr.label("paid_amount"),
                    outstanding_expr.label("outstanding_amount"),
                    effective_status_expr.label("effective_status"),
                )
                .join(Customer, Customer.id == Invoice.customer_id)
                .outerjoin(paid_sub, paid_sub.c.invoice_id == Invoice.id)
                .where(
                    Invoice.workspace_id == workspace_id,
                    effective_status_expr == "Overdue",
                )
                .order_by(Invoice.due_date.asc())
                .limit(10)
            ).all()

            recent_inv_rows = session.execute(
                select(
                    Invoice.id,
                    Invoice.invoice_number,
                    Customer.name.label("customer_name"),
                    Invoice.issue_date,
                    Invoice.due_date,
                    Invoice.total,
                    applied_paid_expr.label("paid_amount"),
                    outstanding_expr.label("outstanding_amount"),
                    effective_status_expr.label("effective_status"),
                )
                .join(Customer, Customer.id == Invoice.customer_id)
                .outerjoin(paid_sub, paid_sub.c.invoice_id == Invoice.id)
                .where(Invoice.workspace_id == workspace_id)
                .order_by(Invoice.issue_date.desc(), Invoice.created_at.desc())
                .limit(4)
            ).all()

            # 2. Payments aggregations (all-time, current period, previous period)
            pay_all = session.execute(
                select(
                    func.count(Payment.id).label("paid_count"),
                    func.coalesce(func.sum(Payment.amount), 0).label("total_received"),
                ).where(Payment.workspace_id == workspace_id, Payment.status == "Paid")
            ).one()

            total_received = to_decimal_money(pay_all.total_received)
            paid_payments_count = int(pay_all.paid_count or 0)
            avg_payment = (
                (total_received / Decimal(paid_payments_count)).quantize(
                    CENT, rounding=ROUND_HALF_UP
                )
                if paid_payments_count > 0
                else Decimal("0.00")
            )

            pay_cur = session.execute(
                select(
                    func.count(Payment.id).label("cnt"),
                    func.coalesce(func.sum(Payment.amount), 0).label("amt"),
                ).where(
                    Payment.workspace_id == workspace_id,
                    Payment.status == "Paid",
                    Payment.payment_date >= start_iso,
                    Payment.payment_date <= end_iso,
                )
            ).one()
            current_period_received = to_decimal_money(pay_cur.amt)
            collected_count_in_range = int(pay_cur.cnt or 0)

            previous_period_received: Decimal | None = None
            growth_pct: float | None = None
            if compare_previous and bounds["prev_start_iso"] and bounds["prev_end_iso"]:
                prev_raw = session.scalar(
                    select(func.coalesce(func.sum(Payment.amount), 0)).where(
                        Payment.workspace_id == workspace_id,
                        Payment.status == "Paid",
                        Payment.payment_date >= bounds["prev_start_iso"],
                        Payment.payment_date <= bounds["prev_end_iso"],
                    )
                )
                previous_period_received = to_decimal_money(prev_raw or 0)
                growth_pct = _compute_growth_pct(
                    current_period_received, previous_period_received
                )

            # Time-series buckets via SQL GROUP BY (works identically on SQLite & PostgreSQL)
            pay_bucket_key = (
                func.substr(Payment.payment_date, 1, 7)
                if granularity == "month"
                else Payment.payment_date
            )
            pay_buckets = _build_empty_buckets(
                bounds["start_d"], bounds["end_d"], granularity
            )
            pay_series_rows = session.execute(
                select(
                    pay_bucket_key.label("bkey"),
                    func.coalesce(func.sum(Payment.amount), 0).label("amt"),
                    func.count(Payment.id).label("cnt"),
                )
                .where(
                    Payment.workspace_id == workspace_id,
                    Payment.status == "Paid",
                    Payment.payment_date >= start_iso,
                    Payment.payment_date <= end_iso,
                )
                .group_by(pay_bucket_key)
            ).all()
            for row in pay_series_rows:
                if row.bkey in pay_buckets:
                    pay_buckets[row.bkey]["amount"] = to_decimal_money(row.amt)
                    pay_buckets[row.bkey]["count"] = int(row.cnt or 0)

            inv_bucket_key = (
                func.substr(Invoice.issue_date, 1, 7)
                if granularity == "month"
                else Invoice.issue_date
            )
            inv_buckets = _build_empty_buckets(
                bounds["start_d"], bounds["end_d"], granularity
            )
            inv_series_rows = session.execute(
                select(
                    inv_bucket_key.label("bkey"),
                    func.coalesce(func.sum(Invoice.total), 0).label("amt"),
                    func.count(Invoice.id).label("cnt"),
                )
                .where(
                    Invoice.workspace_id == workspace_id,
                    Invoice.status != "Draft",
                    Invoice.issue_date >= start_iso,
                    Invoice.issue_date <= end_iso,
                )
                .group_by(inv_bucket_key)
            ).all()
            for row in inv_series_rows:
                if row.bkey in inv_buckets:
                    inv_buckets[row.bkey]["amount"] = to_decimal_money(row.amt)
                    inv_buckets[row.bkey]["count"] = int(row.cnt or 0)

            # 3. Customers aggregations + top 5 customers via SQL GROUP BY
            cust_agg = session.execute(
                select(
                    func.count(Customer.id).label("total"),
                    func.coalesce(
                        func.sum(case((Customer.status == "Active", 1), else_=0)), 0
                    ).label("active"),
                    func.coalesce(
                        func.sum(case((Customer.status == "Inactive", 1), else_=0)), 0
                    ).label("inactive"),
                    func.coalesce(
                        func.sum(
                            case((Customer.created_at >= month_start_dt, 1), else_=0)
                        ),
                        0,
                    ).label("new_this_month"),
                    func.coalesce(
                        func.sum(
                            case(
                                (
                                    and_(
                                        Customer.created_at >= range_start_dt,
                                        Customer.created_at < range_end_exclusive_dt,
                                    ),
                                    1,
                                ),
                                else_=0,
                            )
                        ),
                        0,
                    ).label("new_in_range"),
                    func.coalesce(
                        func.sum(case((Customer.created_at.is_not(None), 1), else_=0)), 0
                    ).label("with_created_at"),
                ).where(Customer.workspace_id == workspace_id)
            ).one()

            cust_inv_sub = (
                select(
                    Invoice.customer_id.label("customer_id"),
                    func.count(Invoice.id).label("inv_cnt"),
                    func.coalesce(func.sum(Invoice.total), 0).label("invoiced_sum"),
                )
                .where(
                    Invoice.workspace_id == workspace_id,
                    Invoice.status != "Draft",
                )
                .group_by(Invoice.customer_id)
                .subquery()
            )
            cust_pay_sub = (
                select(
                    Payment.customer_id.label("customer_id"),
                    func.coalesce(func.sum(Payment.amount), 0).label("collected_sum"),
                )
                .where(
                    Payment.workspace_id == workspace_id,
                    Payment.status == "Paid",
                )
                .group_by(Payment.customer_id)
                .subquery()
            )
            inv_sum_expr = func.coalesce(cust_inv_sub.c.invoiced_sum, 0)
            col_sum_expr = func.coalesce(cust_pay_sub.c.collected_sum, 0)
            top_cust_rows = session.execute(
                select(
                    Customer.id,
                    Customer.name,
                    Customer.company,
                    Customer.status,
                    func.coalesce(cust_inv_sub.c.inv_cnt, 0).label("invoice_count"),
                    inv_sum_expr.label("invoiced_amount"),
                    col_sum_expr.label("collected_amount"),
                )
                .outerjoin(cust_inv_sub, cust_inv_sub.c.customer_id == Customer.id)
                .outerjoin(cust_pay_sub, cust_pay_sub.c.customer_id == Customer.id)
                .where(
                    Customer.workspace_id == workspace_id,
                    (inv_sum_expr > 0) | (col_sum_expr > 0),
                )
                .order_by(col_sum_expr.desc(), inv_sum_expr.desc())
                .limit(5)
            ).all()

            # 4. Tasks aggregations + top 4 pending tasks
            task_agg = session.execute(
                select(
                    func.count(Task.id).label("total"),
                    func.coalesce(
                        func.sum(case((Task.status == "Completed", 1), else_=0)), 0
                    ).label("completed"),
                    func.coalesce(
                        func.sum(case((Task.status != "Completed", 1), else_=0)), 0
                    ).label("pending"),
                    func.coalesce(
                        func.sum(
                            case(
                                (
                                    and_(
                                        Task.status != "Completed",
                                        Task.due_date != "",
                                        Task.due_date < as_of_iso,
                                    ),
                                    1,
                                ),
                                else_=0,
                            )
                        ),
                        0,
                    ).label("overdue"),
                    func.coalesce(
                        func.sum(
                            case(
                                (and_(Task.status != "Completed", Task.priority == "Urgent"), 1),
                                else_=0,
                            )
                        ),
                        0,
                    ).label("p_urgent"),
                    func.coalesce(
                        func.sum(
                            case(
                                (and_(Task.status != "Completed", Task.priority == "High"), 1),
                                else_=0,
                            )
                        ),
                        0,
                    ).label("p_high"),
                    func.coalesce(
                        func.sum(
                            case(
                                (and_(Task.status != "Completed", Task.priority == "Medium"), 1),
                                else_=0,
                            )
                        ),
                        0,
                    ).label("p_medium"),
                    func.coalesce(
                        func.sum(
                            case(
                                (and_(Task.status != "Completed", Task.priority == "Low"), 1),
                                else_=0,
                            )
                        ),
                        0,
                    ).label("p_low"),
                ).where(Task.workspace_id == workspace_id)
            ).one()

            total_tasks = int(task_agg.total or 0)
            completed_tasks = int(task_agg.completed or 0)
            completion_rate = (
                round((completed_tasks / total_tasks) * 100) if total_tasks > 0 else 0
            )

            pending_task_rows = session.execute(
                select(
                    Task.id,
                    Task.title,
                    Task.priority,
                    Task.status,
                    Task.due_date,
                    func.coalesce(Customer.name, "").label("customer_name"),
                )
                .outerjoin(Customer, Customer.id == Task.customer_id)
                .where(Task.workspace_id == workspace_id, Task.status != "Completed")
                .order_by(
                    case((Task.due_date == "", 1), else_=0).asc(),
                    Task.due_date.asc(),
                    Task.created_at.desc(),
                )
                .limit(4)
            ).all()

            # 5. Meetings aggregations + next 3 upcoming meetings
            mtg_agg = session.execute(
                select(
                    func.count(Meeting.id).label("total"),
                    func.coalesce(
                        func.sum(case((Meeting.status == "Upcoming", 1), else_=0)), 0
                    ).label("upcoming"),
                    func.coalesce(
                        func.sum(case((Meeting.status == "Completed", 1), else_=0)), 0
                    ).label("completed"),
                    func.coalesce(
                        func.sum(case((Meeting.status == "Cancelled", 1), else_=0)), 0
                    ).label("cancelled"),
                ).where(Meeting.workspace_id == workspace_id)
            ).one()

            next_mtg_rows = session.execute(
                select(
                    Meeting.id,
                    Meeting.title,
                    func.coalesce(Customer.name, "").label("customer_name"),
                    Meeting.meeting_date,
                    Meeting.start_time,
                    Meeting.platform,
                )
                .outerjoin(Customer, Customer.id == Meeting.customer_id)
                .where(
                    Meeting.workspace_id == workspace_id,
                    Meeting.status == "Upcoming",
                )
                .order_by(Meeting.meeting_date.asc(), Meeting.start_time.asc())
                .limit(3)
            ).all()

            # 6. Recent activity (strictly bounded top 6 derived from real DB rows)
            activity: list[dict] = []
            for p_row in session.execute(
                select(
                    Payment.id,
                    Payment.payment_number,
                    Payment.status,
                    Payment.payment_date,
                    Customer.name.label("customer_name"),
                    Invoice.invoice_number,
                )
                .join(Customer, Customer.id == Payment.customer_id)
                .join(Invoice, Invoice.id == Payment.invoice_id)
                .where(Payment.workspace_id == workspace_id)
                .order_by(Payment.payment_date.desc(), Payment.created_at.desc())
                .limit(4)
            ).all():
                activity.append(
                    {
                        "id": f"pay-{p_row.id}",
                        "type": "payment",
                        "title": (
                            f"Payment recorded ({p_row.payment_number})"
                            if p_row.status == "Paid"
                            else f"Pending payment logged ({p_row.payment_number})"
                        ),
                        "detail": f"{p_row.customer_name} · {p_row.invoice_number}",
                        "date": p_row.payment_date,
                        "href": "/payments",
                        "entity_id": p_row.id,
                    }
                )
            for i_row in recent_inv_rows:
                activity.append(
                    {
                        "id": f"inv-{i_row.id}",
                        "type": "invoice",
                        "title": f"Invoice issued ({i_row.invoice_number})",
                        "detail": f"{i_row.customer_name} · {i_row.effective_status}",
                        "date": i_row.issue_date,
                        "href": "/invoices",
                        "entity_id": i_row.id,
                    }
                )
            for m_row in next_mtg_rows:
                activity.append(
                    {
                        "id": f"mtg-{m_row.id}",
                        "type": "meeting",
                        "title": f"Meeting scheduled: {m_row.title}",
                        "detail": f"{m_row.customer_name or 'Client'} · {m_row.platform}",
                        "date": m_row.meeting_date,
                        "href": "/meetings",
                        "entity_id": m_row.id,
                    }
                )
            activity.sort(key=lambda item: item["date"], reverse=True)

            pay_series_out = _serialize_buckets(pay_buckets)
            inv_series_out = _serialize_buckets(inv_buckets)

            paid_cnt = int(inv_agg.paid_count or 0)
            partial_cnt = int(inv_agg.partial_count or 0)
            pending_cnt = int(inv_agg.pending_count or 0)
            overdue_cnt = int(inv_agg.overdue_count or 0)
            outstanding_dec = to_decimal_money(inv_agg.outstanding_total)
            overdue_dec = to_decimal_money(inv_agg.overdue_total)

            return {
                "as_of_date": as_of_iso,
                "range": {
                    "key": bounds["key"],
                    "label": bounds["label"],
                    "start_date": start_iso,
                    "end_date": end_iso,
                    "previous_start_date": bounds["prev_start_iso"],
                    "previous_end_date": bounds["prev_end_iso"],
                    "granularity": granularity,
                },
                "overview": {
                    "total_customers": int(cust_agg.total or 0),
                    "total_invoices": int(inv_agg.total_count or 0),
                    "total_revenue": _money_float(total_invoiced),
                    "total_paid": _money_float(total_received),
                    "total_outstanding": _money_float(outstanding_dec),
                    "overdue_amount": _money_float(overdue_dec),
                    "overdue_count": overdue_cnt,
                    "pending_tasks": int(task_agg.pending or 0),
                    "upcoming_meetings": int(mtg_agg.upcoming or 0),
                },
                "revenue": {
                    "current_period": _money_float(current_period_received),
                    "previous_period": (
                        _money_float(previous_period_received)
                        if previous_period_received is not None
                        else None
                    ),
                    "growth_percentage": growth_pct,
                    "collected_count_in_range": collected_count_in_range,
                    "average_payment": _money_float(avg_payment),
                    "monthly": pay_series_out,
                    "invoice_series": inv_series_out,
                },
                "invoices": {
                    "total": int(inv_agg.total_count or 0),
                    "active_count": active_count,
                    "draft_count": int(inv_agg.draft_count or 0),
                    "draft_amount": _money_float(inv_agg.draft_amount),
                    "paid": paid_cnt,
                    "partially_paid": partial_cnt,
                    "pending": pending_cnt,
                    "unpaid": partial_cnt + pending_cnt + overdue_cnt,
                    "overdue": overdue_cnt,
                    "paid_amount_applied": _money_float(inv_agg.paid_applied),
                    "outstanding_balance": _money_float(outstanding_dec),
                    "overdue_balance": _money_float(overdue_dec),
                    "average_invoice_value": _money_float(avg_invoice_value),
                    "in_range_count": int(inv_agg.in_range_count or 0),
                    "overdue_invoices": [
                        {
                            "id": r.id,
                            "invoice_number": r.invoice_number,
                            "customer_name": r.customer_name,
                            "issue_date": r.issue_date,
                            "due_date": r.due_date,
                            "total_amount": _money_float(r.total),
                            "paid_amount": _money_float(r.paid_amount),
                            "outstanding_amount": _money_float(r.outstanding_amount),
                            "effective_status": r.effective_status,
                        }
                        for r in overdue_rows
                    ],
                    "recent_invoices": [
                        {
                            "id": r.id,
                            "invoice_number": r.invoice_number,
                            "customer_name": r.customer_name,
                            "issue_date": r.issue_date,
                            "due_date": r.due_date,
                            "total_amount": _money_float(r.total),
                            "paid_amount": _money_float(r.paid_amount),
                            "outstanding_amount": _money_float(r.outstanding_amount),
                            "effective_status": r.effective_status,
                        }
                        for r in recent_inv_rows
                    ],
                },
                "payments": {
                    "total_received": _money_float(total_received),
                    "paid_count": paid_payments_count,
                    "current_period_received": _money_float(current_period_received),
                    "monthly": pay_series_out,
                },
                "customers": {
                    "total": int(cust_agg.total or 0),
                    "active": int(cust_agg.active or 0),
                    "inactive": int(cust_agg.inactive or 0),
                    "new_this_month": int(cust_agg.new_this_month or 0),
                    "new_in_range": int(cust_agg.new_in_range or 0),
                    "with_created_at": int(cust_agg.with_created_at or 0),
                    "top_customers": [
                        {
                            "customer_id": r.id,
                            "name": r.name,
                            "company": r.company,
                            "status": r.status,
                            "invoiced_amount": _money_float(r.invoiced_amount),
                            "collected_amount": _money_float(r.collected_amount),
                            "outstanding_amount": _money_float(
                                max(
                                    Decimal("0.00"),
                                    to_decimal_money(r.invoiced_amount)
                                    - to_decimal_money(r.collected_amount),
                                )
                            ),
                            "invoice_count": int(r.invoice_count or 0),
                        }
                        for r in top_cust_rows
                    ],
                },
                "tasks": {
                    "total": total_tasks,
                    "completed": completed_tasks,
                    "pending": int(task_agg.pending or 0),
                    "overdue": int(task_agg.overdue or 0),
                    "completion_rate": completion_rate,
                    "priority_counts": {
                        "Urgent": int(task_agg.p_urgent or 0),
                        "High": int(task_agg.p_high or 0),
                        "Medium": int(task_agg.p_medium or 0),
                        "Low": int(task_agg.p_low or 0),
                    },
                    "pending_items": [
                        {
                            "id": r.id,
                            "title": r.title,
                            "priority": r.priority,
                            "status": r.status,
                            "due_date": r.due_date,
                            "customer_name": r.customer_name,
                        }
                        for r in pending_task_rows
                    ],
                },
                "meetings": {
                    "total": int(mtg_agg.total or 0),
                    "upcoming": int(mtg_agg.upcoming or 0),
                    "completed": int(mtg_agg.completed or 0),
                    "cancelled": int(mtg_agg.cancelled or 0),
                    "next_upcoming": [
                        {
                            "id": r.id,
                            "title": r.title,
                            "customer_name": r.customer_name,
                            "meeting_date": r.meeting_date,
                            "start_time": r.start_time,
                            "platform": r.platform,
                        }
                        for r in next_mtg_rows
                    ],
                },
                "recent_activity": activity[:6],
            }
