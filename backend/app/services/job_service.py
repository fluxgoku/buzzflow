from __future__ import annotations

import json
import logging
import uuid
from datetime import datetime, timezone
from typing import Any

from celery import Celery
from sqlalchemy import func, select

from app.core.celery_app import is_broker_configured
from app.core.task_config import (
    BrokerUnavailableError,
    VALID_JOB_STATUSES,
    is_valid_task_id,
    sanitize_error_code,
    sanitize_error_message,
    sanitize_result_metadata,
)
from app.db.business_db import BusinessDatabase
from app.models.sqlalchemy_models import BackgroundJob

logger = logging.getLogger("buzzflow.jobs")


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _to_iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat()


def _serialize_job(job: BackgroundJob) -> dict[str, Any]:
    parsed_meta: dict[str, Any] | None = None
    if job.result_meta:
        try:
            loaded = json.loads(job.result_meta)
            parsed_meta = loaded if isinstance(loaded, dict) else {"value": loaded}
        except Exception:
            parsed_meta = None

    return {
        "task_id": job.task_id,
        "task_name": job.task_name,
        "status": job.status,
        "attempts": job.attempts,
        "max_retries": job.max_retries,
        "result_meta": parsed_meta,
        "error_code": job.error_code,
        "error_message": job.error_message,
        "created_at": _to_iso(job.created_at),
        "started_at": _to_iso(job.started_at),
        "completed_at": _to_iso(job.completed_at),
        "updated_at": _to_iso(job.updated_at),
    }


