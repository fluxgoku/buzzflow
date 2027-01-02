from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, Response

from app.api.deps import get_auth_service, get_current_session, get_settings_dep, verify_csrf_origin
from app.core.config import Settings
from app.core.redis_client import RedisUnavailableError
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


def _enforce_auth_rate_limit(
    request: Request,
    response: Response,
    *,
    category: str,
    ip: str,
    account: str | None = None,
    ip_limit: int,
    account_limit: int | None = None,
    window_seconds: int,
    account_scope: str = "acct",
) -> None:
    limiter = request.app.state.rate_limiter
    try:
        result = limiter.check_pair(
            category=category,
            ip=ip,
            account=account,
            ip_limit=ip_limit,
            account_limit=account_limit,
            window_seconds=window_seconds,
            account_scope=account_scope,
        )
    except RedisUnavailableError as exc:
        raise HTTPException(
            status_code=503,
            detail="Authentication rate-limiting service is temporarily unavailable. Please try again shortly.",
        ) from exc

    headers = result.to_headers()
    request.state.rate_limit_headers = headers
    for key, value in headers.items():
        response.headers[key] = value

    if not result.allowed:
        raise HTTPException(
            status_code=429,
            detail=f"Too many requests. Please try again in {result.retry_after} seconds.",
            headers=headers,
        )


@router.post("/register", response_model=MessageResponse, status_code=201)
def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    _csrf: None = Depends(verify_csrf_origin),
    settings: Settings = Depends(get_settings_dep),
    auth_service: AuthService = Depends(get_auth_service),
):
    ip = _client_ip(request)
    _enforce_auth_rate_limit(
        request,
        response,
        category="register",
        ip=ip,
        account=payload.email,
        ip_limit=settings.rl_register_ip_limit,
        account_limit=settings.rl_register_account_limit,
        window_seconds=settings.rl_register_window_seconds,
    )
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
    response: Response,
    _csrf: None = Depends(verify_csrf_origin),
    settings: Settings = Depends(get_settings_dep),
    auth_service: AuthService = Depends(get_auth_service),
):
    ip = _client_ip(request)
    # Scope account bucket to IP+email so strangers cannot exhaust a user's attempts from another IP.
    _enforce_auth_rate_limit(
        request,
        response,
        category="verify",
        ip=ip,
        account=f"{ip}|{payload.email}",
        ip_limit=settings.rl_verify_ip_limit,
        account_limit=settings.rl_verify_account_limit,
        window_seconds=settings.rl_verify_window_seconds,
        account_scope="ip_acct",
    )
    try:
        return auth_service.verify_email(email=payload.email, code=payload.code)
    except AuthServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/resend-otp", response_model=MessageResponse)
def resend_otp(
    payload: ResendOtpRequest,
    request: Request,
    response: Response,
    _csrf: None = Depends(verify_csrf_origin),
    settings: Settings = Depends(get_settings_dep),
    auth_service: AuthService = Depends(get_auth_service),
):
    ip = _client_ip(request)
    _enforce_auth_rate_limit(
        request,
        response,
        category="resend",
        ip=ip,
        account=payload.email,
        ip_limit=settings.rl_resend_ip_limit,
        account_limit=settings.rl_resend_account_limit,
        window_seconds=settings.rl_resend_window_seconds,
    )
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
    # Scope account bucket to IP+email to avoid trivial cross-IP lockout DoS against legitimate users.
    _enforce_auth_rate_limit(
        request,
        response,
        category="login",
        ip=ip,
        account=f"{ip}|{payload.email}",
        ip_limit=settings.rl_login_ip_limit,
        account_limit=settings.rl_login_account_limit,
        window_seconds=settings.rl_login_window_seconds,
        account_scope="ip_acct",
    )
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
    response: Response,
    _csrf: None = Depends(verify_csrf_origin),
    settings: Settings = Depends(get_settings_dep),
    auth_service: AuthService = Depends(get_auth_service),
):
    ip = _client_ip(request)
    _enforce_auth_rate_limit(
        request,
        response,
        category="forgot",
        ip=ip,
        account=payload.email,
        ip_limit=settings.rl_forgot_ip_limit,
        account_limit=settings.rl_forgot_account_limit,
        window_seconds=settings.rl_forgot_window_seconds,
    )
    return auth_service.forgot_password(email=payload.email)


@router.post("/reset-password", response_model=MessageResponse)
def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    response: Response,
    _csrf: None = Depends(verify_csrf_origin),
    settings: Settings = Depends(get_settings_dep),
    auth_service: AuthService = Depends(get_auth_service),
):
    ip = _client_ip(request)
    _enforce_auth_rate_limit(
        request,
        response,
        category="reset",
        ip=ip,
        ip_limit=settings.rl_reset_ip_limit,
        window_seconds=settings.rl_reset_window_seconds,
    )
    try:
        return auth_service.reset_password(
            token=payload.token,
            new_password=payload.new_password,
            confirm_password=payload.confirm_password,
        )
    except AuthServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
