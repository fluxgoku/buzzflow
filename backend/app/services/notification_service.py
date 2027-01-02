from __future__ import annotations

import json
import re
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError

from app.core.task_config import sanitize_result_metadata
from app.db.business_db import BusinessDatabase
from app.models.sqlalchemy_models import Notification

VALID_NOTIFICATION_TYPES = ("info", "success", "warning", "error")
VALID_NOTIFICATION_CATEGORIES = ("customer", "invoice", "payment", "meeting", "task", "system")
VALID_NOTIFICATION_PRIORITIES = ("low", "normal", "high", "urgent")
MAX_NOTIFICATION_METADATA_BYTES = 2048

NOTIFICATION_ID_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{7,63}$")


def is_valid_notification_id(notification_id: str) -> bool:
    return bool(notification_id and NOTIFICATION_ID_PATTERN.match(notification_id))


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _to_iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat()


def _serialize_notification(row: Notification) -> dict[str, Any]:
    parsed_meta: dict[str, Any] = {}
    if row.metadata_json:
        try:
            loaded = json.loads(row.metadata_json)
            if isinstance(loaded, dict):
                parsed_meta = loaded
        except Exception:
            parsed_meta = {}

    return {
        "id": row.id,
        "title": row.title,
        "message": row.message,
        "notification_type": row.notification_type,
        "category": row.category,
        "priority": row.priority,
        "is_read": bool(row.is_read),
        "read_at": _to_iso(row.read_at),
        "metadata": parsed_meta,
        "created_at": _to_iso(row.created_at),
        "updated_at": _to_iso(row.updated_at),
    }


def _sanitize_metadata_json(metadata: dict[str, Any] | None) -> str | None:
    if not metadata:
        return None
    raw_encoded = json.dumps(metadata, default=str)
    if len(raw_encoded.encode("utf-8")) > MAX_NOTIFICATION_METADATA_BYTES:
        raise ValueError(
            f"Notification metadata exceeds maximum allowed size ({MAX_NOTIFICATION_METADATA_BYTES} bytes)."
        )
    cleaned = sanitize_result_metadata(metadata) or {}
    return json.dumps(cleaned)


