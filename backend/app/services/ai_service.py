from __future__ import annotations

import json
import logging
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import func, select

from app.core.task_config import (
    NonRetryableTaskError,
    RetryableTaskError,
    is_valid_task_id,
    sanitize_error_code,
    sanitize_error_message,
    sanitize_result_metadata,
)
from app.db.business_db import BusinessDatabase
from app.models.sqlalchemy_models import (
    AiInteraction,
    Customer,
    Invoice,
    Meeting,
    Payment,
    Task,
)
from app.services.analytics_service import AnalyticsService
from app.services.anthropic_client import AiUnavailableError, AnthropicClient
from app.services.notification_service import NotificationService

logger = logging.getLogger("buzzflow.ai")

ADVISORY_SYSTEM_PROMPT = (
    "You are BuzzFlow's AI Business Assistant. "
    "All outputs are strictly advisory drafts and insights for human review. "
    "Never claim to have sent emails, modified invoices, charged payments, or altered records. "
    "Be concise, practical, accurate to the provided workspace context, and use INR (₹) when referencing currency."
)


class AiServiceError(Exception):
    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat()


def _serialize_interaction(row: AiInteraction) -> dict[str, Any]:
    meta: dict[str, Any] = {}
    if row.metadata_json:
        try:
            loaded = json.loads(row.metadata_json)
            if isinstance(loaded, dict):
                meta = loaded
        except Exception:
            meta = {}
    return {
        "id": row.id,
        "feature": row.feature,
        "prompt_summary": row.prompt_summary,
        "response_text": row.response_text,
        "provider": row.provider,
        "model": row.model,
        "status": row.status,
        "input_tokens": int(row.input_tokens or 0),
        "output_tokens": int(row.output_tokens or 0),
        "error_code": row.error_code,
        "error_message": row.error_message,
        "metadata": meta,
        "advisory_only": True,
        "created_at": _iso(row.created_at),
    }


