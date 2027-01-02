from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response

from app.api.deps import get_current_session, require_workspace_access, verify_csrf_origin
from app.schemas.notifications import (
    MarkAllReadResponse,
    NotificationCategory,
    NotificationListResponse,
    NotificationResponse,
    UnreadCountResponse,
)
from app.services.notification_service import NotificationService, is_valid_notification_id

router = APIRouter(prefix="/api/v1/notifications", tags=["Notifications"])


def get_notification_service(request: Request) -> NotificationService:
    return request.app.state.notification_service


@router.get("", response_model=NotificationListResponse)
def list_notifications(
    is_read: bool | None = Query(default=None, description="Optional read/unread filter."),
    category: NotificationCategory | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: NotificationService = Depends(get_notification_service),
):
    """List notifications strictly belonging to the caller inside their authorized workspace."""
    try:
        return service.list_notifications(
            workspace_id=membership["id"],
            recipient_user_id=session["user"]["id"],
            is_read=is_read,
            category=category,
            page=page,
            page_size=page_size,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/unread-count", response_model=UnreadCountResponse)
def get_unread_count(
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: NotificationService = Depends(get_notification_service),
):
    count = service.count_unread(
        workspace_id=membership["id"],
        recipient_user_id=session["user"]["id"],
    )
    return {"unread_count": count}


@router.patch("/read-all", response_model=MarkAllReadResponse)
def mark_all_notifications_read(
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: NotificationService = Depends(get_notification_service),
):
    updated = service.mark_all_as_read(
        workspace_id=membership["id"],
        recipient_user_id=session["user"]["id"],
    )
    return {"updated_count": updated}


@router.get("/{notification_id}", response_model=NotificationResponse)
def get_notification(
    notification_id: str,
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: NotificationService = Depends(get_notification_service),
):
    if not is_valid_notification_id(notification_id):
        raise HTTPException(status_code=400, detail="Invalid notification identifier format.")
    item = service.get_notification(
        workspace_id=membership["id"],
        recipient_user_id=session["user"]["id"],
        notification_id=notification_id,
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Notification not found.")
    return item


@router.patch("/{notification_id}/read", response_model=NotificationResponse)
def mark_notification_read(
    notification_id: str,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: NotificationService = Depends(get_notification_service),
):
    if not is_valid_notification_id(notification_id):
        raise HTTPException(status_code=400, detail="Invalid notification identifier format.")
    item = service.mark_as_read(
        workspace_id=membership["id"],
        recipient_user_id=session["user"]["id"],
        notification_id=notification_id,
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Notification not found.")
    return item


@router.delete("/{notification_id}", status_code=204)
def delete_notification(
    notification_id: str,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: NotificationService = Depends(get_notification_service),
):
    if not is_valid_notification_id(notification_id):
        raise HTTPException(status_code=400, detail="Invalid notification identifier format.")
    deleted = service.delete_notification(
        workspace_id=membership["id"],
        recipient_user_id=session["user"]["id"],
        notification_id=notification_id,
    )
    if not deleted:
        raise HTTPException(status_code=404, detail="Notification not found.")
    return Response(status_code=204)
