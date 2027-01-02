from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

AiFeature = Literal[
    "assistant",
    "invoice_followup",
    "customer_draft",
    "meeting_summary",
    "task_prioritization",
    "business_insights",
    "revenue_analysis",
    "recommendations",
]

MessageTone = Literal["Friendly", "Professional", "Firm"]


class AiStatusResponse(BaseModel):
    enabled: bool
    configured: bool
    model: str
    advisory_only: bool = True


class AiAssistantRequest(BaseModel):
    prompt: str = Field(min_length=2, max_length=2000)


class AiInvoiceFollowupRequest(BaseModel):
    invoice_id: str = Field(min_length=1, max_length=64)
    tone: MessageTone = "Professional"
    extra_context: str = Field(default="", max_length=500)


class AiCustomerDraftRequest(BaseModel):
    customer_id: str = Field(min_length=1, max_length=64)
    purpose: str = Field(min_length=2, max_length=500)
    tone: MessageTone = "Professional"


class AiMeetingSummaryRequest(BaseModel):
    meeting_id: str | None = Field(default=None, max_length=64)
    notes: str = Field(default="", max_length=4000)


class AiTaskPrioritizationRequest(BaseModel):
    focus: str = Field(default="", max_length=300)


class AiAnalyticsRequest(BaseModel):
    period: Literal["7d", "30d", "90d", "6m", "12m"] = "30d"
    focus: str = Field(default="", max_length=300)


class AiInteractionResponse(BaseModel):
    id: str
    feature: AiFeature
    prompt_summary: str
    response_text: str
    provider: str
    model: str
    status: Literal["SUCCESS", "FAILURE", "SKIPPED"]
    input_tokens: int = Field(ge=0)
    output_tokens: int = Field(ge=0)
    error_code: str | None = None
    error_message: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)
    advisory_only: bool = True
    created_at: str | None = None


class AiHistoryListResponse(BaseModel):
    items: list[AiInteractionResponse]
    total: int = Field(ge=0)
    limit: int = Field(ge=1)
    offset: int = Field(ge=0)
