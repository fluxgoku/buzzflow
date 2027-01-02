from __future__ import annotations

import uuid
from datetime import datetime, timezone
from decimal import Decimal

from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.security import normalize_email, utc_now
from app.db.business_db import BusinessDatabase
from app.models.sqlalchemy_models import (
    Customer,
    Invoice,
    InvoiceLineItem,
    Meeting,
    Payment,
    Task,
)
from app.schemas.business import (
    CustomerCreate,
    CustomerUpdate,
    InvoiceCreate,
    InvoiceUpdate,
    MeetingCreate,
    MeetingUpdate,
    PaymentCreate,
    PaymentUpdate,
    TaskCreate,
    TaskUpdate,
)
from app.services.business_rules import (
    CENT,
    BusinessRuleError,
    compute_invoice_totals_decimal,
    derive_invoice_status,
    next_sequential_code,
    to_decimal_money,
    validate_iso_date,
    validate_meeting_time_range,
)


def _iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat()


def _serialize_customer(c: Customer) -> dict:
    return {
        "id": c.id,
        "workspace_id": c.workspace_id,
        "name": c.name,
        "email": c.email,
        "phone": c.phone,
        "company": c.company,
        "address": c.address,
        "notes": c.notes,
        "status": c.status,
        "created_at": _iso(c.created_at) or "",
        "updated_at": _iso(c.updated_at) or "",
    }


def _serialize_invoice(
    inv: Invoice, customer_name: str, paid_total: Decimal
) -> dict:
    total = to_decimal_money(inv.total)
    paid = min(total, to_decimal_money(paid_total)) if inv.status != "Draft" else Decimal("0.00")
    outstanding = (
        Decimal("0.00") if inv.status == "Draft" else max(Decimal("0.00"), total - paid)
    )
    return {
        "id": inv.id,
        "workspace_id": inv.workspace_id,
        "customer_id": inv.customer_id,
        "customer_name": customer_name,
        "invoice_number": inv.invoice_number,
        "issue_date": inv.issue_date,
        "due_date": inv.due_date,
        "status": inv.status,
        "subtotal": float(to_decimal_money(inv.subtotal)),
        "tax_rate": float(to_decimal_money(inv.tax_rate)),
        "tax": float(to_decimal_money(inv.tax)),
        "discount": float(to_decimal_money(inv.discount)),
        "total": float(total),
        "paid_amount": float(paid),
        "outstanding_balance": float(outstanding),
        "notes": inv.notes,
        "line_items": [
            {
                "id": li.id,
                "description": li.description,
                "quantity": float(li.quantity),
                "unit_price": float(li.unit_price),
                "line_total": float(li.line_total),
            }
            for li in inv.line_items
        ],
        "created_at": _iso(inv.created_at) or "",
        "updated_at": _iso(inv.updated_at) or "",
    }


def _serialize_payment(
    pay: Payment, invoice_number: str, customer_name: str
) -> dict:
    return {
        "id": pay.id,
        "workspace_id": pay.workspace_id,
        "invoice_id": pay.invoice_id,
        "invoice_number": invoice_number,
        "customer_id": pay.customer_id,
        "customer_name": customer_name,
        "payment_number": pay.payment_number,
        "amount": float(to_decimal_money(pay.amount)),
        "payment_date": pay.payment_date,
        "payment_method": pay.payment_method,
        "status": pay.status,
        "reference": pay.reference,
        "notes": pay.notes,
        "created_at": _iso(pay.created_at) or "",
        "updated_at": _iso(pay.updated_at) or "",
    }


def _serialize_meeting(m: Meeting, customer_name: str) -> dict:
    return {
        "id": m.id,
        "workspace_id": m.workspace_id,
        "customer_id": m.customer_id,
        "customer_name": customer_name,
        "title": m.title,
        "description": m.description,
        "meeting_date": m.meeting_date,
        "start_time": m.start_time,
        "end_time": m.end_time,
        "location": m.location,
        "platform": m.platform,
        "meeting_type": m.meeting_type,
        "meeting_link": m.meeting_link,
        "status": m.status,
        "created_at": _iso(m.created_at) or "",
        "updated_at": _iso(m.updated_at) or "",
    }


def _serialize_task(t: Task, customer_name: str) -> dict:
    return {
        "id": t.id,
        "workspace_id": t.workspace_id,
        "customer_id": t.customer_id,
        "customer_name": customer_name,
        "title": t.title,
        "description": t.description,
        "assignee": t.assignee,
        "due_date": t.due_date,
        "priority": t.priority,
        "status": t.status,
        "source": t.source,
        "completed_at": _iso(t.completed_at),
        "created_at": _iso(t.created_at) or "",
        "updated_at": _iso(t.updated_at) or "",
    }


