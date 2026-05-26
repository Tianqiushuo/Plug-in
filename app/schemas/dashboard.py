from pydantic import BaseModel, ConfigDict, Field

from app.schemas.activity import ActivityItem
from app.schemas.article import ArticleStats


class DashboardSummary(ArticleStats):
    model_config = ConfigDict(populate_by_name=True)

    recent_activities: list[ActivityItem] = Field(
        default_factory=list,
        serialization_alias="recentActivities",
    )
