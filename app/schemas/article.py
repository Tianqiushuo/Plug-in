from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.article import ArticleStatus


class ArticleListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    id: int
    display_number: int = Field(serialization_alias="displayNumber")
    category: str
    title: str
    original_file_name: str = Field(serialization_alias="originalFileName")
    author: str
    date: str
    time: str
    status: ArticleStatus
    is_featured: bool = Field(default=False, serialization_alias="isFeatured")
    reject_reason: str | None = Field(None, serialization_alias="rejectReason")
    ai_pre_review_excerpt: str | None = Field(
        None,
        serialization_alias="aiPreReviewExcerpt",
        description="列表不包含全文预审，可选摘要",
    )
    ai_pre_review_status: str | None = Field(None, serialization_alias="aiPreReviewStatus")
    ai_pre_review_error: str | None = Field(None, serialization_alias="aiPreReviewError")
    ai_pre_review_at: datetime | None = Field(None, serialization_alias="aiPreReviewAt")
    cover_url: str | None = Field(None, serialization_alias="coverUrl")


class ArticleDetail(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: int
    display_number: int = Field(serialization_alias="displayNumber")
    category: str
    title: str
    author: str
    date: str
    time: str
    status: ArticleStatus
    is_featured: bool = Field(default=False, serialization_alias="isFeatured")
    content: str
    ai_pre_review: str = Field(serialization_alias="aiPreReview")
    ai_pre_review_status: str | None = Field(None, serialization_alias="aiPreReviewStatus")
    ai_pre_review_error: str | None = Field(None, serialization_alias="aiPreReviewError")
    ai_pre_review_at: datetime | None = Field(None, serialization_alias="aiPreReviewAt")
    reject_reason: str | None = Field(None, serialization_alias="rejectReason")
    cover_url: str | None = Field(None, serialization_alias="coverUrl")


class AiPreReviewFields(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    ai_pre_review: str = Field(serialization_alias="aiPreReview")
    ai_pre_review_status: str | None = Field(None, serialization_alias="aiPreReviewStatus")
    ai_pre_review_error: str | None = Field(None, serialization_alias="aiPreReviewError")
    ai_pre_review_at: datetime | None = Field(None, serialization_alias="aiPreReviewAt")


class AiPreReviewQueuedResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    detail: str
    regenerate: bool


class ArticleListResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    items: list[ArticleListItem]
    total: int
    page: int
    page_size: int = Field(serialization_alias="pageSize")


class ArticleCreateResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: int
    display_number: int = Field(serialization_alias="displayNumber")


class ArticleUpdateBody(BaseModel):
    title: str | None = None
    content: str | None = None
    regenerate_ai_pre_review: bool = Field(True, serialization_alias="regenerateAiPreReview")

    @field_validator("title")
    @classmethod
    def normalize_title(cls, v: str | None) -> str | None:
        if v is None:
            return None
        s = v.strip()
        if not s:
            raise ValueError("标题不能为空")
        return s

    @field_validator("content")
    @classmethod
    def normalize_content(cls, v: str | None) -> str | None:
        if v is None:
            return None
        s = v.strip()
        if not s:
            raise ValueError("正文不能为空")
        return v


class ApproveBody(BaseModel):
    platforms: list[str] = Field(default_factory=list)
    is_featured: bool = Field(default=False, serialization_alias="isFeatured")

    @field_validator("platforms")
    @classmethod
    def normalize_platform_codes(cls, v: list[str]) -> list[str]:
        cleaned: list[str] = []
        for p in v:
            if p is None:
                continue
            s = str(p).strip()
            if s:
                cleaned.append(s)
        return list(dict.fromkeys(cleaned))


class RejectBody(BaseModel):
    reason: str = Field(..., min_length=1)

    @field_validator("reason")
    @classmethod
    def reason_non_empty_stripped(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("驳回理由不能为空")
        return s


class AiPreReviewBody(BaseModel):
    regenerate: bool = False


class PreUploadAiReviewBody(BaseModel):
    """上传前预审：仅标题+正文，不落库。"""

    model_config = ConfigDict(populate_by_name=True)

    title: str = Field(..., min_length=1)
    content: str = Field(..., min_length=1)


class ArticleStats(BaseModel):
    pending: int
    approved: int
    rejected: int
    total: int
