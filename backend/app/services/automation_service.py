from __future__ import annotations

import json
import logging
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.core.events import ALLOWED_EVENT_TYPES, InternalEvent
from app.core.task_config import (
    NonRetryableTaskError,
    RetryableTaskError,
    sanitize_error_code,
    sanitize_error_message,
    sanitize_result_metadata,
)
from app.db.business_db import BusinessDatabase
from app.models.sqlalchemy_models import AutomationExecution, AutomationWorkflow
from app.services.activepieces_adapter import ActivePiecesAdapter, is_valid_flow_id
from app.services.notification_service import NotificationService

logger = logging.getLogger("buzzflow.automation")

ALLOWED_TRIGGER_TYPES: frozenset[str] = ALLOWED_EVENT_TYPES | frozenset(
    {"schedule.reminders", "webhook.inbound"}
)
ALLOWED_EXECUTION_STATUSES: frozenset[str] = frozenset(
    {"PENDING", "STARTED", "RETRY", "SUCCESS", "FAILURE", "SKIPPED"}
)
MAX_WORKFLOW_CONFIG_BYTES = 4096


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat()


def _sanitize_config_json(config: dict[str, Any] | None) -> str | None:
    if not config:
        return None
    raw = json.dumps(config, default=str)
    if len(raw.encode("utf-8")) > MAX_WORKFLOW_CONFIG_BYTES:
        raise ValueError(
            f"Workflow configuration exceeds maximum allowed size ({MAX_WORKFLOW_CONFIG_BYTES} bytes)."
        )
    cleaned = sanitize_result_metadata(config) or {}
    return json.dumps(cleaned)


def _parse_json_obj(raw: str | None) -> dict[str, Any]:
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        return {}


def _serialize_workflow(row: AutomationWorkflow) -> dict[str, Any]:
    return {
        "id": row.id,
        "name": row.name,
        "description": row.description,
        "trigger_type": row.trigger_type,
        "category": row.category,
        "enabled": bool(row.enabled),
        "activepieces_flow_id": row.activepieces_flow_id,
        "config": _parse_json_obj(row.config_json),
        "execution_count": int(row.execution_count or 0),
        "last_status": row.last_status,
        "last_run_at": _iso(row.last_run_at),
        "created_at": _iso(row.created_at),
        "updated_at": _iso(row.updated_at),
    }


def _serialize_execution(row: AutomationExecution, workflow_name: str | None = None) -> dict[str, Any]:
    return {
        "id": row.id,
        "workflow_id": row.workflow_id,
        "workflow_name": workflow_name,
        "job_task_id": row.job_task_id,
        "event_id": row.event_id,
        "trigger_type": row.trigger_type,
        "status": row.status,
        "attempts": int(row.attempts or 0),
        "error_code": row.error_code,
        "error_message": row.error_message,
        "metadata": _parse_json_obj(row.metadata_json),
        "started_at": _iso(row.started_at),
        "completed_at": _iso(row.completed_at),
        "created_at": _iso(row.created_at),
        "updated_at": _iso(row.updated_at),
    }


