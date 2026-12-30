from __future__ import annotations

from decimal import Decimal
from typing import Generic, Literal, TypeVar

from pydantic import BaseModel, Field, field_validator

from app.core.security import EMAIL_RE, normalize_email

T = TypeVar("T")

CustomerStatus = Literal["Active", "Inactive"]
InvoiceStatus = Literal["Draft", "Pending", "Partially Paid", "Paid", "Overdue"]
PaymentMethod = Literal["UPI", "Cash", "Bank Transfer", "Card"]
PaymentStatus = Literal["Paid", "Pending"]
MeetingPlatform = Literal["Google Meet", "Zoom", "Microsoft Teams", "In Person", "Other"]
MeetingType = Literal["Client Call", "Review", "Onboarding", "Strategy", "Other"]
MeetingStatus = Literal["Upcoming", "Completed", "Cancelled"]
TaskPriority = Literal["Low", "Medium", "High", "Urgent"]
TaskStatus = Literal["To Do", "In Progress", "Completed"]
TaskSource = Literal["Manual", "Automated"]


class PaginatedResponse(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int


# ---------------------------------------------------------------------------
# Customers
# ---------------------------------------------------------------------------


class CustomerCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: str = Field(min_length=5, max_length=254)
    phone: str = Field(default="", max_length=40)
    company: str = Field(default="", max_length=160)
    address: str = Field(default="", max_length=1000)
    notes: str = Field(default="", max_length=4000)
    status: CustomerStatus = "Active"

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = " ".join(value.strip().split())
        if not cleaned:
            raise ValueError("Customer name is required.")
        return cleaned

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str) -> str:
        normalized = normalize_email(value)
        if not EMAIL_RE.match(normalized):
            raise ValueError("Please enter a valid email address.")
        return normalized


class CustomerUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    email: str | None = Field(default=None, min_length=5, max_length=254)
    phone: str | None = Field(default=None, max_length=40)
    company: str | None = Field(default=None, max_length=160)
    address: str | None = Field(default=None, max_length=1000)
    notes: str | None = Field(default=None, max_length=4000)
    status: CustomerStatus | None = None

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = " ".join(value.strip().split())
        if not cleaned:
            raise ValueError("Customer name cannot be empty.")
        return cleaned

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = normalize_email(value)
        if not EMAIL_RE.match(normalized):
            raise ValueError("Please enter a valid email address.")
        return normalized


class CustomerResponse(BaseModel):
    id: str
    workspace_id: str
    name: str
    email: str
    phone: str
    company: str
    address: str
    notes: str
    status: CustomerStatus
    created_at: str
    updated_at: str


# ---------------------------------------------------------------------------
# Invoices
# ---------------------------------------------------------------------------


class InvoiceLineItemInput(BaseModel):
    description: str = Field(min_length=1, max_length=255)
    quantity: Decimal = Field(gt=0)
    unit_price: Decimal = Field(ge=0)

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Line item description is required.")
        return cleaned


class InvoiceLineItemResponse(BaseModel):
    id: str
    description: str
    quantity: float
    unit_price: float
    line_total: float


class InvoiceCreate(BaseModel):
    customer_id: str = Field(min_length=1, max_length=36)
    invoice_number: str | None = Field(default=None, max_length=40)
    issue_date: str
    due_date: str
    status: Literal["Draft", "Pending"] = "Pending"
    line_items: list[InvoiceLineItemInput] = Field(min_length=1)
    tax_rate: Decimal = Field(default=Decimal("0.00"), ge=0, le=100)
    discount: Decimal = Field(default=Decimal("0.00"), ge=0)
    notes: str = Field(default="", max_length=4000)


class InvoiceUpdate(BaseModel):
    customer_id: str | None = Field(default=None, min_length=1, max_length=36)
    invoice_number: str | None = Field(default=None, max_length=40)
    issue_date: str | None = None
    due_date: str | None = None
    status: InvoiceStatus | None = None
    line_items: list[InvoiceLineItemInput] | None = Field(default=None, min_length=1)
    tax_rate: Decimal | None = Field(default=None, ge=0, le=100)
    discount: Decimal | None = Field(default=None, ge=0)
    notes: str | None = Field(default=None, max_length=4000)


