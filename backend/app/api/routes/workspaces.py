from __future__ import annotations

from fastapi import APIRouter, Depends

from app.api.deps import get_current_session, require_workspace_access
from app.schemas.auth import WorkspaceMembershipResponse

router = APIRouter(prefix="/workspaces", tags=["Workspaces"])


@router.get("", response_model=list[WorkspaceMembershipResponse])
def list_my_workspaces(session: dict = Depends(get_current_session)):
    """Return only workspaces the authenticated user belongs to."""
    return session["workspaces"]


@router.get("/active", response_model=WorkspaceMembershipResponse)
def get_active_workspace(membership: dict = Depends(require_workspace_access)):
    """Validate X-Workspace-Id header strictly against workspace_members."""
    return membership
