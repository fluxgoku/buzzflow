from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Response

from app.api.deps import (
    get_business_service,
    get_current_session,
    require_workspace_access,
    verify_csrf_origin,
)
from app.schemas.business import (
    MeetingCreate,
    MeetingResponse,
    MeetingStatus,
    MeetingUpdate,
    PaginatedResponse,
)
from app.services.business_rules import BusinessRuleError
from app.services.business_service import BusinessService

router = APIRouter(prefix="/meetings", tags=["Meetings"])


@router.get("", response_model=PaginatedResponse[MeetingResponse])
def list_meetings(
    customer_id: str | None = Query(default=None),
    status: MeetingStatus | None = Query(default=None),
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        return service.list_meetings(
            membership["id"],
            customer_id=customer_id,
            status=status,
            date_from=date_from,
            date_to=date_to,
            page=page,
            page_size=page_size,
        )
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.get("/{meeting_id}", response_model=MeetingResponse)
def get_meeting(
    meeting_id: str,
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        return service.get_meeting(membership["id"], meeting_id)
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("", response_model=MeetingResponse, status_code=201)
def create_meeting(
    payload: MeetingCreate,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        return service.create_meeting(membership["id"], session["user"]["id"], payload)
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.patch("/{meeting_id}", response_model=MeetingResponse)
def update_meeting(
    meeting_id: str,
    payload: MeetingUpdate,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        return service.update_meeting(
            membership["id"], meeting_id, payload, actor_user_id=session["user"]["id"]
        )
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.delete("/{meeting_id}", status_code=204)
def delete_meeting(
    meeting_id: str,
    _csrf: None = Depends(verify_csrf_origin),
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        service.delete_meeting(membership["id"], meeting_id)
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    return Response(status_code=204)
