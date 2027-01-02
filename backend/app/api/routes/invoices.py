from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Response

from app.api.deps import (
    get_business_service,
    get_current_session,
    require_workspace_access,
    verify_csrf_origin,
)
from app.schemas.business import (
    InvoiceCreate,
    InvoiceResponse,
    InvoiceStatus,
    InvoiceUpdate,
    PaginatedResponse,
)
from app.services.business_rules import BusinessRuleError
from app.services.business_service import BusinessService

router = APIRouter(prefix="/invoices", tags=["Invoices"])


@router.get("", response_model=PaginatedResponse[InvoiceResponse])
def list_invoices(
    customer_id: str | None = Query(default=None),
    status: InvoiceStatus | None = Query(default=None),
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    search: str | None = Query(default=None, max_length=120),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        return service.list_invoices(
            membership["id"],
            customer_id=customer_id,
            status=status,
            date_from=date_from,
            date_to=date_to,
            search=search,
            page=page,
            page_size=page_size,
        )
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.get("/{invoice_id}", response_model=InvoiceResponse)
def get_invoice(
    invoice_id: str,
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        return service.get_invoice(membership["id"], invoice_id)
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("", response_model=InvoiceResponse, status_code=201)
def create_invoice(
    payload: InvoiceCreate,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        return service.create_invoice(membership["id"], session["user"]["id"], payload)
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.patch("/{invoice_id}", response_model=InvoiceResponse)
def update_invoice(
    invoice_id: str,
    payload: InvoiceUpdate,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        return service.update_invoice(
            membership["id"], invoice_id, payload, actor_user_id=session["user"]["id"]
        )
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.delete("/{invoice_id}", status_code=204)
def delete_invoice(
    invoice_id: str,
    _csrf: None = Depends(verify_csrf_origin),
    membership: dict = Depends(require_workspace_access),
    service: BusinessService = Depends(get_business_service),
):
    try:
        service.delete_invoice(membership["id"], invoice_id)
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    return Response(status_code=204)
