from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class NotificationItem(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    id: int
    article_id: int | None = Field(None, serialization_alias="articleId")
    category: str
    title: str
    message: str
    is_read: bool = Field(serialization_alias="isRead")
    created_at: datetime = Field(serialization_alias="createdAt")
    read_at: datetime | None = Field(None, serialization_alias="readAt")


class NotificationListResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    items: list[NotificationItem]
    total: int
    page: int
    page_size: int = Field(serialization_alias="pageSize")


class NotificationUnreadCount(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    unread: int


class MarkAllReadResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    marked: int
