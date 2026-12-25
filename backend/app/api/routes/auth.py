from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, Response

from app.api.deps import get_auth_service, get_current_session, get_settings_dep, verify_csrf_origin
from app.core.config import Settings
from app.schemas.auth import (
    AuthMeResponse,
    ForgotPasswordRequest,
    LoginRequest,
    MessageResponse,
    RegisterRequest,
    ResendOtpRequest,
    ResetPasswordRequest,
    VerifyEmailRequest,
)
from app.services.auth_service import AuthService, AuthServiceError

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _check_rate_limit(request: Request, key: str, *, limit: int, window_seconds: int) -> None:
    allowed, retry_after = request.app.state.rate_limiter.allow(
        key, limit=limit, window_seconds=window_seconds
    )
    if not allowed:
        raise HTTPException(
            status_code=429,
            detail=f"Too many requests. Please try again in {retry_after} seconds.",
            headers={"Retry-After": str(retry_after)},
        )


@router.post("/register", response_model=MessageResponse, status_code=201)
def register(
    payload: RegisterRequest,
    request: Request,
    _csrf: None = Depends(verify_csrf_origin),
    auth_service: AuthService = Depends(get_auth_service),
):
    ip = _client_ip(request)
    _check_rate_limit(request, f"register:{ip}", limit=10, window_seconds=3600)
    try:
        return auth_service.register(
            full_name=payload.full_name,
            email=payload.email,
            password=payload.password,
            confirm_password=payload.confirm_password,
        )
    except AuthServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/verify-email", response_model=MessageResponse)
def verify_email(
    payload: VerifyEmailRequest,
    request: Request,
    _csrf: None = Depends(verify_csrf_origin),
    auth_service: AuthService = Depends(get_auth_service),
):
    ip = _client_ip(request)
    _check_rate_limit(request, f"verify:{ip}:{payload.email}", limit=10, window_seconds=900)
    try:
        return auth_service.verify_email(email=payload.email, code=payload.code)
    except AuthServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/resend-otp", response_model=MessageResponse)
def resend_otp(
    payload: ResendOtpRequest,
    request: Request,
    _csrf: None = Depends(verify_csrf_origin),
    auth_service: AuthService = Depends(get_auth_service),
):
    ip = _client_ip(request)
    _check_rate_limit(request, f"resend:{ip}:{payload.email}", limit=5, window_seconds=900)
    try:
        return auth_service.resend_otp(email=payload.email)
    except AuthServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/login", response_model=AuthMeResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    _csrf: None = Depends(verify_csrf_origin),
    settings: Settings = Depends(get_settings_dep),
    auth_service: AuthService = Depends(get_auth_service),
):
    ip = _client_ip(request)
    _check_rate_limit(request, f"login:{ip}:{payload.email}", limit=10, window_seconds=900)
    try:
        issued = auth_service.login(
            email=payload.email,
            password=payload.password,
            remember_me=payload.remember_me,
            user_agent=request.headers.get("user-agent"),
            ip_address=ip,
        )
    except AuthServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    response.set_cookie(
        key=settings.session_cookie_name,
        value=issued.raw_token,
        max_age=issued.max_age_seconds,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite=settings.session_cookie_samesite,  # type: ignore[arg-type]
        path="/",
    )
    return {"user": issued.user, "workspaces": issued.workspaces}


@router.post("/logout", response_model=MessageResponse)
def logout(
    request: Request,
    response: Response,
    _csrf: None = Depends(verify_csrf_origin),
    settings: Settings = Depends(get_settings_dep),
    auth_service: AuthService = Depends(get_auth_service),
):
    raw_token = request.cookies.get(settings.session_cookie_name)
    auth_service.logout(raw_token)
    response.delete_cookie(
        key=settings.session_cookie_name,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite=settings.session_cookie_samesite,  # type: ignore[arg-type]
        path="/",
    )
    return {"message": "Signed out successfully."}


@router.get("/me", response_model=AuthMeResponse)
def me(session: dict = Depends(get_current_session)):
    return {"user": session["user"], "workspaces": session["workspaces"]}


@router.post("/forgot-password", response_model=MessageResponse)
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    _csrf: None = Depends(verify_csrf_origin),
    auth_service: AuthService = Depends(get_auth_service),
):
    ip = _client_ip(request)
    _check_rate_limit(request, f"forgot:{ip}:{payload.email}", limit=5, window_seconds=900)
    return auth_service.forgot_password(email=payload.email)


@router.post("/reset-password", response_model=MessageResponse)
def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    _csrf: None = Depends(verify_csrf_origin),
    auth_service: AuthService = Depends(get_auth_service),
):
    ip = _client_ip(request)
    _check_rate_limit(request, f"reset:{ip}", limit=10, window_seconds=900)
    try:
        return auth_service.reset_password(
            token=payload.token,
            new_password=payload.new_password,
            confirm_password=payload.confirm_password,
        )
    except AuthServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
