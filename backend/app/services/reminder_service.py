from __future__ import annotations

import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.core.config import Settings
from app.core.task_config import sanitize_error_code, sanitize_error_message
from app.db.business_db import BusinessDatabase
from app.models.sqlalchemy_models import (
    AutomationExecution,
    AutomationWorkflow,
    Invoice,
    Meeting,
    Task,
)
from app.services.notification_service import NotificationService

logger = logging.getLogger("buzzflow.reminders")


def _parse_meeting_datetime_utc(meeting_date: str, start_time: str) -> datetime | None:
    try:
        dt = datetime.strptime(f"{meeting_date} {start_time}", "%Y-%m-%d %H:%M")
        return dt.replace(tzinfo=timezone.utc)
    except Exception:
        return None


class ReminderService:
    """
    Timezone-aware, idempotent automated reminder scanner for a workspace:
    - Upcoming invoice due dates (excludes Paid & Draft).
    - Overdue invoices (excludes Paid & Draft).
    - Unpaid invoice follow-ups (aged >= 7 days past issue date, excludes Paid & Draft).
    - Upcoming meetings (excludes Completed & Cancelled).
    - Pending tasks approaching deadlines (excludes Completed).
    - Overdue tasks (excludes Completed).

    Uses NotificationService strictly for in-app notifications. Does NOT send
    emails unless an explicit SMTP provider is configured by the caller and
    never claims email delivery.
    """

    def __init__(
        self,
        business_db: BusinessDatabase,
        notification_service: NotificationService,
        settings: Settings,
    ) -> None:
        self._db = business_db
        self._notifications = notification_service
        self._lead_days = max(1, min(30, int(settings.automation_reminder_lead_days)))
        self._meeting_hours = max(1, min(168, int(settings.automation_reminder_meeting_hours)))

    def _claim_reminder_execution(
        self,
        *,
        workspace_id: str,
        workflow_id: str | None,
        dedupe_key: str,
        metadata: dict[str, Any],
    ) -> str | None:
        """
        Atomically claim a reminder execution in STARTED state (never SUCCESS!)
        so a subsequent notification failure is never permanently masked as sent.

        - Returns the execution ID if claimed for delivery (fresh row or retry of FAILURE).
        - Returns None if already SUCCESS or currently STARTED (prevents duplicates
          under concurrent reminder runs).
        """
        import json

        now = datetime.now(timezone.utc)
        clean_key = dedupe_key[:180]
        with self._db.session() as session:
            stmt = select(AutomationExecution).where(
                AutomationExecution.workspace_id == workspace_id,
                AutomationExecution.dedupe_key == clean_key,
            )
            if not self._db.is_sqlite:
                stmt = stmt.with_for_update()
            existing = session.scalar(stmt)
            if existing is not None:
                if existing.status in ("SUCCESS", "STARTED"):
                    return None
                # Retry previously failed reminder cleanly.
                existing.status = "STARTED"
                existing.attempts = int(existing.attempts or 0) + 1
                existing.error_code = None
                existing.error_message = None
                existing.started_at = now
                existing.completed_at = None
                existing.updated_at = now
                session.commit()
                return existing.id

            exec_id = str(uuid.uuid4())
            row = AutomationExecution(
                id=exec_id,
                workspace_id=workspace_id,
                workflow_id=workflow_id,
                job_task_id=None,
                event_id=None,
                trigger_type="schedule.reminders",
                dedupe_key=clean_key,
                status="STARTED",
                attempts=1,
                error_code=None,
                error_message=None,
                metadata_json=json.dumps(metadata),
                started_at=now,
                completed_at=None,
                created_at=now,
                updated_at=now,
            )
            session.add(row)
            try:
                session.commit()
            except IntegrityError:
                session.rollback()
                return None
            return exec_id

    def _finish_reminder_execution(
        self,
        exec_id: str,
        *,
        success: bool,
        exc: BaseException | None = None,
    ) -> None:
        now = datetime.now(timezone.utc)
        with self._db.session() as session:
            row = session.get(AutomationExecution, exec_id)
            if row is None:
                return
            row.status = "SUCCESS" if success else "FAILURE"
            row.completed_at = now
            row.updated_at = now
            if exc is not None:
                row.error_code = sanitize_error_code(exc)
                row.error_message = sanitize_error_message(exc)
            else:
                row.error_code = None
                row.error_message = None
            session.commit()

    def run_workspace_reminders(
        self,
        workspace_id: str,
        *,
        recipient_user_id: str | None = None,
        now_utc: datetime | None = None,
    ) -> dict[str, Any]:
        """
        Evaluate all six reminder rules for `workspace_id`.
        Respects a disabled `schedule.reminders` workflow if one is registered.
        """
        now = now_utc.astimezone(timezone.utc) if now_utc else datetime.now(timezone.utc)
        today_iso = now.date().isoformat()
        upcoming_cutoff_iso = (now.date() + timedelta(days=self._lead_days)).isoformat()
        followup_cutoff_iso = (now.date() - timedelta(days=7)).isoformat()
        meeting_cutoff = now + timedelta(hours=self._meeting_hours)
        week_bucket = f"{now.isocalendar().year}-W{now.isocalendar().week:02d}"

        with self._db.session() as session:
            schedule_wf = session.scalar(
                select(AutomationWorkflow).where(
                    AutomationWorkflow.workspace_id == workspace_id,
                    AutomationWorkflow.trigger_type == "schedule.reminders",
                )
            )
            if schedule_wf is not None and not schedule_wf.enabled:
                return {
                    "skipped": True,
                    "reason": "schedule.reminders workflow is paused",
                    "created": 0,
                    "duplicates_skipped": 0,
                    "failed": 0,
                    "email_delivery": "not_configured",
                    "breakdown": {},
                }
            wf_id = schedule_wf.id if schedule_wf is not None else None
            resolved_recipient = recipient_user_id or (
                schedule_wf.created_by_user_id if schedule_wf is not None else None
            )

            invoices = session.scalars(
                select(Invoice).where(
                    Invoice.workspace_id == workspace_id,
                    Invoice.status.notin_(("Paid", "Draft")),
                )
            ).all()
            meetings = session.scalars(
                select(Meeting).where(
                    Meeting.workspace_id == workspace_id,
                    Meeting.status == "Upcoming",
                )
            ).all()
            tasks = session.scalars(
                select(Task).where(
                    Task.workspace_id == workspace_id,
                    Task.status != "Completed",
                )
            ).all()

        counts = {
            "invoice_upcoming": 0,
            "invoice_overdue": 0,
            "invoice_followup": 0,
            "meeting_upcoming": 0,
            "task_upcoming": 0,
            "task_overdue": 0,
        }
        duplicates_skipped = 0
        failed_count = 0

        def _emit_reminder(
            *,
            bucket: str,
            dedupe_key: str,
            title: str,
            message: str,
            category: str,
            notification_type: str,
            priority: str,
            href: str,
            meta: dict[str, Any],
        ) -> None:
            nonlocal duplicates_skipped, failed_count
            exec_id = self._claim_reminder_execution(
                workspace_id=workspace_id,
                workflow_id=wf_id,
                dedupe_key=dedupe_key,
                metadata={"rule": bucket, **meta},
            )
            if exec_id is None:
                duplicates_skipped += 1
                return

            if resolved_recipient:
                try:
                    self._notifications.create_notification(
                        workspace_id=workspace_id,
                        recipient_user_id=resolved_recipient,
                        title=title,
                        message=message,
                        notification_type=notification_type,
                        category=category,
                        priority=priority,
                        dedupe_key=dedupe_key,
                        metadata={"href": href, "reminder_rule": bucket},
                    )
                except Exception as exc:
                    failed_count += 1
                    logger.error(
                        "Failed to persist reminder notification rule=%s (%s).",
                        bucket,
                        type(exc).__name__,
                    )
                    self._finish_reminder_execution(exec_id, success=False, exc=exc)
                    return

            self._finish_reminder_execution(exec_id, success=True)
            counts[bucket] += 1

        # 1–3. Invoice reminders (never Paid or Draft)
        for inv in invoices:
            if inv.due_date < today_iso:
                _emit_reminder(
                    bucket="invoice_overdue",
                    dedupe_key=f"rem:inv_overdue:{inv.id}:{today_iso}",
                    title=f"Invoice overdue: {inv.invoice_number}",
                    message=f"{inv.invoice_number} passed its due date ({inv.due_date}).",
                    category="invoice",
                    notification_type="warning",
                    priority="high",
                    href=f"/invoices/{inv.id}",
                    meta={"entity_id": inv.id, "due_date": inv.due_date},
                )
            elif today_iso <= inv.due_date <= upcoming_cutoff_iso:
                _emit_reminder(
                    bucket="invoice_upcoming",
                    dedupe_key=f"rem:inv_upcoming:{inv.id}:{today_iso}",
                    title=f"Invoice due soon: {inv.invoice_number}",
                    message=f"{inv.invoice_number} is due on {inv.due_date}.",
                    category="invoice",
                    notification_type="info",
                    priority="normal",
                    href=f"/invoices/{inv.id}",
                    meta={"entity_id": inv.id, "due_date": inv.due_date},
                )
            if inv.issue_date and inv.issue_date <= followup_cutoff_iso and inv.due_date >= today_iso:
                _emit_reminder(
                    bucket="invoice_followup",
                    dedupe_key=f"rem:inv_followup:{inv.id}:{week_bucket}",
                    title=f"Unpaid invoice follow-up: {inv.invoice_number}",
                    message=f"{inv.invoice_number} issued {inv.issue_date} is still unpaid.",
                    category="invoice",
                    notification_type="info",
                    priority="normal",
                    href=f"/invoices/{inv.id}",
                    meta={"entity_id": inv.id, "issue_date": inv.issue_date},
                )

        # 4. Upcoming meetings
        for mtg in meetings:
            mtg_dt = _parse_meeting_datetime_utc(mtg.meeting_date, mtg.start_time)
            if mtg_dt is not None and now <= mtg_dt <= meeting_cutoff:
                _emit_reminder(
                    bucket="meeting_upcoming",
                    dedupe_key=f"rem:mtg_upcoming:{mtg.id}:{today_iso}",
                    title=f"Upcoming meeting: {mtg.title}",
                    message=f"Scheduled for {mtg.meeting_date} at {mtg.start_time} UTC.",
                    category="meeting",
                    notification_type="info",
                    priority="normal",
                    href="/meetings",
                    meta={"entity_id": mtg.id, "meeting_date": mtg.meeting_date},
                )

        # 5–6. Task reminders (never Completed)
        for task in tasks:
            if not task.due_date:
                continue
            if task.due_date < today_iso:
                _emit_reminder(
                    bucket="task_overdue",
                    dedupe_key=f"rem:task_overdue:{task.id}:{today_iso}",
                    title=f"Task overdue: {task.title}",
                    message=f"Task passed its due date ({task.due_date}).",
                    category="task",
                    notification_type="warning",
                    priority="high",
                    href="/tasks",
                    meta={"entity_id": task.id, "due_date": task.due_date},
                )
            elif today_iso <= task.due_date <= upcoming_cutoff_iso:
                _emit_reminder(
                    bucket="task_upcoming",
                    dedupe_key=f"rem:task_upcoming:{task.id}:{today_iso}",
                    title=f"Task due soon: {task.title}",
                    message=f"Task deadline is approaching ({task.due_date}).",
                    category="task",
                    notification_type="info",
                    priority="normal",
                    href="/tasks",
                    meta={"entity_id": task.id, "due_date": task.due_date},
                )

        total_created = sum(counts.values())
        if wf_id is not None and total_created > 0:
            with self._db.session() as session:
                wf = session.get(AutomationWorkflow, wf_id)
                if wf is not None:
                    wf.execution_count += total_created
                    wf.last_status = "SUCCESS"
                    wf.last_run_at = now
                    wf.updated_at = now
                    session.commit()

        return {
            "skipped": False,
            "created": total_created,
            "duplicates_skipped": duplicates_skipped,
            "failed": failed_count,
            "as_of_date": today_iso,
            "email_delivery": "not_sent_in_app_only",
            "breakdown": counts,
        }