class AiService:
    """
    Workspace-isolated, advisory-only AI capabilities powered by Anthropic Claude.
    Reuses existing AnalyticsService, BusinessDatabase, and NotificationService.
    Never modifies financial records or sends external messages automatically.
    """

    def __init__(
        self,
        business_db: BusinessDatabase,
        analytics_service: AnalyticsService,
        anthropic_client: AnthropicClient,
        notification_service: NotificationService | None = None,
    ) -> None:
        self._db = business_db
        self._analytics = analytics_service
        self._client = anthropic_client
        self._notifications = notification_service

    def status(self) -> dict[str, Any]:
        return {
            "enabled": self._client.is_enabled,
            "configured": self._client.is_configured,
            "model": self._client.model,
            "advisory_only": True,
        }

    def _save_interaction(
        self,
        *,
        workspace_id: str,
        user_id: str | None,
        feature: str,
        prompt_summary: str,
        response_text: str,
        status: str,
        model: str,
        input_tokens: int = 0,
        output_tokens: int = 0,
        error_code: str | None = None,
        error_message: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        safe_prompt = sanitize_error_message(prompt_summary, max_length=480)
        safe_meta = sanitize_result_metadata(metadata) if metadata else None
        row = AiInteraction(
            id=str(uuid.uuid4()),
            workspace_id=workspace_id,
            user_id=user_id,
            feature=feature[:40],
            prompt_summary=safe_prompt,
            response_text=response_text,
            provider="anthropic",
            model=model[:80],
            status=status,
            input_tokens=max(0, int(input_tokens)),
            output_tokens=max(0, int(output_tokens)),
            error_code=error_code[:80] if error_code else None,
            error_message=error_message[:500] if error_message else None,
            metadata_json=json.dumps(safe_meta) if safe_meta else None,
            created_at=_utcnow(),
        )
        with self._db.session() as session:
            session.add(row)
            session.commit()
            session.refresh(row)
            return _serialize_interaction(row)

    def _invoke(
        self,
        *,
        workspace_id: str,
        user_id: str | None,
        feature: str,
        prompt_summary: str,
        user_prompt: str,
        metadata: dict[str, Any] | None = None,
        notify_on_success: bool = False,
    ) -> dict[str, Any]:
        try:
            result = self._client.generate_message(
                system_prompt=ADVISORY_SYSTEM_PROMPT,
                user_prompt=user_prompt,
            )
        except AiUnavailableError as exc:
            self._save_interaction(
                workspace_id=workspace_id,
                user_id=user_id,
                feature=feature,
                prompt_summary=prompt_summary,
                response_text="",
                status="SKIPPED",
                model=self._client.model,
                error_code="AiUnconfigured",
                error_message=sanitize_error_message(exc),
                metadata=metadata,
            )
            raise AiServiceError(str(exc), status_code=503) from exc
        except (RetryableTaskError, NonRetryableTaskError) as exc:
            self._save_interaction(
                workspace_id=workspace_id,
                user_id=user_id,
                feature=feature,
                prompt_summary=prompt_summary,
                response_text="",
                status="FAILURE",
                model=self._client.model,
                error_code=exc.error_code,
                error_message=sanitize_error_message(exc),
                metadata=metadata,
            )
            status_code = 502 if isinstance(exc, RetryableTaskError) else 500
            raise AiServiceError(sanitize_error_message(exc), status_code=status_code) from exc
        except Exception as exc:
            self._save_interaction(
                workspace_id=workspace_id,
                user_id=user_id,
                feature=feature,
                prompt_summary=prompt_summary,
                response_text="",
                status="FAILURE",
                model=self._client.model,
                error_code=sanitize_error_code(exc),
                error_message=sanitize_error_message(exc),
                metadata=metadata,
            )
            raise AiServiceError("AI generation failed unexpectedly.", status_code=500) from exc

        saved = self._save_interaction(
            workspace_id=workspace_id,
            user_id=user_id,
            feature=feature,
            prompt_summary=prompt_summary,
            response_text=result["text"],
            status="SUCCESS",
            model=result["model"],
            input_tokens=result["input_tokens"],
            output_tokens=result["output_tokens"],
            metadata=metadata,
        )

        if notify_on_success and self._notifications is not None and user_id:
            try:
                self._notifications.create_notification(
                    workspace_id=workspace_id,
                    recipient_user_id=user_id,
                    title=f"AI report ready: {feature.replace('_', ' ').title()}",
                    message="Your advisory AI summary is available in AI Assistant.",
                    notification_type="info",
                    category="system",
                    priority="normal",
                    dedupe_key=f"ai_ready:{saved['id']}",
                    metadata={"href": "/ai-assistant", "interaction_id": saved["id"]},
                )
            except Exception as exc:
                logger.warning("Failed to send AI completion notification (%s).", type(exc).__name__)
        return saved

    def _build_workspace_snapshot_text(self, workspace_id: str, period: str = "30d") -> str:
        summary = self._analytics.get_summary(workspace_id, period=period, compare_previous=True)
        ov = summary["overview"]
        rev = summary["revenue"]
        invs = summary["invoices"]
        tsks = summary["tasks"]
        return (
            f"Workspace summary ({period}):\n"
            f"- Customers: {ov['total_customers']}\n"
            f"- Total invoices: {ov['total_invoices']} (paid={invs['paid']}, partially_paid={invs['partially_paid']}, unpaid={invs['unpaid']}, overdue={invs['overdue']})\n"
            f"- Total invoiced revenue (non-Draft): ₹{ov['total_revenue']}\n"
            f"- Total paid collected: ₹{ov['total_paid']}\n"
            f"- Outstanding balance: ₹{ov['total_outstanding']}\n"
            f"- Overdue amount: ₹{ov['overdue_amount']}\n"
            f"- Current period received: ₹{rev['current_period']} vs previous: ₹{rev['previous_period']} (growth={rev['growth_percentage']}%)\n"
            f"- Tasks: total={tsks['total']}, completed={tsks['completed']}, pending={tsks['pending']}, overdue={tsks['overdue']}\n"
            f"- Upcoming meetings: {ov['upcoming_meetings']}"
        )

    # ------------------------------------------------------------------
    # 8 AI Capabilities (strictly advisory, workspace-isolated)
    # ------------------------------------------------------------------

    def ask_assistant(self, workspace_id: str, user_id: str, prompt: str) -> dict[str, Any]:
        ctx = self._build_workspace_snapshot_text(workspace_id, "30d")
        return self._invoke(
            workspace_id=workspace_id,
            user_id=user_id,
            feature="assistant",
            prompt_summary=prompt,
            user_prompt=f"{ctx}\n\nUser question:\n{prompt.strip()}",
        )

    def draft_invoice_followup(
        self,
        workspace_id: str,
        user_id: str,
        *,
        invoice_id: str,
        tone: str = "Professional",
        extra_context: str = "",
    ) -> dict[str, Any]:
        with self._db.session() as session:
            inv = session.scalar(
                select(Invoice).where(Invoice.id == invoice_id, Invoice.workspace_id == workspace_id)
            )
            if inv is None:
                raise AiServiceError("Invoice not found in this workspace.", status_code=404)
            cust = session.scalar(
                select(Customer).where(Customer.id == inv.customer_id, Customer.workspace_id == workspace_id)
            )
            paid = (
                session.scalar(
                    select(func.coalesce(func.sum(Payment.amount), 0)).where(
                        Payment.workspace_id == workspace_id,
                        Payment.invoice_id == inv.id,
                        Payment.status == "Paid",
                    )
                )
                or 0
            )
            outstanding = max(0.0, float(inv.total) - float(paid))
            prompt = (
                f"Draft a {tone} follow-up message (email/WhatsApp ready) for an invoice. "
                f"Do NOT claim the message was sent.\n"
                f"Customer: {cust.name if cust else 'Customer'}\n"
                f"Invoice: {inv.invoice_number} | Status: {inv.status} | Total: ₹{float(inv.total):.2f} "
                f"| Paid: ₹{float(paid):.2f} | Outstanding: ₹{outstanding:.2f}\n"
                f"Issue date: {inv.issue_date} | Due date: {inv.due_date}\n"
                f"Additional context: {extra_context.strip() or 'None'}"
            )
            inv_no = inv.invoice_number
        return self._invoke(
            workspace_id=workspace_id,
            user_id=user_id,
            feature="invoice_followup",
            prompt_summary=f"{tone} follow-up draft for {inv_no}",
            user_prompt=prompt,
            metadata={"invoice_id": invoice_id, "tone": tone},
        )

    def draft_customer_message(
        self,
        workspace_id: str,
        user_id: str,
        *,
        customer_id: str,
        purpose: str,
        tone: str = "Professional",
    ) -> dict[str, Any]:
        with self._db.session() as session:
            cust = session.scalar(
                select(Customer).where(Customer.id == customer_id, Customer.workspace_id == workspace_id)
            )
            if cust is None:
                raise AiServiceError("Customer not found in this workspace.", status_code=404)
            inv_count = (
                session.scalar(
                    select(func.count(Invoice.id)).where(
                        Invoice.workspace_id == workspace_id, Invoice.customer_id == cust.id
                    )
                )
                or 0
            )
            cust_name = cust.name
            cust_company = cust.company
        prompt = (
            f"Draft a {tone} customer communication message for human review.\n"
            f"Customer: {cust_name} ({cust_company or 'Independent'})\n"
            f"Invoices on file: {inv_count}\n"
            f"Purpose: {purpose.strip()}"
        )
        return self._invoke(
            workspace_id=workspace_id,
            user_id=user_id,
            feature="customer_draft",
            prompt_summary=f"{tone} message for {cust_name}: {purpose[:120]}",
            user_prompt=prompt,
            metadata={"customer_id": customer_id, "tone": tone},
        )

    def summarize_meeting(
        self,
        workspace_id: str,
        user_id: str,
        *,
        meeting_id: str | None = None,
        notes: str = "",
    ) -> dict[str, Any]:
        context_lines: list[str] = []
        label = "Meeting notes summary"
        if meeting_id:
            with self._db.session() as session:
                mtg = session.scalar(
                    select(Meeting).where(Meeting.id == meeting_id, Meeting.workspace_id == workspace_id)
                )
                if mtg is None:
                    raise AiServiceError("Meeting not found in this workspace.", status_code=404)
                label = f"Meeting summary: {mtg.title}"
                context_lines.extend(
                    [
                        f"Title: {mtg.title}",
                        f"Date: {mtg.meeting_date} ({mtg.start_time}-{mtg.end_time})",
                        f"Status: {mtg.status} | Type: {mtg.meeting_type} | Platform: {mtg.platform}",
                        f"Description: {mtg.description or 'None'}",
                    ]
                )
        if notes.strip():
            context_lines.append(f"Notes:\n{notes.strip()}")
        if not context_lines:
            raise AiServiceError("Provide either a meeting_id or meeting notes.", status_code=400)
        prompt = (
            "Produce a concise meeting summary with sections: "
            "1) Key Takeaways, 2) Decisions, 3) Suggested Follow-up Tasks (advisory).\n\n"
            + "\n".join(context_lines)
        )
        return self._invoke(
            workspace_id=workspace_id,
            user_id=user_id,
            feature="meeting_summary",
            prompt_summary=label,
            user_prompt=prompt,
            metadata={"meeting_id": meeting_id} if meeting_id else None,
        )

    def prioritize_tasks(
        self, workspace_id: str, user_id: str, *, focus: str = ""
    ) -> dict[str, Any]:
        with self._db.session() as session:
            open_tasks = (
                session.scalars(
                    select(Task)
                    .where(Task.workspace_id == workspace_id, Task.status != "Completed")
                    .order_by(Task.created_at.desc())
                    .limit(30)
                )
                .all()
            )
        lines = [
            f"- [{t.priority}] {t.title} (status={t.status}, due={t.due_date or 'none'})"
            for t in open_tasks
        ]
        prompt = (
            "Review these open workspace tasks and recommend a prioritized execution order "
            "with brief reasoning (advisory only).\n"
            f"Focus: {focus.strip() or 'Overall urgency and revenue impact'}\n\n"
            + ("\n".join(lines) if lines else "No open tasks currently.")
        )
        return self._invoke(
            workspace_id=workspace_id,
            user_id=user_id,
            feature="task_prioritization",
            prompt_summary=f"Task prioritization ({len(open_tasks)} open tasks)",
            user_prompt=prompt,
            metadata={"open_task_count": len(open_tasks)},
        )

    def business_insights(
        self, workspace_id: str, user_id: str, *, period: str = "30d", focus: str = "", notify: bool = False
    ) -> dict[str, Any]:
        ctx = self._build_workspace_snapshot_text(workspace_id, period)
        return self._invoke(
            workspace_id=workspace_id,
            user_id=user_id,
            feature="business_insights",
            prompt_summary=f"Business insights ({period})",
            user_prompt=(
                f"{ctx}\n\nProvide 3-5 concise executive business performance insights "
                f"and one top priority action. Focus: {focus.strip() or 'General health'}."
            ),
            metadata={"period": period},
            notify_on_success=notify,
        )

    def revenue_analysis(
        self, workspace_id: str, user_id: str, *, period: str = "30d", focus: str = ""
    ) -> dict[str, Any]:
        ctx = self._build_workspace_snapshot_text(workspace_id, period)
        return self._invoke(
            workspace_id=workspace_id,
            user_id=user_id,
            feature="revenue_analysis",
            prompt_summary=f"Revenue & collections analysis ({period})",
            user_prompt=(
                f"{ctx}\n\nAnalyze invoiced revenue versus collected cash and outstanding/overdue "
                f"balances. Suggest practical collection steps. Focus: {focus.strip() or 'Cash flow'}."
            ),
            metadata={"period": period},
        )

    def recommendations(
        self, workspace_id: str, user_id: str, *, period: str = "30d", focus: str = ""
    ) -> dict[str, Any]:
        ctx = self._build_workspace_snapshot_text(workspace_id, period)
        return self._invoke(
            workspace_id=workspace_id,
            user_id=user_id,
            feature="recommendations",
            prompt_summary=f"Context-aware recommendations ({period})",
            user_prompt=(
                f"{ctx}\n\nGive 4 prioritized, context-aware recommendations covering collections, "
                f"client meetings, and open tasks. Focus: {focus.strip() or 'Weekly execution'}."
            ),
            metadata={"period": period},
        )

    # ------------------------------------------------------------------
    # History (strictly workspace + user scoped)
    # ------------------------------------------------------------------

    def list_history(
        self,
        *,
        workspace_id: str,
        user_id: str,
        feature: str | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> dict[str, Any]:
        safe_limit = min(100, max(1, int(limit)))
        safe_offset = max(0, int(offset))
        filters = [
            AiInteraction.workspace_id == workspace_id,
            AiInteraction.user_id == user_id,
        ]
        if feature:
            filters.append(AiInteraction.feature == feature.strip())

        with self._db.session() as session:
            total = (
                session.scalar(select(func.count(AiInteraction.id)).where(*filters)) or 0
            )
            rows = (
                session.scalars(
                    select(AiInteraction)
                    .where(*filters)
                    .order_by(AiInteraction.created_at.desc(), AiInteraction.id.desc())
                    .limit(safe_limit)
                    .offset(safe_offset)
                )
                .all()
            )
            return {
                "items": [_serialize_interaction(r) for r in rows],
                "total": int(total),
                "limit": safe_limit,
                "offset": safe_offset,
            }

    def delete_interaction(
        self, *, workspace_id: str, user_id: str, interaction_id: str
    ) -> bool:
        if not is_valid_task_id(interaction_id):
            raise AiServiceError("Invalid interaction identifier format.", status_code=400)
        with self._db.session() as session:
            row = session.scalar(
                select(AiInteraction).where(
                    AiInteraction.id == interaction_id,
                    AiInteraction.workspace_id == workspace_id,
                    AiInteraction.user_id == user_id,
                )
            )
            if row is None:
                return False
            session.delete(row)
            session.commit()
            return True
