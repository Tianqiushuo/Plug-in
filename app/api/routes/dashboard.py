from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.pagination import DEFAULT_PAGE_SIZE, PageSize
from app.api.routes.activities import build_activity_list_response
from app.api.routes.articles import compute_article_stats
from app.database import get_db
from app.models.user import User
from app.schemas.activity import ActivityListResponse
from app.schemas.dashboard import DashboardSummary

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/summary", response_model=DashboardSummary, response_model_by_alias=True)
def dashboard_summary(
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
    include_activities: Annotated[bool, Query(alias="includeActivities")] = True,
    recent_limit: Annotated[int, Query(ge=1, le=50, alias="recentLimit")] = 15,
) -> DashboardSummary:
    stats = compute_article_stats(db, current)
    if include_activities:
        act = build_activity_list_response(db, current, 1, recent_limit)
        return DashboardSummary(**stats.model_dump(), recent_activities=act.items)
    return DashboardSummary(**stats.model_dump(), recent_activities=[])


@router.get("/activities", response_model=ActivityListResponse, response_model_by_alias=True)
def dashboard_activities(
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: PageSize = DEFAULT_PAGE_SIZE,
) -> ActivityListResponse:
    return build_activity_list_response(db, current, page, page_size)