class AutomationService:
    """
    Workspace-isolated automation workflow registry, execution tracker,
    event handler, and ActivePieces trigger orchestrator.
    """

    def __init__(
        self,
        business_db: BusinessDatabase,
        notification_service: NotificationService,
        activepieces: ActivePiecesAdapter,
    ) -> None:
        self._db = business_db
        self._notifications = notification_service
        self._activepieces = activepieces

    @property
    def activepieces_configured(self) -> bool:
        return self._activepieces.is_configured

    # ------------------------------------------------------------------
    # Workflow CRUD
    # ------------------------------------------------------------------

    def list_workflows(
        self,
        workspace_id: str,
        *,
        trigger_type: str | None = None,
        enabled: bool | None = None,
    ) -> list[dict[str, Any]]:
        filters = [AutomationWorkflow.workspace_id == workspace_id]
        if trigger_type:
            filters.append(AutomationWorkflow.trigger_type == trigger_type.strip())
        if enabled is not None:
            filters.append(AutomationWorkflow.enabled == bool(enabled))
        with self._db.session() as session:
            rows = (
                session.scalars(
                    select(AutomationWorkflow)
                    .where(*filters)
                    .order_by(AutomationWorkflow.created_at.desc())
                )
                .all()
            )
            return [_serialize_workflow(r) for r in rows]

    def get_workflow(self, workspace_id: str, workflow_id: str) -> dict[str, Any] | None:
        with self._db.session() as session:
            row = session.scalar(
                select(AutomationWorkflow).where(
                    AutomationWorkflow.id == workflow_id,
                    AutomationWorkflow.workspace_id == workspace_id,
                )
            )
            return _serialize_workflow(row) if row is not None else None

    def create_workflow(
        self,
        *,
        workspace_id: str,
        created_by_user_id: str | None,
        name: str,
        description: str = "",
        trigger_type: str,
        category: str = "system",
        enabled: bool = True,
        activepieces_flow_id: str | None = None,
        config: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        clean_trigger = trigger_type.strip()
        if clean_trigger not in ALLOWED_TRIGGER_TYPES:
            raise ValueError("Unsupported trigger_type.")
        clean_name = name.strip()[:160]
        if not clean_name:
            raise ValueError("Workflow name is required.")
        clean_flow = activepieces_flow_id.strip() if activepieces_flow_id and activepieces_flow_id.strip() else None
        if clean_flow is not None and not is_valid_flow_id(clean_flow):
            raise ValueError("Invalid ActivePieces flow identifier format.")
        config_json = _sanitize_config_json(config)
        now = _utcnow()

        with self._db.session() as session:
            row = AutomationWorkflow(
                id=str(uuid.uuid4()),
                workspace_id=workspace_id,
                created_by_user_id=created_by_user_id,
                name=clean_name,
                description=description.strip()[:500],
                trigger_type=clean_trigger,
                category=category.strip().lower()[:40] or "system",
                enabled=bool(enabled),
                activepieces_flow_id=clean_flow,
                config_json=config_json,
                execution_count=0,
                last_status=None,
                last_run_at=None,
                created_at=now,
                updated_at=now,
            )
            session.add(row)
            try:
                session.commit()
            except IntegrityError as exc:
                session.rollback()
                raise ValueError("A workflow with this name already exists in this workspace.") from exc
            session.refresh(row)
            return _serialize_workflow(row)

    def update_workflow(
        self,
        workspace_id: str,
        workflow_id: str,
        *,
        name: str | None = None,
        description: str | None = None,
        trigger_type: str | None = None,
        category: str | None = None,
        enabled: bool | None = None,
        activepieces_flow_id: str | None = None,
        update_flow_id: bool = False,
        config: dict[str, Any] | None = None,
    ) -> dict[str, Any] | None:
        with self._db.session() as session:
            row = session.scalar(
                select(AutomationWorkflow).where(
                    AutomationWorkflow.id == workflow_id,
                    AutomationWorkflow.workspace_id == workspace_id,
                )
            )
            if row is None:
                return None
            if name is not None:
                clean_name = name.strip()[:160]
                if not clean_name:
                    raise ValueError("Workflow name cannot be empty.")
                row.name = clean_name
            if description is not None:
                row.description = description.strip()[:500]
            if trigger_type is not None:
                clean_trigger = trigger_type.strip()
                if clean_trigger not in ALLOWED_TRIGGER_TYPES:
                    raise ValueError("Unsupported trigger_type.")
                row.trigger_type = clean_trigger
            if category is not None:
                row.category = category.strip().lower()[:40] or "system"
            if enabled is not None:
                row.enabled = bool(enabled)
            if update_flow_id:
                clean_flow = (
                    activepieces_flow_id.strip()
                    if activepieces_flow_id and activepieces_flow_id.strip()
                    else None
                )
                if clean_flow is not None and not is_valid_flow_id(clean_flow):
                    raise ValueError("Invalid ActivePieces flow identifier format.")
                row.activepieces_flow_id = clean_flow
            if config is not None:
                row.config_json = _sanitize_config_json(config)
            row.updated_at = _utcnow()
            try:
                session.commit()
            except IntegrityError as exc:
                session.rollback()
                raise ValueError("A workflow with this name already exists in this workspace.") from exc
            session.refresh(row)
            return _serialize_workflow(row)

    def delete_workflow(self, workspace_id: str, workflow_id: str) -> bool:
        with self._db.session() as session:
            row = session.scalar(
                select(AutomationWorkflow).where(
                    AutomationWorkflow.id == workflow_id,
                    AutomationWorkflow.workspace_id == workspace_id,
                )
            )
            if row is None:
                return False
            session.delete(row)
            session.commit()
            return True

    # ------------------------------------------------------------------
    # Execution History
    # ------------------------------------------------------------------

    def list_executions(
        self,
        workspace_id: str,
        *,
        workflow_id: str | None = None,
        status: str | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> dict[str, Any]:
        safe_limit = min(100, max(1, int(limit)))
        safe_offset = max(0, int(offset))
        filters = [AutomationExecution.workspace_id == workspace_id]
        if workflow_id:
            filters.append(AutomationExecution.workflow_id == workflow_id)
        if status:
            norm = status.strip().upper()
            if norm not in ALLOWED_EXECUTION_STATUSES:
                raise ValueError("Invalid execution status filter.")
            filters.append(AutomationExecution.status == norm)

        with self._db.session() as session:
            total = (
                session.scalar(select(func.count(AutomationExecution.id)).where(*filters)) or 0
            )
            rows = (
                session.scalars(
                    select(AutomationExecution)
                    .where(*filters)
                    .order_by(AutomationExecution.created_at.desc(), AutomationExecution.id.desc())
                    .limit(safe_limit)
                    .offset(safe_offset)
                )
                .all()
            )
            wf_ids = {r.workflow_id for r in rows if r.workflow_id}
            wf_names = (
                dict(
                    session.execute(
                        select(AutomationWorkflow.id, AutomationWorkflow.name).where(
                            AutomationWorkflow.workspace_id == workspace_id,
                            AutomationWorkflow.id.in_(wf_ids),
                        )
                    ).all()
                )
                if wf_ids
                else {}
            )
            return {
                "items": [_serialize_execution(r, wf_names.get(r.workflow_id or "")) for r in rows],
                "total": int(total),
                "limit": safe_limit,
                "offset": safe_offset,
            }

    # ------------------------------------------------------------------
    # Internal Event -> Workflow Execution (Idempotent)
    # ------------------------------------------------------------------

    def _execute_single_workflow(
        self,
        *,
        workflow: AutomationWorkflow,
        trigger_type: str,
        event_id: str | None,
        dedupe_key: str,
        occurred_at: str,
        payload: dict[str, Any],
        notify_user_id: str | None,
        job_task_id: str | None = None,
    ) -> dict[str, Any]:
        now = _utcnow()
        clean_dedupe = dedupe_key[:180]
        with self._db.session() as session:
            existing = session.scalar(
                select(AutomationExecution).where(
                    AutomationExecution.workspace_id == workflow.workspace_id,
                    AutomationExecution.dedupe_key == clean_dedupe,
                )
            )
            if existing is not None:
                return {"duplicate": True, "execution": _serialize_execution(existing, workflow.name)}

            exec_row = AutomationExecution(
                id=str(uuid.uuid4()),
                workspace_id=workflow.workspace_id,
                workflow_id=workflow.id,
                job_task_id=job_task_id,
                event_id=event_id,
                trigger_type=trigger_type,
                dedupe_key=clean_dedupe,
                status="STARTED",
                attempts=1,
                error_code=None,
                error_message=None,
                metadata_json=None,
                started_at=now,
                completed_at=None,
                created_at=now,
                updated_at=now,
            )
            session.add(exec_row)
            try:
                session.commit()
            except IntegrityError:
                session.rollback()
                existing = session.scalar(
                    select(AutomationExecution).where(
                        AutomationExecution.workspace_id == workflow.workspace_id,
                        AutomationExecution.dedupe_key == clean_dedupe,
                    )
                )
                return {
                    "duplicate": True,
                    "execution": _serialize_execution(existing, workflow.name) if existing else None,
                }
            exec_id = exec_row.id

        status = "SUCCESS"
        error_code: str | None = None
        error_message: str | None = None
        result_meta: dict[str, Any] = {"mode": "internal"}

        try:
            if workflow.activepieces_flow_id:
                if self._activepieces.is_configured:
                    ap_res = self._activepieces.trigger_flow(
                        flow_id=workflow.activepieces_flow_id,
                        workflow_id=workflow.id,
                        event_id=event_id,
                        event_type=trigger_type,
                        occurred_at=occurred_at,
                        payload=payload,
                    )
                    result_meta = {
                        "mode": "activepieces",
                        "http_status": ap_res["http_status"],
                        "flow_id": ap_res["flow_id"],
                    }
                else:
                    status = "SKIPPED"
                    error_code = "ActivePiecesUnconfigured"
                    error_message = "ActivePieces is not configured; workflow trigger skipped."
                    result_meta = {"mode": "activepieces_unconfigured"}
            else:
                result_meta = {"mode": "internal", "event_type": trigger_type}
        except (RetryableTaskError, NonRetryableTaskError) as exc:
            status = "FAILURE"
            error_code = exc.error_code
            error_message = sanitize_error_message(exc)
            result_meta = {"retryable": isinstance(exc, RetryableTaskError)}
        except Exception as exc:
            status = "FAILURE"
            error_code = sanitize_error_code(exc)
            error_message = sanitize_error_message(exc)

        done_at = _utcnow()
        with self._db.session() as session:
            row = session.get(AutomationExecution, exec_id)
            wf = session.get(AutomationWorkflow, workflow.id)
            if row is not None:
                row.status = status
                row.error_code = error_code
                row.error_message = error_message
                row.metadata_json = json.dumps(sanitize_result_metadata(result_meta) or {})
                row.completed_at = done_at
                row.updated_at = done_at
            if wf is not None:
                wf.execution_count += 1
                wf.last_status = status
                wf.last_run_at = done_at
                wf.updated_at = done_at
            session.commit()
            if row is not None:
                session.refresh(row)
                serialized = _serialize_execution(row, workflow.name)
            else:
                serialized = {"id": exec_id, "status": status}

        if status == "FAILURE" and notify_user_id:
            try:
                self._notifications.create_notification(
                    workspace_id=workflow.workspace_id,
                    recipient_user_id=notify_user_id,
                    title=f"Automation failed: {workflow.name}",
                    message=error_message or "Workflow execution failed.",
                    notification_type="error",
                    category="system",
                    priority="high",
                    dedupe_key=f"auto_fail:{exec_id}",
                    metadata={"href": "/automation", "workflow_id": workflow.id},
                )
            except Exception as exc:
                logger.warning("Failed to send failure notification (%s).", type(exc).__name__)

        return {"duplicate": False, "execution": serialized}

    def process_event(
        self,
        event: InternalEvent,
        *,
        job_task_id: str | None = None,
    ) -> dict[str, Any]:
        with self._db.session() as session:
            workflows = (
                session.scalars(
                    select(AutomationWorkflow).where(
                        AutomationWorkflow.workspace_id == event.workspace_id,
                        AutomationWorkflow.trigger_type == event.event_type,
                        AutomationWorkflow.enabled.is_(True),
                    )
                )
                .all()
            )
            # Detach copy of needed fields safely.
            wf_list = list(workflows)

        executed = 0
        duplicates = 0
        failed = 0
        for wf in wf_list:
            res = self._execute_single_workflow(
                workflow=wf,
                trigger_type=event.event_type,
                event_id=event.event_id,
                dedupe_key=f"wf:{wf.id}:evt:{event.event_id}",
                occurred_at=event.occurred_at,
                payload=event.payload,
                notify_user_id=event.actor_user_id or wf.created_by_user_id,
                job_task_id=job_task_id,
            )
            if res["duplicate"]:
                duplicates += 1
            else:
                executed += 1
                if res["execution"].get("status") == "FAILURE":
                    failed += 1
        return {
            "workflows_matched": len(wf_list),
            "executed": executed,
            "duplicates": duplicates,
            "failed": failed,
        }

    def trigger_workflow_manual(
        self,
        workspace_id: str,
        workflow_id: str,
        *,
        actor_user_id: str | None = None,
    ) -> dict[str, Any] | None:
        with self._db.session() as session:
            wf = session.scalar(
                select(AutomationWorkflow).where(
                    AutomationWorkflow.id == workflow_id,
                    AutomationWorkflow.workspace_id == workspace_id,
                )
            )
            if wf is None:
                return None

        manual_id = f"manual-{uuid.uuid4().hex[:16]}"
        res = self._execute_single_workflow(
            workflow=wf,
            trigger_type=wf.trigger_type,
            event_id=manual_id,
            dedupe_key=f"manual:{wf.id}:{manual_id}",
            occurred_at=_utcnow().isoformat(),
            payload={"manual_trigger": True},
            notify_user_id=actor_user_id or wf.created_by_user_id,
        )
        return res["execution"]

    def handle_inbound_webhook(
        self,
        *,
        workflow_id: str,
        event_id: str,
        event_type: str,
        payload: dict[str, Any],
    ) -> tuple[dict[str, Any], int]:
        """
        Process a signature-verified inbound webhook strictly bound to the
        registered AutomationWorkflow record (never trusts external workspace_id).
        """
        with self._db.session() as session:
            wf = session.get(AutomationWorkflow, workflow_id)
        if wf is None:
            return {"detail": "Workflow not found."}, 404
        if not wf.enabled:
            return {"detail": "Workflow is disabled.", "status": "SKIPPED"}, 202

        res = self._execute_single_workflow(
            workflow=wf,
            trigger_type=event_type or "webhook.inbound",
            event_id=event_id,
            dedupe_key=f"wh:{wf.id}:{event_id}",
            occurred_at=_utcnow().isoformat(),
            payload=payload,
            notify_user_id=wf.created_by_user_id,
        )
        if res["duplicate"]:
            return {"status": "DUPLICATE", "execution": res["execution"]}, 200
        return {"status": res["execution"]["status"], "execution": res["execution"]}, 202
