from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Response

from app.api.deps import (
    get_business_service,
    get_current_session,
    require_workspace_access,
    verify_csrf_origin,
)
from app.schemas.business import (
    CustomerCreate,
    CustomerResponse,
    CustomerStatus,
    CustomerUpdate,
    PaginatedResponse,
)
from app.services.business_rules import BusinessRuleError
from app.services.business_service import BusinessService

router = APIRouter(prefix="/customers", tags=["Customers"])


@router.get("", response_model=PaginatedResponse[CustomerResponse])
def list_customers(
    search: str | None = Query(default=None, max_length=120),
    status: CustomerStatus | None = Query(default=None),
    sort: str = Query(default="created_desc"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    return service.list_customers(
        membership["id"],
        search=search,
        status=status,
        sort=sort,
        page=page,
        page_size=page_size,
    )


@router.get("/{customer_id}", response_model=CustomerResponse)
def get_customer(
    customer_id: str,
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        return service.get_customer(membership["id"], customer_id)
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("", response_model=CustomerResponse, status_code=201)
def create_customer(
    payload: CustomerCreate,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        return service.create_customer(membership["id"], session["user"]["id"], payload)
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.patch("/{customer_id}", response_model=CustomerResponse)
def update_customer(
    customer_id: str,
    payload: CustomerUpdate,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        return service.update_customer(
            membership["id"], customer_id, payload, actor_user_id=session["user"]["id"]
        )
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.delete("/{customer_id}", status_code=204)
def delete_customer(
    customer_id: str,
    _csrf: None = Depends(verify_csrf_origin),
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        service.delete_customer(membership["id"], customer_id)
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    return Response(status_code=204)
