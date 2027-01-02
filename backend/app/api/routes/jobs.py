from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from app.api.deps import require_workspace_access
from app.core.task_config import is_valid_task_id
from app.schemas.jobs import JobListResponse, JobStatus, JobStatusResponse
from app.services.job_service import JobService

router = APIRouter(prefix="/api/v1/jobs", tags=["Jobs"])


def get_job_service(request: Request) -> JobService:
    return request.app.state.job_service


@router.get("", response_model=JobListResponse)
def list_jobs(
    status: JobStatus | None = Query(
        default=None,
        description="Optional status filter: PENDING, STARTED, RETRY, SUCCESS, FAILURE.",
    ),
    task_name: str | None = Query(
        default=None,
        max_length=160,
        description="Optional exact task name filter.",
    ),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    membership: dict = Depends(require_workspace_access),
    job_service: JobService = Depends(get_job_service),
):
    """
    List background job executions strictly scoped to the caller's authorized
    workspace. Never returns jobs from other workspaces or sensitive internals.
    """
    try:
        items, total = job_service.list_jobs(
            membership["id"],
            status=status,
            task_name=task_name,
            limit=limit,
            offset=offset,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {
        "items": items,
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@router.get("/{task_id}", response_model=JobStatusResponse)
def get_job_status(
    task_id: str,
    membership: dict = Depends(require_workspace_access),
    job_service: JobService = Depends(get_job_service),
):
    """
    Return safe execution metadata for a single background job belonging to the
    caller's authorized workspace. Invalid IDs return 400; missing or
    cross-workspace IDs return 404 without leaking existence.
    """
    if not is_valid_task_id(task_id):
        raise HTTPException(status_code=400, detail="Invalid task identifier format.")
    job = job_service.get_job(membership["id"], task_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found.")
    return job
