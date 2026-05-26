from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import Select, func, literal_column, select, union_all
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user
from app.api.pagination import DEFAULT_PAGE_SIZE, PageSize
from app.database import get_db
from app.models.article import Article, ArticleStatus
from app.models.user import User, UserRole
from app.schemas.activity import ActivityItem, ActivityListResponse

router = APIRouter(prefix="/activities", tags=["activities"])


def _author_label(user: User | None) -> str:
    if user is None:
        return "未知用户"
    return user.display_name or user.login_id


def _dt_to_ms(dt: datetime) -> int:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return int(dt.timestamp() * 1000)


def _upload_events_stmt(current: User) -> Select[Any]:
    st: Select[Any] = select(
        Article.created_at.label("ts"),
        literal_column("'upload'").label("kind"),
        Article.id.label("article_id"),
    )
    if current.role == UserRole.writer:
        st = st.where(Article.author_user_id == current.id)
    return st


def _review_events_stmt(current: User) -> Select[Any]:
    st: Select[Any] = select(
        Article.reviewed_at.label("ts"),
        literal_column("'review'").label("kind"),
        Article.id.label("article_id"),
    ).where(
        Article.reviewed_at.isnot(None),
        Article.status.in_((ArticleStatus.approved, ArticleStatus.rejected)),
    )
    if current.role == UserRole.writer:
        st = st.where(Article.author_user_id == current.id)
    return st


def _events_union_subquery(current: User) -> Any:
    return union_all(_upload_events_stmt(current), _review_events_stmt(current)).subquery()


def build_activity_list_response(
    db: Session,
    current: User,
    page: int,
    page_size: int,
) -> ActivityListResponse:
    inner = _events_union_subquery(current)
    total = db.scalar(select(func.count()).select_from(inner)) or 0

    rows = db.execute(
        select(inner.c.ts, inner.c.kind, inner.c.article_id)
        .order_by(inner.c.ts.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    ids = [int(r.article_id) for r in rows]
    articles_by_id: dict[int, Article] = {}
    if ids:
        loaded = db.scalars(
            select(Article)
            .where(Article.id.in_(ids))
            .options(joinedload(Article.author), joinedload(Article.reviewed_by))
        ).unique()
        articles_by_id = {a.id: a for a in loaded.all()}

    items: list[ActivityItem] = []
    for ts, kind, article_id in rows:
        aid = int(article_id)
        article = articles_by_id.get(aid)
        if article is None:
            continue
        if kind == "upload":
            items.append(
                ActivityItem(
                    id=f"upload-{aid}",
                    timestamp=_dt_to_ms(ts),
                    type="info",
                    icon="📤",
                    message=f"{_author_label(article.author)} 上传了稿件「{article.original_file_name}」",
                )
            )
        elif kind == "review":
            if article.status == ArticleStatus.approved:
                rev = _author_label(article.reviewed_by)
                items.append(
                    ActivityItem(
                        id=f"review-approve-{aid}",
                        timestamp=_dt_to_ms(ts),
                        type="success",
                        icon="✅",
                        message=f"{rev} 审核通过了「{article.title}」",
                    )
                )
            else:
                rev = _author_label(article.reviewed_by)
                tail = f"（{article.reject_reason}）" if article.reject_reason else ""
                items.append(
                    ActivityItem(
                        id=f"review-reject-{aid}",
                        timestamp=_dt_to_ms(ts),
                        type="error",
                        icon="⛔",
                        message=f"{rev} 驳回了「{article.title}」{tail}",
                    )
                )

    return ActivityListResponse(items=items, total=total, page=page, page_size=page_size)


@router.get("", response_model=ActivityListResponse, response_model_by_alias=True)
def list_activities(
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: PageSize = DEFAULT_PAGE_SIZE,
) -> ActivityListResponse:
    return build_activity_list_response(db, current, page, page_size)