class NotificationService:
    """
    Workspace- and recipient-isolated notification storage service.
    Reuses BusinessDatabase (zero duplicate SQLAlchemy engines).
    """

    def __init__(self, business_db: BusinessDatabase) -> None:
        self._db = business_db

    def create_notification(
        self,
        *,
        workspace_id: str,
        recipient_user_id: str,
        title: str,
        message: str,
        notification_type: str = "info",
        category: str = "system",
        priority: str = "normal",
        dedupe_key: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> tuple[dict[str, Any], bool]:
        """
        Create a notification and return `(serialized, created)`.
        If an identical `(workspace_id, recipient_user_id, dedupe_key)` already
        exists, returns `(existing, False)` idempotently without duplicating.
        """
        n_type = notification_type.strip().lower()
        n_cat = category.strip().lower()
        n_prio = priority.strip().lower()
        if n_type not in VALID_NOTIFICATION_TYPES:
            raise ValueError("Invalid notification_type.")
        if n_cat not in VALID_NOTIFICATION_CATEGORIES:
            raise ValueError("Invalid notification category.")
        if n_prio not in VALID_NOTIFICATION_PRIORITIES:
            raise ValueError("Invalid notification priority.")

        clean_title = title.strip()[:160]
        clean_message = message.strip()[:500]
        if not clean_title or not clean_message:
            raise ValueError("Notification title and message are required.")

        clean_dedupe = dedupe_key.strip()[:160] if dedupe_key and dedupe_key.strip() else None
        meta_json = _sanitize_metadata_json(metadata)
        now = _utcnow()

        with self._db.session() as session:
            if clean_dedupe is not None:
                existing = session.scalar(
                    select(Notification).where(
                        Notification.workspace_id == workspace_id,
                        Notification.recipient_user_id == recipient_user_id,
                        Notification.dedupe_key == clean_dedupe,
                    )
                )
                if existing is not None:
                    return _serialize_notification(existing), False

            row = Notification(
                id=str(uuid.uuid4()),
                workspace_id=workspace_id,
                recipient_user_id=recipient_user_id,
                title=clean_title,
                message=clean_message,
                notification_type=n_type,
                category=n_cat,
                priority=n_prio,
                is_read=False,
                read_at=None,
                dedupe_key=clean_dedupe,
                metadata_json=meta_json,
                created_at=now,
                updated_at=now,
            )
            session.add(row)
            try:
                session.commit()
            except IntegrityError:
                session.rollback()
                if clean_dedupe is not None:
                    existing = session.scalar(
                        select(Notification).where(
                            Notification.workspace_id == workspace_id,
                            Notification.recipient_user_id == recipient_user_id,
                            Notification.dedupe_key == clean_dedupe,
                        )
                    )
                    if existing is not None:
                        return _serialize_notification(existing), False
                raise
            session.refresh(row)
            return _serialize_notification(row), True

    def list_notifications(
        self,
        *,
        workspace_id: str,
        recipient_user_id: str,
        is_read: bool | None = None,
        category: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> dict[str, Any]:
        safe_page = max(1, int(page))
        safe_size = min(100, max(1, int(page_size)))

        filters = [
            Notification.workspace_id == workspace_id,
            Notification.recipient_user_id == recipient_user_id,
        ]
        if is_read is not None:
            filters.append(Notification.is_read == bool(is_read))
        if category is not None:
            norm_cat = category.strip().lower()
            if norm_cat not in VALID_NOTIFICATION_CATEGORIES:
                raise ValueError("Invalid notification category filter.")
            filters.append(Notification.category == norm_cat)

        with self._db.session() as session:
            total = (
                session.scalar(select(func.count(Notification.id)).where(*filters)) or 0
            )
            rows = (
                session.scalars(
                    select(Notification)
                    .where(*filters)
                    .order_by(Notification.created_at.desc(), Notification.id.desc())
                    .offset((safe_page - 1) * safe_size)
                    .limit(safe_size)
                )
                .all()
            )
            return {
                "items": [_serialize_notification(r) for r in rows],
                "total": int(total),
                "page": safe_page,
                "page_size": safe_size,
            }

    def get_notification(
        self,
        *,
        workspace_id: str,
        recipient_user_id: str,
        notification_id: str,
    ) -> dict[str, Any] | None:
        with self._db.session() as session:
            row = session.scalar(
                select(Notification).where(
                    Notification.id == notification_id,
                    Notification.workspace_id == workspace_id,
                    Notification.recipient_user_id == recipient_user_id,
                )
            )
            return _serialize_notification(row) if row is not None else None

    def count_unread(self, *, workspace_id: str, recipient_user_id: str) -> int:
        with self._db.session() as session:
            count = session.scalar(
                select(func.count(Notification.id)).where(
                    Notification.workspace_id == workspace_id,
                    Notification.recipient_user_id == recipient_user_id,
                    Notification.is_read.is_(False),
                )
            )
            return int(count or 0)

    def mark_as_read(
        self,
        *,
        workspace_id: str,
        recipient_user_id: str,
        notification_id: str,
    ) -> dict[str, Any] | None:
        now = _utcnow()
        with self._db.session() as session:
            row = session.scalar(
                select(Notification).where(
                    Notification.id == notification_id,
                    Notification.workspace_id == workspace_id,
                    Notification.recipient_user_id == recipient_user_id,
                )
            )
            if row is None:
                return None
            if not row.is_read:
                row.is_read = True
                row.read_at = now
                row.updated_at = now
                session.commit()
                session.refresh(row)
            return _serialize_notification(row)

    def mark_all_as_read(self, *, workspace_id: str, recipient_user_id: str) -> int:
        now = _utcnow()
        with self._db.session() as session:
            result = session.execute(
                update(Notification)
                .where(
                    Notification.workspace_id == workspace_id,
                    Notification.recipient_user_id == recipient_user_id,
                    Notification.is_read.is_(False),
                )
                .values(is_read=True, read_at=now, updated_at=now)
            )
            session.commit()
            return int(result.rowcount or 0)

    def delete_notification(
        self,
        *,
        workspace_id: str,
        recipient_user_id: str,
        notification_id: str,
    ) -> bool:
        with self._db.session() as session:
            row = session.scalar(
                select(Notification).where(
                    Notification.id == notification_id,
                    Notification.workspace_id == workspace_id,
                    Notification.recipient_user_id == recipient_user_id,
                )
            )
            if row is None:
                return False
            session.delete(row)
            session.commit()
            return True
