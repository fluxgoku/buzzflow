from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

JobStatus = Literal["PENDING", "STARTED", "RETRY", "SUCCESS", "FAILURE"]


class JobStatusResponse(BaseModel):
    task_id: str
    task_name: str
    status: JobStatus
    attempts: int = Field(ge=0)
    max_retries: int = Field(ge=0)
    result_meta: dict[str, Any] | None = None
    error_code: str | None = None
    error_message: str | None = None
    created_at: str | None = None
    started_at: str | None = None
    completed_at: str | None = None
    updated_at: str | None = None


class JobListResponse(BaseModel):
    items: list[JobStatusResponse]
    total: int = Field(ge=0)
    limit: int = Field(ge=1)
    offset: int = Field(ge=0)
