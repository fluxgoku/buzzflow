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
    PaymentCreate,
    PaymentResponse,
    PaymentStatus,
    PaymentUpdate,
)
from app.services.business_rules import BusinessRuleError
from app.services.business_service import BusinessService

router = APIRouter(prefix="/payments", tags=["Payments"])


@router.get("", response_model=PaginatedResponse[PaymentResponse])
def list_payments(
    invoice_id: str | None = Query(default=None),
    customer_id: str | None = Query(default=None),
    status: PaymentStatus | None = Query(default=None),
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        return service.list_payments(
            membership["id"],
            invoice_id=invoice_id,
            customer_id=customer_id,
            status=status,
            date_from=date_from,
            date_to=date_to,
            page=page,
            page_size=page_size,
        )
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.get("/{payment_id}", response_model=PaymentResponse)
def get_payment(
    payment_id: str,
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        return service.get_payment(membership["id"], payment_id)
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("", response_model=PaymentResponse, status_code=201)
def create_payment(
    payload: PaymentCreate,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        return service.create_payment(membership["id"], session["user"]["id"], payload)
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.patch("/{payment_id}", response_model=PaymentResponse)
def update_payment(
    payment_id: str,
    payload: PaymentUpdate,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        return service.update_payment(
            membership["id"], payment_id, payload, actor_user_id=session["user"]["id"]
        )
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.delete("/{payment_id}", status_code=204)
def delete_payment(
    payment_id: str,
    _csrf: None = Depends(verify_csrf_origin),
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        service.delete_payment(membership["id"], payment_id)
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    return Response(status_code=204)
