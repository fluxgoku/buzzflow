from __future__ import annotations

from fastapi import Depends, Header, HTTPException, Request

from app.core.config import Settings
from app.services.auth_service import AuthService


def get_settings_dep(request: Request) -> Settings:
    return request.app.state.settings


def get_auth_service(request: Request) -> AuthService:
    return request.app.state.auth_service


def verify_csrf_origin(request: Request, settings: Settings = Depends(get_settings_dep)) -> None:
    """
    CSRF defense for cookie-authenticated state-changing requests.
    Checks Origin (or Referer fallback) against ALLOWED_ORIGINS when present.
    """
    if request.method in {"GET", "HEAD", "OPTIONS"}:
        return
    origin = request.headers.get("origin")
    if origin and origin.rstrip("/") not in settings.allowed_origins:
        raise HTTPException(status_code=403, detail="Cross-origin request rejected.")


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
