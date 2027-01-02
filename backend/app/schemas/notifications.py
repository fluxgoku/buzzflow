from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

NotificationType = Literal["info", "success", "warning", "error"]
NotificationCategory = Literal["customer", "invoice", "payment", "meeting", "task", "system"]
NotificationPriority = Literal["low", "normal", "high", "urgent"]


class NotificationResponse(BaseModel):
    id: str
    title: str
    message: str
    notification_type: NotificationType
    category: NotificationCategory
    priority: NotificationPriority
    is_read: bool
    read_at: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)
    created_at: str | None = None
    updated_at: str | None = None


class NotificationListResponse(BaseModel):
    items: list[NotificationResponse]
    total: int = Field(ge=0)
    page: int = Field(ge=1)
    page_size: int = Field(ge=1)


class UnreadCountResponse(BaseModel):
    unread_count: int = Field(ge=0)


class MarkAllReadResponse(BaseModel):
    updated_count: int = Field(ge=0)
