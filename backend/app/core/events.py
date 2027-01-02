from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

from app.core.task_config import sanitize_result_metadata

EVENT_SCHEMA_VERSION = "1.0"
MAX_EVENT_PAYLOAD_BYTES = 4096

EventType = Literal[
    "customer.created",
    "customer.updated",
    "invoice.created",
    "invoice.updated",
    "invoice.paid",
    "payment.received",
    "meeting.created",
    "meeting.updated",
    "task.created",
    "task.completed",
]

ALLOWED_EVENT_TYPES: frozenset[str] = frozenset(
    {
        "customer.created",
        "customer.updated",
        "invoice.created",
        "invoice.updated",
        "invoice.paid",
        "payment.received",
        "meeting.created",
        "meeting.updated",
        "task.created",
        "task.completed",
    }
)

# Events that generate a default in-app notification for the actor (when present).
# Update events remain valid on the event contract for Developer 2 without spamming users.
DEFAULT_NOTIFICATION_EVENT_TYPES: frozenset[str] = frozenset(
    {
        "customer.created",
        "invoice.created",
        "invoice.paid",
        "payment.received",
        "meeting.created",
        "task.completed",
    }
)


class InternalEvent(BaseModel):
    """
    Standardized internal event contract shared between Developer 1's core
    platform and Developer 2's future automation/AI consumers.
    Never expose raw internal event payloads directly to browser clients.
    """

    event_id: str = Field(default_factory=lambda: str(uuid.uuid4()), min_length=8, max_length=64)
    event_type: EventType
    workspace_id: str = Field(min_length=1, max_length=64)
    actor_user_id: str | None = Field(default=None, max_length=64)
    occurred_at: str = Field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )
    payload: dict[str, Any] = Field(default_factory=dict)
    schema_version: str = Field(default=EVENT_SCHEMA_VERSION, max_length=16)

    @field_validator("payload")
    @classmethod
    def _sanitize_and_bound_payload(cls, value: dict[str, Any]) -> dict[str, Any]:
        raw_encoded = json.dumps(value, default=str)
        if len(raw_encoded.encode("utf-8")) > MAX_EVENT_PAYLOAD_BYTES:
            raise ValueError(
                f"Event payload exceeds maximum allowed size ({MAX_EVENT_PAYLOAD_BYTES} bytes)."
            )
        sanitized = sanitize_result_metadata(value) or {}
        return sanitized


def build_event(
    *,
    event_type: EventType,
    workspace_id: str,
    actor_user_id: str | None = None,
    payload: dict[str, Any] | None = None,
    event_id: str | None = None,
) -> InternalEvent:
    kwargs: dict[str, Any] = {
        "event_type": event_type,
        "workspace_id": workspace_id,
        "actor_user_id": actor_user_id,
        "payload": payload or {},
    }
    if event_id:
        kwargs["event_id"] = event_id
    return InternalEvent(**kwargs)


def validate_event_dict(raw: dict[str, Any]) -> InternalEvent:
    """Validate an untrusted/deserialized dict against the InternalEvent contract."""
    if not isinstance(raw, dict):
        raise ValueError("Event data must be a JSON object.")
    return InternalEvent.model_validate(raw)


def event_to_notification_spec(event: InternalEvent) -> dict[str, Any] | None:
    """
    Map a validated InternalEvent to a safe, user-facing notification definition.
    Returns None for events that should not create a default in-app notification.
    """
    if event.event_type not in DEFAULT_NOTIFICATION_EVENT_TYPES:
        return None
    if not event.actor_user_id:
        return None

    p = event.payload
    entity_id = str(p.get("entity_id") or "").strip()[:64]
    label = str(p.get("label") or "").strip()[:120]
    secondary = str(p.get("secondary") or "").strip()[:120]
    amount = p.get("amount")

    dedupe_key = f"{event.event_type}:{entity_id}" if entity_id else f"{event.event_type}:{event.event_id}"

    if event.event_type == "customer.created":
        return {
            "workspace_id": event.workspace_id,
            "recipient_user_id": event.actor_user_id,
            "title": "New customer added",
            "message": f"{label or 'A new customer'} was added to your workspace.",
            "notification_type": "success",
            "category": "customer",
            "priority": "normal",
            "dedupe_key": dedupe_key,
            "metadata": {"href": f"/customers/{entity_id}" if entity_id else "/customers", "event_type": event.event_type},
        }

    if event.event_type == "invoice.created":
        detail = f"{label}" + (f" for {secondary}" if secondary else "")
        return {
            "workspace_id": event.workspace_id,
            "recipient_user_id": event.actor_user_id,
            "title": "Invoice created",
            "message": f"Invoice {detail or 'draft'} has been created.",
            "notification_type": "info",
            "category": "invoice",
            "priority": "normal",
            "dedupe_key": dedupe_key,
            "metadata": {"href": f"/invoices/{entity_id}" if entity_id else "/invoices", "event_type": event.event_type},
        }

    if event.event_type == "invoice.paid":
        detail = f"{label}" + (f" ({secondary})" if secondary else "")
        return {
            "workspace_id": event.workspace_id,
            "recipient_user_id": event.actor_user_id,
            "title": "Invoice paid in full",
            "message": f"Invoice {detail or 'record'} is now fully paid.",
            "notification_type": "success",
            "category": "invoice",
            "priority": "high",
            "dedupe_key": dedupe_key,
            "metadata": {"href": f"/invoices/{entity_id}" if entity_id else "/invoices", "event_type": event.event_type},
        }

    if event.event_type == "payment.received":
        amt_text = f" of ₹{amount}" if amount is not None else ""
        ref_text = f" for {label}" if label else ""
        return {
            "workspace_id": event.workspace_id,
            "recipient_user_id": event.actor_user_id,
            "title": "Payment received",
            "message": f"Recorded a payment{amt_text}{ref_text}.",
            "notification_type": "success",
            "category": "payment",
            "priority": "high",
            "dedupe_key": dedupe_key,
            "metadata": {"href": "/payments", "event_type": event.event_type},
        }

    if event.event_type == "meeting.created":
        when_text = f" on {secondary}" if secondary else ""
        return {
            "workspace_id": event.workspace_id,
            "recipient_user_id": event.actor_user_id,
            "title": "Meeting scheduled",
            "message": f"{label or 'A new meeting'} was scheduled{when_text}.",
            "notification_type": "info",
            "category": "meeting",
            "priority": "normal",
            "dedupe_key": dedupe_key,
            "metadata": {"href": "/meetings", "event_type": event.event_type},
        }

    if event.event_type == "task.completed":
        return {
            "workspace_id": event.workspace_id,
            "recipient_user_id": event.actor_user_id,
            "title": "Task completed",
            "message": f"Completed task: {label or 'Workspace task'}.",
            "notification_type": "success",
            "category": "task",
            "priority": "low",
            "dedupe_key": dedupe_key,
            "metadata": {"href": "/tasks", "event_type": event.event_type},
        }

    return None
