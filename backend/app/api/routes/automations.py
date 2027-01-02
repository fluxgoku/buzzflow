from __future__ import annotations

import json

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse

from app.api.deps import get_current_session, require_workspace_access, verify_csrf_origin
from app.core.config import Settings
from app.core.events import ALLOWED_EVENT_TYPES
from app.core.task_config import is_valid_task_id
from app.core.webhook_security import WebhookAuthError, verify_webhook_signature
from app.schemas.automations import (
    ExecutionListResponse,
    ExecutionResponse,
    ExecutionStatus,
    ReminderRunResponse,
    WorkflowCreateRequest,
    WorkflowListResponse,
    WorkflowResponse,
    WorkflowUpdateRequest,
)
from app.services.automation_service import AutomationService
from app.services.reminder_service import ReminderService

router = APIRouter(prefix="/api/v1/automations", tags=["Automations"])
webhook_router = APIRouter(prefix="/api/v1/webhooks", tags=["Webhooks"])


def get_automation_service(request: Request) -> AutomationService:
    return request.app.state.automation_service


def get_reminder_service(request: Request) -> ReminderService:
    return request.app.state.reminder_service


@router.get("", response_model=WorkflowListResponse)
def list_workflows(
    trigger_type: str | None = Query(default=None, max_length=60),
    enabled: bool | None = Query(default=None),
    membership: dict = Depends(require_workspace_access),
    service: AutomationService = Depends(get_automation_service),
):
    items = service.list_workflows(
        membership["id"], trigger_type=trigger_type, enabled=enabled
    )
    return {
        "items": items,
        "activepieces_configured": service.activepieces_configured,
    }