class InvoiceResponse(BaseModel):
    id: str
    workspace_id: str
    customer_id: str
    customer_name: str
    invoice_number: str
    issue_date: str
    due_date: str
    status: InvoiceStatus
    subtotal: float
    tax_rate: float
    tax: float
    discount: float
    total: float
    paid_amount: float
    outstanding_balance: float
    notes: str
    line_items: list[InvoiceLineItemResponse]
    created_at: str
    updated_at: str


# ---------------------------------------------------------------------------
# Payments
# ---------------------------------------------------------------------------


class PaymentCreate(BaseModel):
    invoice_id: str = Field(min_length=1, max_length=36)
    amount: Decimal = Field(gt=0)
    payment_date: str
    payment_method: PaymentMethod
    status: PaymentStatus = "Paid"
    reference: str = Field(default="", max_length=120)
    notes: str = Field(default="", max_length=4000)


class PaymentUpdate(BaseModel):
    invoice_id: str | None = Field(default=None, min_length=1, max_length=36)
    amount: Decimal | None = Field(default=None, gt=0)
    payment_date: str | None = None
    payment_method: PaymentMethod | None = None
    status: PaymentStatus | None = None
    reference: str | None = Field(default=None, max_length=120)
    notes: str | None = Field(default=None, max_length=4000)


class PaymentResponse(BaseModel):
    id: str
    workspace_id: str
    invoice_id: str
    invoice_number: str
    customer_id: str
    customer_name: str
    payment_number: str
    amount: float
    payment_date: str
    payment_method: PaymentMethod
    status: PaymentStatus
    reference: str
    notes: str
    created_at: str
    updated_at: str


# ---------------------------------------------------------------------------
# Meetings
# ---------------------------------------------------------------------------


class MeetingCreate(BaseModel):
    customer_id: str | None = Field(default=None, max_length=36)
    title: str = Field(min_length=1, max_length=160)
    description: str = Field(default="", max_length=4000)
    meeting_date: str
    start_time: str
    end_time: str
    location: str = Field(default="Online", max_length=160)
    platform: MeetingPlatform = "Google Meet"
    meeting_type: MeetingType = "Client Call"
    meeting_link: str = Field(default="", max_length=500)
    status: MeetingStatus = "Upcoming"


class MeetingUpdate(BaseModel):
    customer_id: str | None = Field(default=None, max_length=36)
    title: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=4000)
    meeting_date: str | None = None
    start_time: str | None = None
    end_time: str | None = None
    location: str | None = Field(default=None, max_length=160)
    platform: MeetingPlatform | None = None
    meeting_type: MeetingType | None = None
    meeting_link: str | None = Field(default=None, max_length=500)
    status: MeetingStatus | None = None


class MeetingResponse(BaseModel):
    id: str
    workspace_id: str
    customer_id: str | None
    customer_name: str
    title: str
    description: str
    meeting_date: str
    start_time: str
    end_time: str
    location: str
    platform: MeetingPlatform
    meeting_type: MeetingType
    meeting_link: str
    status: MeetingStatus
    created_at: str
    updated_at: str


# ---------------------------------------------------------------------------
# Tasks
# ---------------------------------------------------------------------------


class TaskCreate(BaseModel):
    customer_id: str | None = Field(default=None, max_length=36)
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=4000)
    assignee: str = Field(default="You", max_length=120)
    due_date: str = Field(default="", max_length=10)
    priority: TaskPriority = "Medium"
    status: TaskStatus = "To Do"
    source: TaskSource = "Manual"


class TaskUpdate(BaseModel):
    customer_id: str | None = Field(default=None, max_length=36)
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    assignee: str | None = Field(default=None, max_length=120)
    due_date: str | None = Field(default=None, max_length=10)
    priority: TaskPriority | None = None
    status: TaskStatus | None = None
    source: TaskSource | None = None


class TaskResponse(BaseModel):
    id: str
    workspace_id: str
    customer_id: str | None
    customer_name: str
    title: str
    description: str
    assignee: str
    due_date: str
    priority: TaskPriority
    status: TaskStatus
    source: TaskSource
    completed_at: str | None
    created_at: str
    updated_at: str
