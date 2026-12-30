from __future__ import annotations

from urllib.parse import urlparse

from fastapi import Depends, Header, HTTPException, Request

from app.core.config import Settings
from app.services.auth_service import AuthService


def get_settings_dep(request: Request) -> Settings:
    return request.app.state.settings


def get_auth_service(request: Request) -> AuthService:
    return request.app.state.auth_service


def get_business_service(request: Request):
    return request.app.state.business_service


def verify_csrf_origin(request: Request, settings: Settings = Depends(get_settings_dep)) -> None:
    """
    CSRF defense for cookie-authenticated state-changing requests.
    Validates Origin (or Referer origin fallback) against ALLOWED_ORIGINS.
    When neither header is present on a cookie-authenticated request, requires
    the custom X-Requested-With header so bare cross-site requests cannot bypass checks.
    """
    if request.method in {"GET", "HEAD", "OPTIONS"}:
        return
    allowed = {origin.rstrip("/") for origin in settings.allowed_origins}
    origin = request.headers.get("origin")
    if origin is not None:
        if origin.rstrip("/") not in allowed:
            raise HTTPException(status_code=403, detail="Cross-origin request rejected.")
        return
    referer = request.headers.get("referer")
    if referer is not None:
        parsed = urlparse(referer)
        referer_origin = f"{parsed.scheme}://{parsed.netloc}".rstrip("/") if parsed.scheme and parsed.netloc else ""
        if referer_origin not in allowed:
            raise HTTPException(status_code=403, detail="Cross-origin request rejected.")
        return
    if request.cookies.get(settings.session_cookie_name) and not request.headers.get("x-requested-with"):
        raise HTTPException(status_code=403, detail="CSRF verification header required.")


def get_current_session(
    request: Request,
    settings: Settings = Depends(get_settings_dep),
    auth_service: AuthService = Depends(get_auth_service),
) -> dict:
    raw_token = request.cookies.get(settings.session_cookie_name)
    context = auth_service.get_session_context(raw_token)
    if context is None:
        raise HTTPException(status_code=401, detail="Authentication required.")
    return context


def require_workspace_access(
    workspace_id: str | None = Header(default=None, alias="X-Workspace-Id"),
    session: dict = Depends(get_current_session),
    auth_service: AuthService = Depends(get_auth_service),
) -> dict:
    """
    Server-side workspace authorization check.
    Never trusts a client-supplied X-Workspace-Id header without verifying membership.
    """
    if not workspace_id:
        raise HTTPException(status_code=400, detail="X-Workspace-Id header is required.")
    membership = auth_service.user_has_workspace_access(
        user_id=session["user"]["id"], workspace_id=workspace_id
    )
    if membership is None:
        raise HTTPException(status_code=403, detail="Access to this workspace is denied.")
    return membership