@router.post("", response_model=WorkflowResponse, status_code=201)
def create_workflow(
    payload: WorkflowCreateRequest,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: AutomationService = Depends(get_automation_service),
):
    try:
        return service.create_workflow(
            workspace_id=membership["id"],
            created_by_user_id=session["user"]["id"],
            name=payload.name,
            description=payload.description,
            trigger_type=payload.trigger_type,
            category=payload.category,
            enabled=payload.enabled,
            activepieces_flow_id=payload.activepieces_flow_id,
            config=payload.config,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/executions", response_model=ExecutionListResponse)
def list_executions(
    workflow_id: str | None = Query(default=None, max_length=64),
    status: ExecutionStatus | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    membership: dict = Depends(require_workspace_access),
    service: AutomationService = Depends(get_automation_service),
):
    try:
        return service.list_executions(
            membership["id"],
            workflow_id=workflow_id,
            status=status,
            limit=limit,
            offset=offset,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/reminders/run", response_model=ReminderRunResponse)
def run_reminders(
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    reminder_service: ReminderService = Depends(get_reminder_service),
):
    """Run idempotent workspace reminders for invoices, meetings, and tasks."""
    return reminder_service.run_workspace_reminders(
        membership["id"], recipient_user_id=session["user"]["id"]
    )


@router.patch("/{workflow_id}", response_model=WorkflowResponse)
def update_workflow(
    workflow_id: str,
    payload: WorkflowUpdateRequest,
    _csrf: None = Depends(verify_csrf_origin),
    membership: dict = Depends(require_workspace_access),
    service: AutomationService = Depends(get_automation_service),
):
    if not is_valid_task_id(workflow_id):
        raise HTTPException(status_code=400, detail="Invalid workflow identifier format.")
    fields_set = payload.model_fields_set
    try:
        updated = service.update_workflow(
            membership["id"],
            workflow_id,
            name=payload.name,
            description=payload.description,
            trigger_type=payload.trigger_type,
            category=payload.category,
            enabled=payload.enabled,
            activepieces_flow_id=payload.activepieces_flow_id,
            update_flow_id="activepieces_flow_id" in fields_set,
            config=payload.config,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if updated is None:
        raise HTTPException(status_code=404, detail="Workflow not found.")
    return updated


@router.delete("/{workflow_id}", status_code=204)
def delete_workflow(
    workflow_id: str,
    _csrf: None = Depends(verify_csrf_origin),
    membership: dict = Depends(require_workspace_access),
    service: AutomationService = Depends(get_automation_service),
):
    if not is_valid_task_id(workflow_id):
        raise HTTPException(status_code=400, detail="Invalid workflow identifier format.")
    deleted = service.delete_workflow(membership["id"], workflow_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Workflow not found.")
    return Response(status_code=204)


@router.post("/{workflow_id}/trigger", response_model=ExecutionResponse)
def trigger_workflow(
    workflow_id: str,
    _csrf: None = Depends(verify_csrf_origin),
    session: dict = Depends(get_current_session),
    membership: dict = Depends(require_workspace_access),
    service: AutomationService = Depends(get_automation_service),
):
    if not is_valid_task_id(workflow_id):
        raise HTTPException(status_code=400, detail="Invalid workflow identifier format.")
    execution = service.trigger_workflow_manual(
        membership["id"],
        workflow_id,
        actor_user_id=session["user"]["id"],
    )
    if execution is None:
        raise HTTPException(status_code=404, detail="Workflow not found.")
    return execution


async def _read_bounded_body(request: Request, max_bytes: int) -> bytes:
    """
    Read an inbound HTTP body incrementally with a hard byte ceiling.
    Stops immediately and raises HTTP 413 once `max_bytes` is exceeded so
    untrusted callers cannot force unbounded in-memory buffering.
    """
    content_length = request.headers.get("content-length")
    if content_length is not None:
        try:
            declared = int(content_length.strip())
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid Content-Length header.")
        if declared < 0:
            raise HTTPException(status_code=400, detail="Invalid Content-Length header.")
        if declared > max_bytes:
            raise HTTPException(
                status_code=413, detail="Webhook payload exceeds maximum allowed size."
            )

    buf = bytearray()
    async for chunk in request.stream():
        if not chunk:
            continue
        buf.extend(chunk)
        if len(buf) > max_bytes:
            raise HTTPException(
                status_code=413, detail="Webhook payload exceeds maximum allowed size."
            )
    return bytes(buf)


@webhook_router.post("/automation/{workflow_id}")
async def inbound_automation_webhook(
    workflow_id: str,
    request: Request,
    service: AutomationService = Depends(get_automation_service),
):
    """
    HMAC-SHA256 authenticated inbound webhook endpoint.
    - Fails closed (503) if AUTOMATION_WEBHOOK_SECRET is unset.
    - Bounded streaming request-body read (never buffers unlimited input).
    - Constant-time signature verification + replay timestamp check.
    - NEVER trusts externally supplied workspace_id or user_id.
    """
    if not is_valid_task_id(workflow_id):
        raise HTTPException(status_code=400, detail="Invalid workflow identifier format.")

    settings: Settings = request.app.state.settings
    max_bytes = max(1024, int(settings.automation_webhook_max_bytes))
    raw_body = await _read_bounded_body(request, max_bytes)

    try:
        verify_webhook_signature(
            secret=settings.automation_webhook_secret,
            raw_body=raw_body,
            signature_header=request.headers.get("x-buzzflow-signature"),
            timestamp_header=request.headers.get("x-buzzflow-timestamp"),
            replay_window_seconds=settings.automation_webhook_replay_window_seconds,
        )
    except WebhookAuthError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    try:
        parsed = json.loads(raw_body.decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Malformed JSON webhook payload.") from exc
    if not isinstance(parsed, dict):
        raise HTTPException(status_code=400, detail="Webhook payload must be a JSON object.")

    event_id = str(parsed.get("event_id") or "").strip()
    if not event_id or not is_valid_task_id(event_id):
        raise HTTPException(status_code=400, detail="Valid 'event_id' is required.")

    event_type = str(parsed.get("event_type") or "webhook.inbound").strip()
    if event_type != "webhook.inbound" and event_type not in ALLOWED_EVENT_TYPES:
        raise HTTPException(status_code=400, detail="Unsupported webhook event_type.")

    inner_payload = parsed.get("payload")
    if inner_payload is None:
        inner_payload = {}
    if not isinstance(inner_payload, dict):
        raise HTTPException(status_code=400, detail="Webhook 'payload' must be a JSON object.")

    # Deliberately ignore any externally supplied workspace_id / user_id keys.
    body, status_code = service.handle_inbound_webhook(
        workflow_id=workflow_id,
        event_id=event_id,
        event_type=event_type,
        payload=inner_payload,
    )
    return JSONResponse(status_code=status_code, content=body)
