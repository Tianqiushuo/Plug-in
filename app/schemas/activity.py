from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class ActivityItem(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    timestamp: int
    type: Literal["info", "success", "warning", "error"]
    icon: str
    message: str


class ActivityListResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    items: list[ActivityItem]
    total: int
    page: int
    page_size: int = Field(serialization_alias="pageSize")
