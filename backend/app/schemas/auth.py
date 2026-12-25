from __future__ import annotations

from pydantic import BaseModel, Field, field_validator

from app.core.security import EMAIL_RE, OTP_RE, normalize_email, validate_password_policy


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=8, max_length=128)
    confirm_password: str = Field(min_length=8, max_length=128)

    @field_validator("full_name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = " ".join(value.strip().split())
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str) -> str:
        normalized = normalize_email(value)
        if not EMAIL_RE.match(normalized):
            raise ValueError("Please enter a valid email address.")
        return normalized

    @field_validator("password")
    @classmethod
    def check_password(cls, value: str) -> str:
        missing = validate_password_policy(value)
        if missing:
            raise ValueError(f"Password must include {', '.join(missing)}.")
        return value


class LoginRequest(BaseModel):
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=1, max_length=128)
    remember_me: bool = False

    @field_validator("email")
    @classmethod
    def clean_email(cls, value: str) -> str:
        return normalize_email(value)


class VerifyEmailRequest(BaseModel):
    email: str = Field(min_length=5, max_length=254)
    code: str = Field(min_length=6, max_length=6)

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str) -> str:
        normalized = normalize_email(value)
        if not EMAIL_RE.match(normalized):
            raise ValueError("Please enter a valid email address.")
        return normalized

    @field_validator("code")
    @classmethod
    def check_code(cls, value: str) -> str:
        cleaned = value.strip()
        if not OTP_RE.match(cleaned):
            raise ValueError("OTP code must be exactly 6 digits.")
        return cleaned


class ResendOtpRequest(BaseModel):
    email: str = Field(min_length=5, max_length=254)

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str) -> str:
        normalized = normalize_email(value)
        if not EMAIL_RE.match(normalized):
            raise ValueError("Please enter a valid email address.")
        return normalized


class ForgotPasswordRequest(BaseModel):
    email: str = Field(min_length=5, max_length=254)

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str) -> str:
        normalized = normalize_email(value)
        if not EMAIL_RE.match(normalized):
            raise ValueError("Please enter a valid email address.")
        return normalized


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)
    confirm_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_password(cls, value: str) -> str:
        missing = validate_password_policy(value)
        if missing:
            raise ValueError(f"Password must include {', '.join(missing)}.")
        return value


class WorkspaceMembershipResponse(BaseModel):
    id: str
    name: str
    slug: str
    plan: str
    role: str


class UserResponse(BaseModel):
    id: str
    full_name: str
    email: str
    is_active: bool
    is_email_verified: bool
    created_at: str
    updated_at: str


class AuthMeResponse(BaseModel):
    user: UserResponse
    workspaces: list[WorkspaceMembershipResponse]


class MessageResponse(BaseModel):
    message: str
    email_delivery: str | None = None
    requires_verification: bool | None = None
    cooldown_seconds: int | None = None
