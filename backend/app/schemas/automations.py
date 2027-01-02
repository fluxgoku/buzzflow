from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

ExecutionStatus = Literal["PENDING", "STARTED", "RETRY", "SUCCESS", "FAILURE", "SKIPPED"]


class WorkflowCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    description: str = Field(default="", max_length=500)
    trigger_type: str = Field(min_length=1, max_length=60)
    category: str = Field(default="system", max_length=40)
    enabled: bool = True
    activepieces_flow_id: str | None = Field(default=None, max_length=120)
    config: dict[str, Any] | None = None


class WorkflowUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=500)
    trigger_type: str | None = Field(default=None, min_length=1, max_length=60)
    category: str | None = Field(default=None, max_length=40)
    enabled: bool | None = None
    activepieces_flow_id: str | None = Field(default=None, max_length=120)
    config: dict[str, Any] | None = None


class WorkflowResponse(BaseModel):
    id: str
    name: str
    description: str
    trigger_type: str
    category: str
    enabled: bool
    activepieces_flow_id: str | None = None
    config: dict[str, Any] = Field(default_factory=dict)
    execution_count: int = Field(ge=0)
    last_status: str | None = None
    last_run_at: str | None = None
    created_at: str | None = None
    updated_at: str | None = None


class WorkflowListResponse(BaseModel):
    items: list[WorkflowResponse]
    activepieces_configured: bool


class ExecutionResponse(BaseModel):
    id: str
    workflow_id: str | None = None
    workflow_name: str | None = None
    job_task_id: str | None = None
    event_id: str | None = None
    trigger_type: str
    status: ExecutionStatus
    attempts: int = Field(ge=0)
    error_code: str | None = None
    error_message: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)
    started_at: str | None = None
    completed_at: str | None = None
    created_at: str | None = None
    updated_at: str | None = None


class ExecutionListResponse(BaseModel):
    items: list[ExecutionResponse]
    total: int = Field(ge=0)
    limit: int = Field(ge=1)
    offset: int = Field(ge=0)


class ReminderRunResponse(BaseModel):
    skipped: bool = False
    reason: str | None = None
    created: int = Field(ge=0)
    duplicates_skipped: int = Field(ge=0)
    failed: int = Field(default=0, ge=0)
    as_of_date: str | None = None
    email_delivery: str
    breakdown: dict[str, int] = Field(default_factory=dict)
