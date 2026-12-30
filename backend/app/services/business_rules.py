from __future__ import annotations

import re
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Iterable

ISO_DATE_RE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")
TIME_HHMM_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")
CENT = Decimal("0.01")


class BusinessRuleError(Exception):
    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def to_decimal_money(value: Decimal | int | float | str) -> Decimal:
    """Convert numeric input to a 2-decimal-place Decimal using ROUND_HALF_UP."""
    if isinstance(value, Decimal):
        dec = value
    else:
        try:
            dec = Decimal(str(value))
        except (InvalidOperation, ValueError) as exc:
            raise BusinessRuleError("Invalid monetary amount.", 400) from exc
    if not dec.is_finite():
        raise BusinessRuleError("Monetary amount must be finite.", 400)
    return dec.quantize(CENT, rounding=ROUND_HALF_UP)


def today_iso_utc() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def validate_iso_date(value: str, field_name: str = "date") -> str:
    cleaned = value.strip()
    match = ISO_DATE_RE.match(cleaned)
    if not match:
        raise BusinessRuleError(f"Invalid {field_name}. Expected YYYY-MM-DD.", 400)
    try:
        date(int(match.group(1)), int(match.group(2)), int(match.group(3)))
    except ValueError as exc:
        raise BusinessRuleError(f"Invalid calendar {field_name}.", 400) from exc
    return cleaned


def validate_time_hhmm(value: str, field_name: str = "time") -> str:
    cleaned = value.strip()
    if not TIME_HHMM_RE.match(cleaned):
        raise BusinessRuleError(f"Invalid {field_name}. Expected HH:MM (24-hour).", 400)
    return cleaned


def validate_meeting_time_range(start_time: str, end_time: str) -> None:
    start = validate_time_hhmm(start_time, "start time")
    end = validate_time_hhmm(end_time, "end time")
    if end <= start:
        raise BusinessRuleError("Meeting end time must be later than start time.", 400)


def compute_invoice_totals_decimal(
    *,
    line_items: Iterable[tuple[Decimal, Decimal]],
    tax_rate: Decimal = Decimal("0.00"),
    discount: Decimal = Decimal("0.00"),
) -> tuple[Decimal, Decimal, Decimal, Decimal, Decimal]:
    """
    Decimal-safe server-side invoice totals calculation.
    Returns (subtotal, tax_rate, tax, discount, total).
    Matches `lib/business-rules.ts` (`computeInvoiceTotals`):
      - tax is calculated on subtotal
      - discount is capped at subtotal + tax
      - total is never negative
    """
    subtotal = Decimal("0.00")
    for qty, unit_price in line_items:
        q = to_decimal_money(qty)
        p = to_decimal_money(unit_price)
        if q <= Decimal("0.00"):
            raise BusinessRuleError("Line item quantity must be greater than zero.", 400)
        if p < Decimal("0.00"):
            raise BusinessRuleError("Line item unit price cannot be negative.", 400)
        line_total = (q * p).quantize(CENT, rounding=ROUND_HALF_UP)
        subtotal += line_total

    safe_tax_rate = to_decimal_money(tax_rate)
    if safe_tax_rate < Decimal("0.00") or safe_tax_rate > Decimal("100.00"):
        raise BusinessRuleError("Tax rate must be between 0 and 100.", 400)

    tax = (subtotal * safe_tax_rate / Decimal("100")).quantize(CENT, rounding=ROUND_HALF_UP)

    raw_discount = to_decimal_money(discount)
    if raw_discount < Decimal("0.00"):
        raise BusinessRuleError("Discount cannot be negative.", 400)
    max_discount = subtotal + tax
    effective_discount = min(raw_discount, max_discount)
    total = max(Decimal("0.00"), subtotal + tax - effective_discount).quantize(
        CENT, rounding=ROUND_HALF_UP
    )
    return subtotal, safe_tax_rate, tax, effective_discount, total


def derive_invoice_status(
    *,
    current_status: str,
    total: Decimal,
    paid_total: Decimal,
    due_date: str,
    reference_date_iso: str | None = None,
) -> str:
    """Authoritative server-side invoice status matching frontend `deriveInvoiceStatus`."""
    if current_status == "Draft":
        return "Draft"
    ref = reference_date_iso or today_iso_utc()
    is_past_due = bool(due_date and due_date < ref)

    if paid_total > Decimal("0.00"):
        if paid_total >= total and total > Decimal("0.00"):
            return "Paid"
        return "Overdue" if is_past_due else "Partially Paid"

    if current_status == "Paid" and total == Decimal("0.00"):
        return "Paid"
    if is_past_due or current_status == "Overdue":
        return "Overdue"
    return "Pending"


def next_sequential_code(existing_codes: Iterable[str], prefix: str) -> str:
    max_num = 0
    pattern = re.compile(rf"^{re.escape(prefix)}-(\d+)$", re.IGNORECASE)
    for code in existing_codes:
        match = pattern.match(code.strip())
        if match:
            max_num = max(max_num, int(match.group(1)))
    return f"{prefix}-{max_num + 1:03d}"
