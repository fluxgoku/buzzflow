from __future__ import annotations

import logging
from typing import Any

from sqlalchemy.exc import OperationalError

from app.core.celery_app import (
    celery_app,
    get_bound_automation_service,
    get_bound_notification_service,
)
from app.core.events import validate_event_dict
from app.core.task_config import NonRetryableTaskError, RetryableTaskError
from app.services.event_dispatcher import process_event_sync

logger = logging.getLogger("buzzflow.workers.events")


@celery_app.task(name="buzzflow.events.process", bind=True)
def process_internal_event(
    self,
    *,
    event_data: dict[str, Any],
    job_task_id: str | None = None,
) -> dict[str, Any]:
    """
    Process a validated JSON-serializable InternalEvent in a Celery worker.
    - Invalid event payloads fail immediately without retrying.
    - Transient DB errors retry with bounded exponential backoff.
    - Duplicate events are safely deduplicated via NotificationService.dedupe_key.
    - Does NOT execute Developer 2 automation, Claude AI, reminders, or webhooks.
    """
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

    service = get_bound_notification_service()
    if service is None:
        self.retry_or_fail(
            RetryableTaskError(
                "NotificationService is not bound in worker.",
                error_code="NotificationServiceUnavailable",
            )
        )
        raise  # pragma: no cover

    try:
        result = process_event_sync(
            event,
            service,
            automation_service=get_bound_automation_service(),
            job_task_id=job_task_id,
        )
        return {
            "event_id": result["event_id"],
            "event_type": result["event_type"],
            "notifications_created": result["notifications_created"],
            "automation": result["automation"],
        }
    except OperationalError as exc:
        self.retry_or_fail(
            RetryableTaskError(
                "Transient database error while storing notification.",
                error_code="TransientDatabaseError",
            )
        )
        raise exc  # pragma: no cover
    except Exception as exc:
        logger.error(
            "Event task failed for %s (%s).", event.event_type, type(exc).__name__
        )
        self.retry_or_fail(exc)
        raise  # pragma: no cover
