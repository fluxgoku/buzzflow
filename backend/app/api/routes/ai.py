from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response

from app.api.deps import get_current_session, require_workspace_access, verify_csrf_origin
from app.schemas.ai import (
    AiAnalyticsRequest,
    AiAssistantRequest,
    AiCustomerDraftRequest,
    AiFeature,
    AiHistoryListResponse,
    AiInteractionResponse,
    AiInvoiceFollowupRequest,
    AiMeetingSummaryRequest,
    AiStatusResponse,
    AiTaskPrioritizationRequest,
)
from app.services.ai_service import AiService, AiServiceError

router = APIRouter(prefix="/api/v1/ai", tags=["AI Assistant"])


def get_ai_service(request: Request) -> AiService:
    return request.app.state.ai_service


@router.get("/status", response_model=AiStatusResponse)
def get_ai_status(
    _membership: dict = Depends(require_workspace_access),
    service: AiService = Depends(get_ai_service),
):
    return service.status()


@router.post("/assistant", response_model=AiInteractionResponse)
def ask_assistant(
    payload: AiAssistantRequest,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: AiService = Depends(get_ai_service),
):
    try:
        return service.ask_assistant(membership["id"], session["user"]["id"], payload.prompt)
    except AiServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/invoice-followup", response_model=AiInteractionResponse)
def invoice_followup(
    payload: AiInvoiceFollowupRequest,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: AiService = Depends(get_ai_service),
):
    try:
        return service.draft_invoice_followup(
            membership["id"],
            session["user"]["id"],
            invoice_id=payload.invoice_id,
            tone=payload.tone,
            extra_context=payload.extra_context,
        )
    except AiServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/customer-draft", response_model=AiInteractionResponse)
def customer_draft(
    payload: AiCustomerDraftRequest,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: AiService = Depends(get_ai_service),
):
    try:
        return service.draft_customer_message(
            membership["id"],
            session["user"]["id"],
            customer_id=payload.customer_id,
            purpose=payload.purpose,
            tone=payload.tone,
        )
    except AiServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/meeting-summary", response_model=AiInteractionResponse)
def meeting_summary(
    payload: AiMeetingSummaryRequest,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: AiService = Depends(get_ai_service),
):
    try:
        return service.summarize_meeting(
            membership["id"],
            session["user"]["id"],
            meeting_id=payload.meeting_id,
            notes=payload.notes,
        )
    except AiServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/task-prioritization", response_model=AiInteractionResponse)
def task_prioritization(
    payload: AiTaskPrioritizationRequest,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: AiService = Depends(get_ai_service),
):
    try:
        return service.prioritize_tasks(
            membership["id"], session["user"]["id"], focus=payload.focus
        )
    except AiServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/business-insights", response_model=AiInteractionResponse)
def business_insights(
    payload: AiAnalyticsRequest,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: AiService = Depends(get_ai_service),
):
    try:
        return service.business_insights(
            membership["id"],
            session["user"]["id"],
            period=payload.period,
            focus=payload.focus,
        )
    except AiServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/revenue-analysis", response_model=AiInteractionResponse)
def revenue_analysis(
    payload: AiAnalyticsRequest,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: AiService = Depends(get_ai_service),
):
    try:
        return service.revenue_analysis(
            membership["id"],
            session["user"]["id"],
            period=payload.period,
            focus=payload.focus,
        )
    except AiServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/recommendations", response_model=AiInteractionResponse)
def recommendations(
    payload: AiAnalyticsRequest,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: AiService = Depends(get_ai_service),
):
    try:
        return service.recommendations(
            membership["id"],
            session["user"]["id"],
            period=payload.period,
            focus=payload.focus,
        )
    except AiServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.get("/history", response_model=AiHistoryListResponse)
def list_ai_history(
    feature: AiFeature | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: AiService = Depends(get_ai_service),
):
    return service.list_history(
        workspace_id=membership["id"],
        user_id=session["user"]["id"],
        feature=feature,
        limit=limit,
        offset=offset,
    )


@router.delete("/history/{interaction_id}", status_code=204)
def delete_ai_history_item(
    interaction_id: str,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: AiService = Depends(get_ai_service),
):
    try:
        deleted = service.delete_interaction(
            workspace_id=membership["id"],
            user_id=session["user"]["id"],
            interaction_id=interaction_id,
        )
    except AiServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    if not deleted:
        raise HTTPException(status_code=404, detail="AI interaction not found.")
    return Response(status_code=204)