class BusinessService:
    """
    Workspace-isolated CRUD & financial rules service for BuzzFlow's 5 core modules.
    Every query strictly filters by the server-verified `workspace_id`.
    """

    def __init__(self, db: BusinessDatabase, event_dispatcher: Any | None = None) -> None:
        self.db = db
        self._event_dispatcher = event_dispatcher

    def _emit_event(
        self,
        *,
        event_type: str,
        workspace_id: str,
        actor_user_id: str | None = None,
        payload: dict[str, Any] | None = None,
    ) -> None:
        """Emit an internal event safely AFTER commit; never fails CRUD calls."""
        if self._event_dispatcher is None:
            return
        try:
            self._event_dispatcher.emit(
                event_type=event_type,
                workspace_id=workspace_id,
                actor_user_id=actor_user_id,
                payload=payload or {},
            )
        except Exception:
            pass

    def _require_customer(
        self, session: Session, workspace_id: str, customer_id: str
    ) -> Customer:
        customer = session.scalar(
            select(Customer).where(
                Customer.id == customer_id, Customer.workspace_id == workspace_id
            )
        )
        if customer is None:
            raise BusinessRuleError("Customer not found in this workspace.", 404)
        return customer

    def _require_invoice(
        self,
        session: Session,
        workspace_id: str,
        invoice_id: str,
        *,
        for_update: bool = False,
        with_items: bool = False,
    ) -> Invoice:
        stmt = select(Invoice).where(
            Invoice.id == invoice_id, Invoice.workspace_id == workspace_id
        )
        if with_items:
            stmt = stmt.options(selectinload(Invoice.line_items))
        if for_update and not self.db.is_sqlite:
            stmt = stmt.with_for_update()
        invoice = session.scalar(stmt)
        if invoice is None:
            raise BusinessRuleError("Invoice not found in this workspace.", 404)
        return invoice

    def _paid_total_for_invoice(
        self,
        session: Session,
        workspace_id: str,
        invoice_id: str,
        *,
        exclude_payment_id: str | None = None,
    ) -> Decimal:
        stmt = select(func.coalesce(func.sum(Payment.amount), 0)).where(
            Payment.workspace_id == workspace_id,
            Payment.invoice_id == invoice_id,
            Payment.status == "Paid",
        )
        if exclude_payment_id is not None:
            stmt = stmt.where(Payment.id != exclude_payment_id)
        raw = session.scalar(stmt)
        return to_decimal_money(raw or 0)

    def _paid_totals_map(
        self, session: Session, workspace_id: str, invoice_ids: list[str]
    ) -> dict[str, Decimal]:
        if not invoice_ids:
            return {}
        rows = session.execute(
            select(Payment.invoice_id, func.coalesce(func.sum(Payment.amount), 0))
            .where(
                Payment.workspace_id == workspace_id,
                Payment.invoice_id.in_(invoice_ids),
                Payment.status == "Paid",
            )
            .group_by(Payment.invoice_id)
        ).all()
        return {inv_id: to_decimal_money(total) for inv_id, total in rows}

    def _reconcile_invoice_status(
        self, session: Session, workspace_id: str, invoice: Invoice
    ) -> Decimal:
        paid_total = self._paid_total_for_invoice(session, workspace_id, invoice.id)
        if invoice.status != "Draft":
            base_status = "Partially Paid" if paid_total > Decimal("0.00") else "Pending"
            invoice.status = derive_invoice_status(
                current_status=base_status,
                total=to_decimal_money(invoice.total),
                paid_total=paid_total,
                due_date=invoice.due_date,
            )
            invoice.updated_at = utc_now()
        return paid_total

    # ------------------------------------------------------------------
    # Customers
    # ------------------------------------------------------------------

    def list_customers(
        self,
        workspace_id: str,
        *,
        search: str | None = None,
        status: str | None = None,
        sort: str = "created_desc",
        page: int = 1,
        page_size: int = 50,
    ) -> dict:
        with self.db.session() as session:
            base = select(Customer).where(Customer.workspace_id == workspace_id)
            if status:
                base = base.where(Customer.status == status)
            if search and search.strip():
                term = f"%{search.strip().lower()}%"
                base = base.where(
                    or_(
                        func.lower(Customer.name).like(term),
                        func.lower(Customer.email).like(term),
                        func.lower(Customer.company).like(term),
                    )
                )

            total = session.scalar(
                select(func.count()).select_from(base.subquery())
            ) or 0

            order_col = {
                "name_asc": Customer.name.asc(),
                "name_desc": Customer.name.desc(),
                "created_asc": Customer.created_at.asc(),
                "created_desc": Customer.created_at.desc(),
            }.get(sort, Customer.created_at.desc())

            rows = session.scalars(
                base.order_by(order_col)
                .offset((page - 1) * page_size)
                .limit(page_size)
            ).all()
            return {
                "items": [_serialize_customer(c) for c in rows],
                "total": total,
                "page": page,
                "page_size": page_size,
            }

    def get_customer(self, workspace_id: str, customer_id: str) -> dict:
        with self.db.session() as session:
            return _serialize_customer(
                self._require_customer(session, workspace_id, customer_id)
            )

    def create_customer(
        self, workspace_id: str, user_id: str, payload: CustomerCreate
    ) -> dict:
        now = utc_now()
        with self.db.session() as session:
            dup = session.scalar(
                select(Customer.id).where(
                    Customer.workspace_id == workspace_id,
                    Customer.email == payload.email,
                )
            )
            if dup is not None:
                raise BusinessRuleError(
                    "A customer with this email already exists in this workspace.", 409
                )
            customer = Customer(
                id=str(uuid.uuid4()),
                workspace_id=workspace_id,
                created_by_user_id=user_id,
                name=payload.name,
                email=normalize_email(payload.email),
                phone=payload.phone.strip(),
                company=payload.company.strip(),
                address=payload.address.strip(),
                notes=payload.notes.strip(),
                status=payload.status,
                created_at=now,
                updated_at=now,
            )
            session.add(customer)
            try:
                session.commit()
            except IntegrityError as exc:
                session.rollback()
                raise BusinessRuleError(
                    "A customer with this email already exists in this workspace.", 409
                ) from exc
            session.refresh(customer)
            result = _serialize_customer(customer)
        self._emit_event(
            event_type="customer.created",
            workspace_id=workspace_id,
            actor_user_id=user_id,
            payload={"entity_id": result["id"], "label": result["name"]},
        )
        return result

    def update_customer(
        self,
        workspace_id: str,
        customer_id: str,
        payload: CustomerUpdate,
        actor_user_id: str | None = None,
    ) -> dict:
        with self.db.session() as session:
            customer = self._require_customer(session, workspace_id, customer_id)
            data = payload.model_dump(exclude_unset=True)
            if "email" in data and data["email"] is not None:
                normalized = normalize_email(data["email"])
                dup = session.scalar(
                    select(Customer.id).where(
                        Customer.workspace_id == workspace_id,
                        Customer.email == normalized,
                        Customer.id != customer_id,
                    )
                )
                if dup is not None:
                    raise BusinessRuleError(
                        "Another customer with this email already exists in this workspace.",
                        409,
                    )
                customer.email = normalized
            for field in ("name", "phone", "company", "address", "notes", "status"):
                if field in data and data[field] is not None:
                    value = data[field]
                    setattr(customer, field, value.strip() if isinstance(value, str) else value)
            customer.updated_at = utc_now()
            try:
                session.commit()
            except IntegrityError as exc:
                session.rollback()
                raise BusinessRuleError(
                    "Another customer with this email already exists in this workspace.",
                    409,
                ) from exc
            session.refresh(customer)
            result = _serialize_customer(customer)
        self._emit_event(
            event_type="customer.updated",
            workspace_id=workspace_id,
            actor_user_id=actor_user_id,
            payload={"entity_id": result["id"], "label": result["name"]},
        )
        return result

    def delete_customer(self, workspace_id: str, customer_id: str) -> None:
        with self.db.session() as session:
            customer = self._require_customer(session, workspace_id, customer_id)
            inv_cnt = session.scalar(
                select(func.count(Invoice.id)).where(
                    Invoice.workspace_id == workspace_id, Invoice.customer_id == customer_id
                )
            ) or 0
            pay_cnt = session.scalar(
                select(func.count(Payment.id)).where(
                    Payment.workspace_id == workspace_id, Payment.customer_id == customer_id
                )
            ) or 0
            mtg_cnt = session.scalar(
                select(func.count(Meeting.id)).where(
                    Meeting.workspace_id == workspace_id, Meeting.customer_id == customer_id
                )
            ) or 0
            tsk_cnt = session.scalar(
                select(func.count(Task.id)).where(
                    Task.workspace_id == workspace_id, Task.customer_id == customer_id
                )
            ) or 0
            parts: list[str] = []
            if inv_cnt:
                parts.append(f"{inv_cnt} invoice{'s' if inv_cnt != 1 else ''}")
            if pay_cnt:
                parts.append(f"{pay_cnt} payment{'s' if pay_cnt != 1 else ''}")
            if mtg_cnt:
                parts.append(f"{mtg_cnt} meeting{'s' if mtg_cnt != 1 else ''}")
            if tsk_cnt:
                parts.append(f"{tsk_cnt} task{'s' if tsk_cnt != 1 else ''}")
            if parts:
                raise BusinessRuleError(
                    f"Cannot delete this customer because they are linked to {', '.join(parts)}. Remove or reassign those records first.",
                    409,
                )
            session.delete(customer)
            session.commit()

    # ------------------------------------------------------------------
    # Invoices
    # ------------------------------------------------------------------

    def list_invoices(
        self,
        workspace_id: str,
        *,
        customer_id: str | None = None,
        status: str | None = None,
        date_from: str | None = None,
        date_to: str | None = None,
        search: str | None = None,
        page: int = 1,
        page_size: int = 50,
    ) -> dict:
        with self.db.session() as session:
            base = select(Invoice).where(Invoice.workspace_id == workspace_id)
            if customer_id:
                base = base.where(Invoice.customer_id == customer_id)
            if status:
                base = base.where(Invoice.status == status)
            if date_from:
                base = base.where(Invoice.issue_date >= validate_iso_date(date_from, "date_from"))
            if date_to:
                base = base.where(Invoice.issue_date <= validate_iso_date(date_to, "date_to"))
            if search and search.strip():
                term = f"%{search.strip().lower()}%"
                base = base.join(Customer, Customer.id == Invoice.customer_id).where(
                    or_(
                        func.lower(Invoice.invoice_number).like(term),
                        func.lower(Customer.name).like(term),
                    )
                )

            total = session.scalar(
                select(func.count()).select_from(base.subquery())
            ) or 0

            invoices = session.scalars(
                base.options(selectinload(Invoice.line_items))
                .order_by(Invoice.created_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            ).all()

            cust_ids = list({i.customer_id for i in invoices})
            cust_names = (
                dict(
                    session.execute(
                        select(Customer.id, Customer.name).where(
                            Customer.workspace_id == workspace_id,
                            Customer.id.in_(cust_ids),
                        )
                    ).all()
                )
                if cust_ids
                else {}
            )
            paid_map = self._paid_totals_map(
                session, workspace_id, [i.id for i in invoices]
            )
            return {
                "items": [
                    _serialize_invoice(
                        inv,
                        cust_names.get(inv.customer_id, ""),
                        paid_map.get(inv.id, Decimal("0.00")),
                    )
                    for inv in invoices
                ],
                "total": total,
                "page": page,
                "page_size": page_size,
            }

    def get_invoice(self, workspace_id: str, invoice_id: str) -> dict:
        with self.db.session() as session:
            inv = self._require_invoice(
                session, workspace_id, invoice_id, with_items=True
            )
            customer = self._require_customer(session, workspace_id, inv.customer_id)
            paid = self._paid_total_for_invoice(session, workspace_id, inv.id)
            return _serialize_invoice(inv, customer.name, paid)

    def create_invoice(
        self, workspace_id: str, user_id: str, payload: InvoiceCreate
    ) -> dict:
        issue_date = validate_iso_date(payload.issue_date, "issue_date")
        due_date = validate_iso_date(payload.due_date, "due_date")
        if due_date < issue_date:
            raise BusinessRuleError("Due date cannot be earlier than issue date.", 400)

        subtotal, tax_rate, tax, discount, total = compute_invoice_totals_decimal(
            line_items=[(item.quantity, item.unit_price) for item in payload.line_items],
            tax_rate=payload.tax_rate,
            discount=payload.discount,
        )

        now = utc_now()
        with self.db.session() as session:
            customer = self._require_customer(session, workspace_id, payload.customer_id)
            if payload.invoice_number and payload.invoice_number.strip():
                inv_no = payload.invoice_number.strip().upper()
            else:
                existing_numbers = session.scalars(
                    select(Invoice.invoice_number).where(
                        Invoice.workspace_id == workspace_id
                    )
                ).all()
                inv_no = next_sequential_code(existing_numbers, "INV")

            dup = session.scalar(
                select(Invoice.id).where(
                    Invoice.workspace_id == workspace_id,
                    Invoice.invoice_number == inv_no,
                )
            )
            if dup is not None:
                raise BusinessRuleError(
                    f"Invoice number {inv_no} already exists in this workspace.", 409
                )

            initial_status = derive_invoice_status(
                current_status=payload.status,
                total=total,
                paid_total=Decimal("0.00"),
                due_date=due_date,
            )
            invoice = Invoice(
                id=str(uuid.uuid4()),
                workspace_id=workspace_id,
                customer_id=customer.id,
                created_by_user_id=user_id,
                invoice_number=inv_no,
                issue_date=issue_date,
                due_date=due_date,
                status=initial_status,
                subtotal=subtotal,
                tax_rate=tax_rate,
                tax=tax,
                discount=discount,
                total=total,
                notes=payload.notes.strip(),
                created_at=now,
                updated_at=now,
            )
            for idx, item in enumerate(payload.line_items):
                qty = to_decimal_money(item.quantity)
                price = to_decimal_money(item.unit_price)
                line_total = (qty * price).quantize(CENT)
                invoice.line_items.append(
                    InvoiceLineItem(
                        id=str(uuid.uuid4()),
                        sort_order=idx,
                        description=item.description.strip(),
                        quantity=qty,
                        unit_price=price,
                        line_total=line_total,
                    )
                )
            session.add(invoice)
            try:
                session.commit()
            except IntegrityError as exc:
                session.rollback()
                raise BusinessRuleError(
                    f"Invoice number {inv_no} already exists in this workspace.", 409
                ) from exc
            session.refresh(invoice)
            result = _serialize_invoice(invoice, customer.name, Decimal("0.00"))
        self._emit_event(
            event_type="invoice.created",
            workspace_id=workspace_id,
            actor_user_id=user_id,
            payload={
                "entity_id": result["id"],
                "label": result["invoice_number"],
                "secondary": result["customer_name"],
                "amount": result["total"],
            },
        )
        return result

    def update_invoice(
        self,
        workspace_id: str,
        invoice_id: str,
        payload: InvoiceUpdate,
        actor_user_id: str | None = None,
    ) -> dict:
        with self.db.session() as session:
            inv = self._require_invoice(
                session, workspace_id, invoice_id, for_update=True, with_items=True
            )
            prev_status = inv.status
            data = payload.model_dump(exclude_unset=True)

            customer = self._require_customer(
                session, workspace_id, data.get("customer_id") or inv.customer_id
            )
            if "customer_id" in data and data["customer_id"] is not None:
                inv.customer_id = customer.id

            if "invoice_number" in data and data["invoice_number"]:
                new_no = data["invoice_number"].strip().upper()
                dup = session.scalar(
                    select(Invoice.id).where(
                        Invoice.workspace_id == workspace_id,
                        Invoice.invoice_number == new_no,
                        Invoice.id != invoice_id,
                    )
                )
                if dup is not None:
                    raise BusinessRuleError(
                        f"Invoice number {new_no} already exists in this workspace.", 409
                    )
                inv.invoice_number = new_no

            new_issue = (
                validate_iso_date(data["issue_date"], "issue_date")
                if "issue_date" in data and data["issue_date"] is not None
                else inv.issue_date
            )
            new_due = (
                validate_iso_date(data["due_date"], "due_date")
                if "due_date" in data and data["due_date"] is not None
                else inv.due_date
            )
            if new_due < new_issue:
                raise BusinessRuleError("Due date cannot be earlier than issue date.", 400)
            inv.issue_date = new_issue
            inv.due_date = new_due

            if "notes" in data and data["notes"] is not None:
                inv.notes = data["notes"].strip()

            recompute_totals = (
                ("line_items" in data and data["line_items"] is not None)
                or ("tax_rate" in data and data["tax_rate"] is not None)
                or ("discount" in data and data["discount"] is not None)
            )
            if recompute_totals:
                if "line_items" in data and data["line_items"] is not None:
                    item_tuples = [
                        (i.quantity, i.unit_price) for i in payload.line_items or []
                    ]
                    new_items_src = payload.line_items or []
                else:
                    item_tuples = [(li.quantity, li.unit_price) for li in inv.line_items]
                    new_items_src = None
                tax_rate_in = (
                    payload.tax_rate if payload.tax_rate is not None else inv.tax_rate
                )
                discount_in = (
                    payload.discount if payload.discount is not None else inv.discount
                )
                subtotal, tax_rate, tax, discount, total = compute_invoice_totals_decimal(
                    line_items=item_tuples,
                    tax_rate=tax_rate_in,
                    discount=discount_in,
                )
                paid_total = self._paid_total_for_invoice(session, workspace_id, inv.id)
                if total < paid_total:
                    raise BusinessRuleError(
                        f"Invoice total (₹{total}) cannot be less than payments already collected (₹{paid_total}).",
                        400,
                    )
                inv.subtotal = subtotal
                inv.tax_rate = tax_rate
                inv.tax = tax
                inv.discount = discount
                inv.total = total
                if new_items_src is not None:
                    inv.line_items.clear()
                    session.flush()
                    for idx, item in enumerate(new_items_src):
                        qty = to_decimal_money(item.quantity)
                        price = to_decimal_money(item.unit_price)
                        inv.line_items.append(
                            InvoiceLineItem(
                                id=str(uuid.uuid4()),
                                sort_order=idx,
                                description=item.description.strip(),
                                quantity=qty,
                                unit_price=price,
                                line_total=(qty * price).quantize(CENT),
                            )
                        )

            paid_total = self._paid_total_for_invoice(session, workspace_id, inv.id)
            if data.get("status") == "Draft":
                if paid_total > Decimal("0.00"):
                    raise BusinessRuleError(
                        "Cannot revert an invoice with recorded payments back to Draft.",
                        409,
                    )
                inv.status = "Draft"
            else:
                requested = data.get("status") or inv.status
                inv.status = derive_invoice_status(
                    current_status=requested,
                    total=to_decimal_money(inv.total),
                    paid_total=paid_total,
                    due_date=inv.due_date,
                )

            inv.updated_at = utc_now()
            # Keep linked payments' customer_id aligned if invoice moved customer
            if "customer_id" in data and data["customer_id"] is not None:
                linked_payments = session.scalars(
                    select(Payment).where(
                        Payment.workspace_id == workspace_id,
                        Payment.invoice_id == inv.id,
                    )
                ).all()
                for pay in linked_payments:
                    pay.customer_id = customer.id
                    pay.updated_at = inv.updated_at

            session.commit()
            session.refresh(inv)
            result = _serialize_invoice(inv, customer.name, paid_total)
        self._emit_event(
            event_type="invoice.updated",
            workspace_id=workspace_id,
            actor_user_id=actor_user_id,
            payload={
                "entity_id": result["id"],
                "label": result["invoice_number"],
                "secondary": result["customer_name"],
                "status": result["status"],
            },
        )
        if prev_status != "Paid" and result["status"] == "Paid":
            self._emit_event(
                event_type="invoice.paid",
                workspace_id=workspace_id,
                actor_user_id=actor_user_id,
                payload={
                    "entity_id": result["id"],
                    "label": result["invoice_number"],
                    "secondary": result["customer_name"],
                    "amount": result["total"],
                },
            )
        return result

    def delete_invoice(self, workspace_id: str, invoice_id: str) -> None:
        with self.db.session() as session:
            inv = self._require_invoice(session, workspace_id, invoice_id)
            pay_cnt = session.scalar(
                select(func.count(Payment.id)).where(
                    Payment.workspace_id == workspace_id, Payment.invoice_id == invoice_id
                )
            ) or 0
            if pay_cnt > 0:
                raise BusinessRuleError(
                    f"Cannot delete {inv.invoice_number} because {pay_cnt} payment record{'s' if pay_cnt != 1 else ''} reference{'s' if pay_cnt == 1 else ''} it. Delete or reassign the payment{'s' if pay_cnt != 1 else ''} first.",
                    409,
                )
            session.delete(inv)
            session.commit()

    # ------------------------------------------------------------------
    # Payments
    # ------------------------------------------------------------------

    def list_payments(
        self,
        workspace_id: str,
        *,
        invoice_id: str | None = None,
        customer_id: str | None = None,
        status: str | None = None,
        date_from: str | None = None,
        date_to: str | None = None,
        page: int = 1,
        page_size: int = 50,
    ) -> dict:
        with self.db.session() as session:
            base = select(Payment).where(Payment.workspace_id == workspace_id)
            if invoice_id:
                base = base.where(Payment.invoice_id == invoice_id)
            if customer_id:
                base = base.where(Payment.customer_id == customer_id)
            if status:
                base = base.where(Payment.status == status)
            if date_from:
                base = base.where(Payment.payment_date >= validate_iso_date(date_from, "date_from"))
            if date_to:
                base = base.where(Payment.payment_date <= validate_iso_date(date_to, "date_to"))

            total = session.scalar(
                select(func.count()).select_from(base.subquery())
            ) or 0

            payments = session.scalars(
                base.order_by(Payment.created_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            ).all()

            inv_ids = list({p.invoice_id for p in payments})
            cust_ids = list({p.customer_id for p in payments})
            inv_numbers = (
                dict(
                    session.execute(
                        select(Invoice.id, Invoice.invoice_number).where(
                            Invoice.workspace_id == workspace_id,
                            Invoice.id.in_(inv_ids),
                        )
                    ).all()
                )
                if inv_ids
                else {}
            )
            cust_names = (
                dict(
                    session.execute(
                        select(Customer.id, Customer.name).where(
                            Customer.workspace_id == workspace_id,
                            Customer.id.in_(cust_ids),
                        )
                    ).all()
                )
                if cust_ids
                else {}
            )
            return {
                "items": [
                    _serialize_payment(
                        p,
                        inv_numbers.get(p.invoice_id, ""),
                        cust_names.get(p.customer_id, ""),
                    )
                    for p in payments
                ],
                "total": total,
                "page": page,
                "page_size": page_size,
            }

    def get_payment(self, workspace_id: str, payment_id: str) -> dict:
        with self.db.session() as session:
            pay = session.scalar(
                select(Payment).where(
                    Payment.id == payment_id, Payment.workspace_id == workspace_id
                )
            )
            if pay is None:
                raise BusinessRuleError("Payment not found in this workspace.", 404)
            inv = self._require_invoice(session, workspace_id, pay.invoice_id)
            cust = self._require_customer(session, workspace_id, pay.customer_id)
            return _serialize_payment(pay, inv.invoice_number, cust.name)

    def create_payment(
        self, workspace_id: str, user_id: str, payload: PaymentCreate
    ) -> dict:
        payment_date = validate_iso_date(payload.payment_date, "payment_date")
        amount = to_decimal_money(payload.amount)
        if amount <= Decimal("0.00"):
            raise BusinessRuleError("Payment amount must be greater than zero.", 400)

        now = utc_now()
        with self.db.session() as session:
            invoice = self._require_invoice(
                session, workspace_id, payload.invoice_id, for_update=True
            )
            prev_inv_status = invoice.status
            if invoice.status == "Draft":
                raise BusinessRuleError(
                    "Cannot record a payment against a Draft invoice. Issue the invoice first.",
                    400,
                )
            customer = self._require_customer(session, workspace_id, invoice.customer_id)
            paid_so_far = self._paid_total_for_invoice(session, workspace_id, invoice.id)
            invoice_total = to_decimal_money(invoice.total)
            remaining = max(Decimal("0.00"), invoice_total - paid_so_far)

            if payload.status == "Paid" and amount > remaining:
                raise BusinessRuleError(
                    f"Payment exceeds the remaining balance of ₹{remaining}.",
                    400,
                )
            if payload.status == "Pending" and amount > invoice_total:
                raise BusinessRuleError(
                    f"Payment amount cannot exceed the invoice total of ₹{invoice_total}.",
                    400,
                )

            existing_numbers = session.scalars(
                select(Payment.payment_number).where(
                    Payment.workspace_id == workspace_id
                )
            ).all()
            pay_no = next_sequential_code(existing_numbers, "PAY")

            payment = Payment(
                id=str(uuid.uuid4()),
                workspace_id=workspace_id,
                invoice_id=invoice.id,
                customer_id=customer.id,
                created_by_user_id=user_id,
                payment_number=pay_no,
                amount=amount,
                payment_date=payment_date,
                payment_method=payload.payment_method,
                status=payload.status,
                reference=payload.reference.strip(),
                notes=payload.notes.strip(),
                created_at=now,
                updated_at=now,
            )
            session.add(payment)
            session.flush()
            self._reconcile_invoice_status(session, workspace_id, invoice)
            new_inv_status = invoice.status
            session.commit()
            session.refresh(payment)
            result = _serialize_payment(payment, invoice.invoice_number, customer.name)
        if result["status"] == "Paid":
            self._emit_event(
                event_type="payment.received",
                workspace_id=workspace_id,
                actor_user_id=user_id,
                payload={
                    "entity_id": result["id"],
                    "label": result["invoice_number"],
                    "secondary": result["customer_name"],
                    "amount": result["amount"],
                },
            )
        if prev_inv_status != "Paid" and new_inv_status == "Paid":
            self._emit_event(
                event_type="invoice.paid",
                workspace_id=workspace_id,
                actor_user_id=user_id,
                payload={
                    "entity_id": result["invoice_id"],
                    "label": result["invoice_number"],
                    "secondary": result["customer_name"],
                },
            )
        return result

    def update_payment(
        self,
        workspace_id: str,
        payment_id: str,
        payload: PaymentUpdate,
        actor_user_id: str | None = None,
    ) -> dict:
        with self.db.session() as session:
            payment = session.scalar(
                select(Payment).where(
                    Payment.id == payment_id, Payment.workspace_id == workspace_id
                )
            )
            if payment is None:
                raise BusinessRuleError("Payment not found in this workspace.", 404)

            data = payload.model_dump(exclude_unset=True)
            prev_invoice_id = payment.invoice_id
            target_invoice_id = data.get("invoice_id") or payment.invoice_id
            target_invoice = self._require_invoice(
                session, workspace_id, target_invoice_id, for_update=True
            )
            if target_invoice.status == "Draft":
                raise BusinessRuleError(
                    "Cannot assign a payment to a Draft invoice. Issue the invoice first.",
                    400,
                )

            new_amount = (
                to_decimal_money(data["amount"])
                if "amount" in data and data["amount"] is not None
                else to_decimal_money(payment.amount)
            )
            if new_amount <= Decimal("0.00"):
                raise BusinessRuleError("Payment amount must be greater than zero.", 400)

            new_status = data.get("status") or payment.status
            paid_excl = self._paid_total_for_invoice(
                session, workspace_id, target_invoice.id, exclude_payment_id=payment.id
            )
            invoice_total = to_decimal_money(target_invoice.total)
            remaining = max(Decimal("0.00"), invoice_total - paid_excl)

            prev_status = payment.status
            prev_inv_status = target_invoice.status
            if new_status == "Paid" and new_amount > remaining:
                raise BusinessRuleError(
                    f"Payment exceeds the remaining balance of ₹{remaining}.",
                    400,
                )
            if new_status == "Pending" and new_amount > invoice_total:
                raise BusinessRuleError(
                    f"Payment amount cannot exceed the invoice total of ₹{invoice_total}.",
                    400,
                )

            if "payment_date" in data and data["payment_date"] is not None:
                payment.payment_date = validate_iso_date(
                    data["payment_date"], "payment_date"
                )
            if "payment_method" in data and data["payment_method"] is not None:
                payment.payment_method = data["payment_method"]
            if "reference" in data and data["reference"] is not None:
                payment.reference = data["reference"].strip()
            if "notes" in data and data["notes"] is not None:
                payment.notes = data["notes"].strip()

            payment.invoice_id = target_invoice.id
            payment.customer_id = target_invoice.customer_id
            payment.amount = new_amount
            payment.status = new_status
            payment.updated_at = utc_now()

            session.flush()
            self._reconcile_invoice_status(session, workspace_id, target_invoice)
            if prev_invoice_id != target_invoice.id:
                prev_invoice = self._require_invoice(
                    session, workspace_id, prev_invoice_id, for_update=True
                )
                self._reconcile_invoice_status(session, workspace_id, prev_invoice)

            customer = self._require_customer(
                session, workspace_id, target_invoice.customer_id
            )
            new_inv_status = target_invoice.status
            session.commit()
            session.refresh(payment)
            result = _serialize_payment(
                payment, target_invoice.invoice_number, customer.name
            )
        if prev_status != "Paid" and result["status"] == "Paid":
            self._emit_event(
                event_type="payment.received",
                workspace_id=workspace_id,
                actor_user_id=actor_user_id,
                payload={
                    "entity_id": result["id"],
                    "label": result["invoice_number"],
                    "secondary": result["customer_name"],
                    "amount": result["amount"],
                },
            )
        if prev_inv_status != "Paid" and new_inv_status == "Paid":
            self._emit_event(
                event_type="invoice.paid",
                workspace_id=workspace_id,
                actor_user_id=actor_user_id,
                payload={
                    "entity_id": result["invoice_id"],
                    "label": result["invoice_number"],
                    "secondary": result["customer_name"],
                },
            )
        return result

    def delete_payment(self, workspace_id: str, payment_id: str) -> None:
        with self.db.session() as session:
            payment = session.scalar(
                select(Payment).where(
                    Payment.id == payment_id, Payment.workspace_id == workspace_id
                )
            )
            if payment is None:
                raise BusinessRuleError("Payment not found in this workspace.", 404)
            invoice = self._require_invoice(
                session, workspace_id, payment.invoice_id, for_update=True
            )
            session.delete(payment)
            session.flush()
            self._reconcile_invoice_status(session, workspace_id, invoice)
            session.commit()

    # ------------------------------------------------------------------
    # Meetings
    # ------------------------------------------------------------------

    def list_meetings(
        self,
        workspace_id: str,
        *,
        customer_id: str | None = None,
        status: str | None = None,
        date_from: str | None = None,
        date_to: str | None = None,
        page: int = 1,
        page_size: int = 50,
    ) -> dict:
        with self.db.session() as session:
            base = select(Meeting).where(Meeting.workspace_id == workspace_id)
            if customer_id:
                base = base.where(Meeting.customer_id == customer_id)
            if status:
                base = base.where(Meeting.status == status)
            if date_from:
                base = base.where(Meeting.meeting_date >= validate_iso_date(date_from, "date_from"))
            if date_to:
                base = base.where(Meeting.meeting_date <= validate_iso_date(date_to, "date_to"))

            total = session.scalar(
                select(func.count()).select_from(base.subquery())
            ) or 0
            rows = session.scalars(
                base.order_by(Meeting.meeting_date.asc(), Meeting.start_time.asc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            ).all()

            cust_ids = [m.customer_id for m in rows if m.customer_id]
            cust_names = (
                dict(
                    session.execute(
                        select(Customer.id, Customer.name).where(
                            Customer.workspace_id == workspace_id,
                            Customer.id.in_(cust_ids),
                        )
                    ).all()
                )
                if cust_ids
                else {}
            )
            return {
                "items": [
                    _serialize_meeting(
                        m, cust_names.get(m.customer_id, "") if m.customer_id else ""
                    )
                    for m in rows
                ],
                "total": total,
                "page": page,
                "page_size": page_size,
            }

    def get_meeting(self, workspace_id: str, meeting_id: str) -> dict:
        with self.db.session() as session:
            m = session.scalar(
                select(Meeting).where(
                    Meeting.id == meeting_id, Meeting.workspace_id == workspace_id
                )
            )
            if m is None:
                raise BusinessRuleError("Meeting not found in this workspace.", 404)
            cust_name = (
                self._require_customer(session, workspace_id, m.customer_id).name
                if m.customer_id
                else ""
            )
            result = _serialize_meeting(m, cust_name)
        self._emit_event(
            event_type="meeting.updated",
            workspace_id=workspace_id,
            actor_user_id=actor_user_id,
            payload={
                "entity_id": result["id"],
                "label": result["title"],
                "status": result["status"],
            },
        )
        return result

    def create_meeting(
        self, workspace_id: str, user_id: str, payload: MeetingCreate
    ) -> dict:
        meeting_date = validate_iso_date(payload.meeting_date, "meeting_date")
        validate_meeting_time_range(payload.start_time, payload.end_time)
        now = utc_now()
        with self.db.session() as session:
            cust_name = ""
            cust_id: str | None = None
            if payload.customer_id:
                cust = self._require_customer(session, workspace_id, payload.customer_id)
                cust_id = cust.id
                cust_name = cust.name
            m = Meeting(
                id=str(uuid.uuid4()),
                workspace_id=workspace_id,
                customer_id=cust_id,
                created_by_user_id=user_id,
                title=payload.title.strip(),
                description=payload.description.strip(),
                meeting_date=meeting_date,
                start_time=payload.start_time.strip(),
                end_time=payload.end_time.strip(),
                location=payload.location.strip(),
                platform=payload.platform,
                meeting_type=payload.meeting_type,
                meeting_link=payload.meeting_link.strip(),
                status=payload.status,
                created_at=now,
                updated_at=now,
            )
            session.add(m)
            session.commit()
            session.refresh(m)
            result = _serialize_meeting(m, cust_name)
        self._emit_event(
            event_type="meeting.created",
            workspace_id=workspace_id,
            actor_user_id=user_id,
            payload={
                "entity_id": result["id"],
                "label": result["title"],
                "secondary": f"{result['meeting_date']} {result['start_time']}",
            },
        )
        return result

    def update_meeting(
        self,
        workspace_id: str,
        meeting_id: str,
        payload: MeetingUpdate,
        actor_user_id: str | None = None,
    ) -> dict:
        with self.db.session() as session:
            m = session.scalar(
                select(Meeting).where(
                    Meeting.id == meeting_id, Meeting.workspace_id == workspace_id
                )
            )
            if m is None:
                raise BusinessRuleError("Meeting not found in this workspace.", 404)
            data = payload.model_dump(exclude_unset=True)

            if "customer_id" in data:
                if data["customer_id"]:
                    cust = self._require_customer(
                        session, workspace_id, data["customer_id"]
                    )
                    m.customer_id = cust.id
                else:
                    m.customer_id = None

            if "meeting_date" in data and data["meeting_date"] is not None:
                m.meeting_date = validate_iso_date(data["meeting_date"], "meeting_date")

            new_start = data.get("start_time") or m.start_time
            new_end = data.get("end_time") or m.end_time
            if "start_time" in data or "end_time" in data:
                validate_meeting_time_range(new_start, new_end)
                m.start_time = new_start.strip()
                m.end_time = new_end.strip()

            for field in (
                "title",
                "description",
                "location",
                "platform",
                "meeting_type",
                "meeting_link",
                "status",
            ):
                if field in data and data[field] is not None:
                    value = data[field]
                    setattr(m, field, value.strip() if isinstance(value, str) else value)

            m.updated_at = utc_now()
            session.commit()
            session.refresh(m)
            cust_name = (
                self._require_customer(session, workspace_id, m.customer_id).name
                if m.customer_id
                else ""
            )
            result = _serialize_meeting(m, cust_name)
        self._emit_event(
            event_type="meeting.updated",
            workspace_id=workspace_id,
            actor_user_id=actor_user_id,
            payload={
                "entity_id": result["id"],
                "label": result["title"],
                "status": result["status"],
            },
        )
        return result

    def delete_meeting(self, workspace_id: str, meeting_id: str) -> None:
        with self.db.session() as session:
            m = session.scalar(
                select(Meeting).where(
                    Meeting.id == meeting_id, Meeting.workspace_id == workspace_id
                )
            )
            if m is None:
                raise BusinessRuleError("Meeting not found in this workspace.", 404)
            session.delete(m)
            session.commit()

    # ------------------------------------------------------------------
    # Tasks
    # ------------------------------------------------------------------

    def list_tasks(
        self,
        workspace_id: str,
        *,
        customer_id: str | None = None,
        status: str | None = None,
        priority: str | None = None,
        due_from: str | None = None,
        due_to: str | None = None,
        page: int = 1,
        page_size: int = 50,
    ) -> dict:
        with self.db.session() as session:
            base = select(Task).where(Task.workspace_id == workspace_id)
            if customer_id:
                base = base.where(Task.customer_id == customer_id)
            if status:
                base = base.where(Task.status == status)
            if priority:
                base = base.where(Task.priority == priority)
            if due_from:
                base = base.where(Task.due_date >= validate_iso_date(due_from, "due_from"))
            if due_to:
                base = base.where(Task.due_date != "", Task.due_date <= validate_iso_date(due_to, "due_to"))

            total = session.scalar(
                select(func.count()).select_from(base.subquery())
            ) or 0
            rows = session.scalars(
                base.order_by(Task.created_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            ).all()

            cust_ids = [t.customer_id for t in rows if t.customer_id]
            cust_names = (
                dict(
                    session.execute(
                        select(Customer.id, Customer.name).where(
                            Customer.workspace_id == workspace_id,
                            Customer.id.in_(cust_ids),
                        )
                    ).all()
                )
                if cust_ids
                else {}
            )
            return {
                "items": [
                    _serialize_task(
                        t, cust_names.get(t.customer_id, "") if t.customer_id else ""
                    )
                    for t in rows
                ],
                "total": total,
                "page": page,
                "page_size": page_size,
            }

    def get_task(self, workspace_id: str, task_id: str) -> dict:
        with self.db.session() as session:
            t = session.scalar(
                select(Task).where(Task.id == task_id, Task.workspace_id == workspace_id)
            )
            if t is None:
                raise BusinessRuleError("Task not found in this workspace.", 404)
            cust_name = (
                self._require_customer(session, workspace_id, t.customer_id).name
                if t.customer_id
                else ""
            )
            return _serialize_task(t, cust_name)

    def create_task(
        self, workspace_id: str, user_id: str, payload: TaskCreate
    ) -> dict:
        due_date = (
            validate_iso_date(payload.due_date, "due_date")
            if payload.due_date and payload.due_date.strip()
            else ""
        )
        now = utc_now()
        with self.db.session() as session:
            cust_name = ""
            cust_id: str | None = None
            if payload.customer_id:
                cust = self._require_customer(session, workspace_id, payload.customer_id)
                cust_id = cust.id
                cust_name = cust.name
            t = Task(
                id=str(uuid.uuid4()),
                workspace_id=workspace_id,
                customer_id=cust_id,
                created_by_user_id=user_id,
                title=payload.title.strip(),
                description=payload.description.strip(),
                assignee=payload.assignee.strip() or "You",
                due_date=due_date,
                priority=payload.priority,
                status=payload.status,
                source=payload.source,
                completed_at=now if payload.status == "Completed" else None,
                created_at=now,
                updated_at=now,
            )
            session.add(t)
            session.commit()
            session.refresh(t)
            result = _serialize_task(t, cust_name)
        self._emit_event(
            event_type="task.created",
            workspace_id=workspace_id,
            actor_user_id=user_id,
            payload={"entity_id": result["id"], "label": result["title"]},
        )
        if result["status"] == "Completed":
            self._emit_event(
                event_type="task.completed",
                workspace_id=workspace_id,
                actor_user_id=user_id,
                payload={"entity_id": result["id"], "label": result["title"]},
            )
        return result

    def update_task(
        self,
        workspace_id: str,
        task_id: str,
        payload: TaskUpdate,
        actor_user_id: str | None = None,
    ) -> dict:
        with self.db.session() as session:
            t = session.scalar(
                select(Task).where(Task.id == task_id, Task.workspace_id == workspace_id)
            )
            if t is None:
                raise BusinessRuleError("Task not found in this workspace.", 404)
            prev_status = t.status
            data = payload.model_dump(exclude_unset=True)

            if "customer_id" in data:
                if data["customer_id"]:
                    cust = self._require_customer(
                        session, workspace_id, data["customer_id"]
                    )
                    t.customer_id = cust.id
                else:
                    t.customer_id = None

            if "due_date" in data and data["due_date"] is not None:
                t.due_date = (
                    validate_iso_date(data["due_date"], "due_date")
                    if data["due_date"].strip()
                    else ""
                )

            for field in ("title", "description", "assignee", "priority", "source"):
                if field in data and data[field] is not None:
                    value = data[field]
                    setattr(t, field, value.strip() if isinstance(value, str) else value)

            now = utc_now()
            if "status" in data and data["status"] is not None:
                new_status = data["status"]
                if new_status == "Completed" and t.status != "Completed":
                    t.completed_at = now
                elif new_status != "Completed":
                    t.completed_at = None
                t.status = new_status

            t.updated_at = now
            session.commit()
            session.refresh(t)
            cust_name = (
                self._require_customer(session, workspace_id, t.customer_id).name
                if t.customer_id
                else ""
            )
            result = _serialize_task(t, cust_name)
        if prev_status != "Completed" and result["status"] == "Completed":
            self._emit_event(
                event_type="task.completed",
                workspace_id=workspace_id,
                actor_user_id=actor_user_id,
                payload={"entity_id": result["id"], "label": result["title"]},
            )
        return result

    def delete_task(self, workspace_id: str, task_id: str) -> None:
        with self.db.session() as session:
            t = session.scalar(
                select(Task).where(Task.id == task_id, Task.workspace_id == workspace_id)
            )
            if t is None:
                raise BusinessRuleError("Task not found in this workspace.", 404)
            session.delete(t)
            session.commit()