class JobService:
    """
    Persistent, strictly workspace-scoped lifecycle store for Celery jobs.
    Reuses the existing BusinessDatabase SQLAlchemy engine/session factory.
    """

    def __init__(self, business_db: BusinessDatabase) -> None:
        self._db = business_db

    def create_job(
        self,
        *,
        workspace_id: str,
        task_id: str,
        task_name: str,
        created_by_user_id: str | None = None,
        max_retries: int = 3,
    ) -> dict[str, Any]:
        if not is_valid_task_id(task_id):
            raise ValueError("Invalid task identifier format.")
        now = _utcnow()
        job = BackgroundJob(
            id=str(uuid.uuid4()),
            workspace_id=workspace_id,
            created_by_user_id=created_by_user_id,
            task_id=task_id,
            task_name=task_name.strip()[:160],
            status="PENDING",
            attempts=0,
            max_retries=max(0, int(max_retries)),
            result_meta=None,
            error_code=None,
            error_message=None,
            created_at=now,
            started_at=None,
            completed_at=None,
            updated_at=now,
        )
        with self._db.session() as session:
            session.add(job)
            session.commit()
            session.refresh(job)
            return _serialize_job(job)

    def mark_started(self, task_id: str) -> dict[str, Any] | None:
        now = _utcnow()
        with self._db.session() as session:
            job = session.execute(
                select(BackgroundJob).where(BackgroundJob.task_id == task_id)
            ).scalar_one_or_none()
            if job is None:
                return None
            job.status = "STARTED"
            job.attempts = max(job.attempts + 1, 1)
            if job.started_at is None:
                job.started_at = now
            job.updated_at = now
            session.commit()
            session.refresh(job)
            return _serialize_job(job)

    def mark_retry(
        self,
        task_id: str,
        exc_or_msg: BaseException | str,
        *,
        attempts: int | None = None,
        error_code: str | None = None,
    ) -> dict[str, Any] | None:
        now = _utcnow()
        with self._db.session() as session:
            job = session.execute(
                select(BackgroundJob).where(BackgroundJob.task_id == task_id)
            ).scalar_one_or_none()
            if job is None:
                return None
            job.status = "RETRY"
            if attempts is not None:
                job.attempts = max(job.attempts, int(attempts))
            job.error_code = sanitize_error_code(exc_or_msg, override=error_code)
            job.error_message = sanitize_error_message(exc_or_msg)
            job.updated_at = now
            session.commit()
            session.refresh(job)
            return _serialize_job(job)

    def mark_success(
        self,
        task_id: str,
        result_meta: dict[str, Any] | None = None,
    ) -> dict[str, Any] | None:
        now = _utcnow()
        safe_meta = sanitize_result_metadata(result_meta)
        with self._db.session() as session:
            job = session.execute(
                select(BackgroundJob).where(BackgroundJob.task_id == task_id)
            ).scalar_one_or_none()
            if job is None:
                return None
            job.status = "SUCCESS"
            if job.attempts == 0:
                job.attempts = 1
            if job.started_at is None:
                job.started_at = now
            job.completed_at = now
            job.updated_at = now
            job.result_meta = json.dumps(safe_meta) if safe_meta is not None else None
            job.error_code = None
            job.error_message = None
            session.commit()
            session.refresh(job)
            return _serialize_job(job)

    def mark_failure(
        self,
        task_id: str,
        exc_or_msg: BaseException | str,
        *,
        error_code: str | None = None,
    ) -> dict[str, Any] | None:
        now = _utcnow()
        with self._db.session() as session:
            job = session.execute(
                select(BackgroundJob).where(BackgroundJob.task_id == task_id)
            ).scalar_one_or_none()
            if job is None:
                return None
            job.status = "FAILURE"
            job.completed_at = now
            job.updated_at = now
            job.error_code = sanitize_error_code(exc_or_msg, override=error_code)
            job.error_message = sanitize_error_message(exc_or_msg)
            session.commit()
            session.refresh(job)
            return _serialize_job(job)

    def get_job(self, workspace_id: str, task_id: str) -> dict[str, Any] | None:
        """Return a single job strictly belonging to `workspace_id`, or None."""
        with self._db.session() as session:
            job = session.execute(
                select(BackgroundJob).where(
                    BackgroundJob.workspace_id == workspace_id,
                    BackgroundJob.task_id == task_id,
                )
            ).scalar_one_or_none()
            return _serialize_job(job) if job is not None else None

    def list_jobs(
        self,
        workspace_id: str,
        *,
        status: str | None = None,
        task_name: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[dict[str, Any]], int]:
        """List jobs strictly scoped to `workspace_id`, newest first."""
        safe_limit = min(100, max(1, int(limit)))
        safe_offset = max(0, int(offset))

        filters = [BackgroundJob.workspace_id == workspace_id]
        if status is not None:
            normalized = status.strip().upper()
            if normalized not in VALID_JOB_STATUSES:
                raise ValueError("Invalid job status filter.")
            filters.append(BackgroundJob.status == normalized)
        if task_name:
            filters.append(BackgroundJob.task_name == task_name.strip()[:160])

        with self._db.session() as session:
            total = session.execute(
                select(func.count(BackgroundJob.id)).where(*filters)
            ).scalar_one()
            rows = (
                session.execute(
                    select(BackgroundJob)
                    .where(*filters)
                    .order_by(BackgroundJob.created_at.desc(), BackgroundJob.id.desc())
                    .limit(safe_limit)
                    .offset(safe_offset)
                )
                .scalars()
                .all()
            )
            return [_serialize_job(row) for row in rows], int(total)

    def dispatch_job(
        self,
        celery_instance: Celery,
        *,
        workspace_id: str,
        task_name: str,
        created_by_user_id: str | None = None,
        kwargs: dict[str, Any] | None = None,
        max_retries: int | None = None,
    ) -> dict[str, Any]:
        """
        Persist a PENDING job record and enqueue it on Celery safely.
        Never leaves the API crashing if the broker is unconfigured or unreachable.
        """
        task_id = str(uuid.uuid4())
        effective_max = (
            int(getattr(celery_instance.conf, "buzzflow_max_retries", 3))
            if max_retries is None
            else max(0, int(max_retries))
        )
        self.create_job(
            workspace_id=workspace_id,
            task_id=task_id,
            task_name=task_name,
            created_by_user_id=created_by_user_id,
            max_retries=effective_max,
        )

        if not is_broker_configured(celery_instance) and not bool(
            getattr(celery_instance.conf, "task_always_eager", False)
        ):
            self.mark_failure(
                task_id,
                "Background job broker is not configured.",
                error_code="BrokerUnconfigured",
            )
            raise BrokerUnavailableError("Background job broker is not configured.")

        dispatch_kwargs = dict(kwargs or {})
        dispatch_kwargs["job_task_id"] = task_id
        try:
            celery_instance.send_task(
                task_name,
                kwargs=dispatch_kwargs,
                task_id=task_id,
            )
        except Exception as exc:
            logger.error(
                "Failed to enqueue task %s (id=%s) (%s).",
                task_name,
                task_id,
                type(exc).__name__,
            )
            self.mark_failure(task_id, exc, error_code="BrokerUnavailable")
            raise BrokerUnavailableError(
                "Background job broker is temporarily unavailable."
            ) from exc

        return self.get_job(workspace_id, task_id) or {"task_id": task_id, "status": "PENDING"}
