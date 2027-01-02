from __future__ import annotations

import logging
from typing import Any

from app.core.celery_app import (
    celery_app,
    get_bound_automation_service,
    get_bound_reminder_service,
)
from app.core.events import validate_event_dict
from app.core.task_config import NonRetryableTaskError, RetryableTaskError

logger = logging.getLogger("buzzflow.workers.automation")


@celery_app.task(name="buzzflow.automation.run_event", bind=True)
def run_event_automations(
    self,
    *,
    event_data: dict[str, Any],
    job_task_id: str | None = None,
) -> dict[str, Any]:
    """Execute matching enabled automation workflows for a validated InternalEvent."""
    try:
        event = validate_event_dict(event_data)
    except Exception as exc:
        self.retry_or_fail(
            NonRetryableTaskError(
                f"Invalid event schema: {type(exc).__name__}",
                error_code="InvalidEventSchema",
            )
        )
        raise  # pragma: no cover

    service = get_bound_automation_service()
    if service is None:
        self.retry_or_fail(
            RetryableTaskError(
                "AutomationService is not bound in worker.",
                error_code="AutomationServiceUnavailable",
            )
        )
        raise  # pragma: no cover

    return service.process_event(event, job_task_id=job_task_id)


@celery_app.task(name="buzzflow.automation.run_reminders", bind=True)
def run_workspace_reminders_task(
    self,
    *,
    workspace_id: str,
    recipient_user_id: str | None = None,
    job_task_id: str | None = None,
) -> dict[str, Any]:
    """Run idempotent scheduled reminders for a single workspace."""
    if not workspace_id or not isinstance(workspace_id, str):
        self.retry_or_fail(
            NonRetryableTaskError("Valid workspace_id is required.", error_code="InvalidWorkspace")
        )
    reminder_service = get_bound_reminder_service()
    if reminder_service is None:
        self.retry_or_fail(
            RetryableTaskError(
                "ReminderService is not bound in worker.",
                error_code="ReminderServiceUnavailable",
            )
        )
        raise  # pragma: no cover
    return reminder_service.run_workspace_reminders(
        workspace_id, recipient_user_id=recipient_user_id
    )
