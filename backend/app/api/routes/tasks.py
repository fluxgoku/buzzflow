from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Response

from app.api.deps import (
    get_business_service,
    get_current_session,
    require_workspace_access,
    verify_csrf_origin,
)
from app.schemas.business import (
    PaginatedResponse,
    TaskCreate,
    TaskPriority,
    TaskResponse,
    TaskStatus,
    TaskUpdate,
)
from app.services.business_rules import BusinessRuleError
from app.services.business_service import BusinessService

router = APIRouter(prefix="/tasks", tags=["Tasks"])


@router.get("", response_model=PaginatedResponse[TaskResponse])
def list_tasks(
    customer_id: str | None = Query(default=None),
    status: TaskStatus | None = Query(default=None),
    priority: TaskPriority | None = Query(default=None),
    due_from: str | None = Query(default=None),
    due_to: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        return service.list_tasks(
            membership["id"],
            customer_id=customer_id,
            status=status,
            priority=priority,
            due_from=due_from,
            due_to=due_to,
            page=page,
            page_size=page_size,
        )
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.get("/{task_id}", response_model=TaskResponse)
def get_task(
    task_id: str,
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        return service.get_task(membership["id"], task_id)
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("", response_model=TaskResponse, status_code=201)
def create_task(
    payload: TaskCreate,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        return service.create_task(membership["id"], session["user"]["id"], payload)
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.patch("/{task_id}", response_model=TaskResponse)
def update_task(
    task_id: str,
    payload: TaskUpdate,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        return service.update_task(
            membership["id"], task_id, payload, actor_user_id=session["user"]["id"]
        )
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.delete("/{task_id}", status_code=204)
def delete_task(
    task_id: str,
    _csrf: None = Depends(verify_csrf_origin),
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        service.delete_task(membership["id"], task_id)
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    return Response(status_code=204)
