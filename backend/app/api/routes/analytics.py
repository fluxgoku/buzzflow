from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from app.api.deps import require_workspace_access
from app.schemas.analytics import AnalyticsPeriod, AnalyticsSummaryResponse
from app.services.analytics_service import AnalyticsService
from app.services.business_rules import BusinessRuleError

router = APIRouter(prefix="/analytics", tags=["Analytics"])


def get_analytics_service(request: Request) -> AnalyticsService:
    return request.app.state.analytics_service


@router.get("/summary", response_model=AnalyticsSummaryResponse)
def get_analytics_summary(
    period: AnalyticsPeriod = Query(
        default="30d",
        description="Preset date window: 7d, 30d, 90d, 6m, 12m, or custom (requires start_date & end_date).",
    ),
    start_date: str | None = Query(
        default=None, description="Inclusive custom range start date (YYYY-MM-DD)."
    ),
    end_date: str | None = Query(
        default=None, description="Inclusive custom range end date (YYYY-MM-DD)."
    ),
    compare_previous: bool = Query(
        default=True,
        description="Include equivalent previous-period revenue and safe growth percentage.",
    ),
    membership: dict = Depends(require_workspace_access),
    service: AnalyticsService = Depends(get_analytics_service),
):
    """
    Return workspace-scoped aggregated analytics computed directly in SQL.

    Distinguishes invoiced revenue (`overview.total_revenue`, non-Draft invoices)
    from money actually received (`overview.total_paid`, `revenue.current_period`).
    """
    try:
        return service.get_summary(
            membership["id"],
            period=period,
            start_date=start_date,
            end_date=end_date,
            compare_previous=compare_previous,
        )
    except BusinessRuleError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
