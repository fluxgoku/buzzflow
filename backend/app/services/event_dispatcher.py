from __future__ import annotations

import logging
from typing import Any

from celery import Celery

from app.core.celery_app import is_broker_configured
from app.core.events import (
    EventType,
    InternalEvent,
    build_event,
    event_to_notification_spec,
)
from app.services.notification_service import NotificationService

logger = logging.getLogger("buzzflow.events")


def process_event_sync(
    event: InternalEvent,
    notification_service: NotificationService,
) -> dict[str, Any]:
    """
    Core internal event handler (Developer 1 scope): validates and persists
    default in-app notifications idempotently via `dedupe_key`.
    """
    spec = event_to_notification_spec(event)
    if spec is None:
        return {
            "event_id": event.event_id,
            "event_type": event.event_type,
            "notifications_created": 0,
        }

    _row, created = notification_service.create_notification(**spec)
    return {
        "event_id": event.event_id,
        "event_type": event.event_type,
        "notifications_created": 1 if created else 0,
    }


class EventDispatcher:
    """
    Lightweight event dispatch interface built on the existing Celery app.

    - When a Celery broker is configured (or `task_always_eager=True`), enqueues
      `buzzflow.events.process` asynchronously so HTTP requests never block.
    - When no broker is configured (local SQLite dev without Redis), executes
      the lightweight in-app notification handler safely in-process.
    - Failures are logged safely and never break the calling business CRUD API.
    """

    def __init__(
        self,
        *,
        celery_app: Celery | None = None,
        notification_service: NotificationService | None = None,
    ) -> None:
        self._celery_app = celery_app
        self._notification_service = notification_service

    def emit(
        self,
        *,
        event_type: EventType,
        workspace_id: str,
        actor_user_id: str | None = None,
        payload: dict[str, Any] | None = None,
        event_id: str | None = None,
    ) -> dict[str, Any]:
        try:
            event = build_event(
                event_type=event_type,
                workspace_id=workspace_id,
                actor_user_id=actor_user_id,
                payload=payload,
                event_id=event_id,
            )
        except Exception as exc:
            logger.error("Invalid internal event '%s' skipped (%s).", event_type, type(exc).__name__)
            return {"dispatched": False, "mode": "skipped", "error": type(exc).__name__}

        use_celery = self._celery_app is not None and (
            is_broker_configured(self._celery_app)
            or bool(getattr(self._celery_app.conf, "task_always_eager", False))
        )

        if use_celery and self._celery_app is not None:
            try:
                self._celery_app.send_task(
                    "buzzflow.events.process",
                    kwargs={"event_data": event.model_dump()},
                )
                return {
                    "dispatched": True,
                    "mode": "celery",
                    "event_id": event.event_id,
                }
            except Exception as exc:
                logger.error(
                    "Failed to enqueue event %s (id=%s) (%s).",
                    event.event_type,
                    event.event_id,
                    type(exc).__name__,
                )
                return {
                    "dispatched": False,
                    "mode": "celery",
                    "event_id": event.event_id,
                    "error": type(exc).__name__,
                }

        if self._notification_service is not None:
            try:
                result = process_event_sync(event, self._notification_service)
                return {
                    "dispatched": True,
                    "mode": "inline",
                    "event_id": event.event_id,
                    "notifications_created": result["notifications_created"],
                }
            except Exception as exc:
                logger.error(
                    "Inline event handler failed for %s (id=%s) (%s).",
                    event.event_type,
                    event.event_id,
                    type(exc).__name__,
                )
                return {
                    "dispatched": False,
                    "mode": "inline",
                    "event_id": event.event_id,
                    "error": type(exc).__name__,
                }

        return {"dispatched": False, "mode": "noop", "event_id": event.event_id}
