from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class PublishTaskTarget(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    platform: str


class PublishTaskResultItem(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    platform: str
    status: str
    account_id: str | None = Field(None, serialization_alias="accountId")
    url: str | None = None
    error: str | None = None
    updated_at: int | None = Field(None, serialization_alias="updatedAt")


class PublishTaskListItem(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: int
    article_id: int = Field(serialization_alias="articleId")
    article_title: str = Field(serialization_alias="articleTitle")
    targets: list[PublishTaskTarget]
    target_labels: list[str] = Field(serialization_alias="targetLabels")
    selection_mode: str = Field("reviewer_locked", serialization_alias="selectionMode")
    client_request_id: str = Field("", serialization_alias="clientRequestId")
    post_id: str = Field(serialization_alias="postId")
    job_id: str = Field(serialization_alias="jobId")
    trace_source: str = Field("missing", serialization_alias="traceSource")
    state: str
    progress: int = 100
    result_summary: str = Field(serialization_alias="resultSummary")
    error: str | None = None
    results: list[PublishTaskResultItem] = Field(default_factory=list)
    created_at: datetime = Field(serialization_alias="createdAt")
    updated_at: datetime = Field(serialization_alias="updatedAt")


class PublishTaskListResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    items: list[PublishTaskListItem]
    total: int


class ApproveArticleResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    detail: str
    publish_task_id: int | None = Field(None, serialization_alias="publishTaskId")
    bridge_ok: bool = Field(..., serialization_alias="bridgeOk")
    agent_post_id: str | None = Field(None, serialization_alias="agentPostId")
    agent_job_id: str | None = Field(None, serialization_alias="agentJobId")
    bridge_error: str | None = Field(None, serialization_alias="bridgeError")
