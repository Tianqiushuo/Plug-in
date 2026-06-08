from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from typing import Annotated, Any

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
    status,
)
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, func, or_, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, require_reviewer
from app.api.pagination import DEFAULT_PAGE_SIZE, PageSize
from app.constants import DEFAULT_AI_PRE_REVIEW, REVIEW_APPROVE_PLATFORM_CODES
from app.database import get_db
from app.database import SessionLocal
from app.models.article import Article, ArticleStatus
from app.models.article_publish_platform import ArticlePublishPlatform
from app.models.article_upload_temp import ArticleUploadTemp
from app.models.notification import Notification
from app.models.platform import Platform
from app.models.publish_task import PublishTask
from app.models.user import User, UserRole
from app.schemas.article import (
    AiPreReviewBody,
    AiPreReviewFields,
    AiPreReviewQueuedResponse,
    ApproveBody,
    ArticleCreateResponse,
    ArticleDetail,
    ArticleListItem,
    ArticleListResponse,
    ArticleStats,
    ArticleUpdateBody,
    PreUploadAiReviewBody,
    RejectBody,
)
from app.schemas.publish_task import ApproveArticleResponse
from app.schemas.common import DetailMessage
from app.services.cover_generator import generate_cover_data_url
from app.util.datetime_fmt import excerpt_text, split_date_time_utc

router = APIRouter(prefix="/articles", tags=["articles"])

_log = logging.getLogger(__name__)


def _author_label(user: User | None) -> str:
    if user is None:
        return "未知用户"
    return user.display_name or user.login_id


def _apply_access_filters(
    stmt: Any,
    current: User,
    scope_mine: bool,
) -> Any:
    if current.role == UserRole.writer:
        return stmt.where(Article.author_user_id == current.id)
    if scope_mine:
        return stmt.where(Article.author_user_id == current.id)
    return stmt


def _ensure_article_readable(db: Session, article_id: int, current: User) -> Article:
    article = db.scalars(
        select(Article)
        .where(Article.id == article_id)
        .options(joinedload(Article.author))
    ).first()
    if article is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="稿件不存在")
    if current.role == UserRole.writer and article.author_user_id != current.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="无权查看该稿件")
    return article


def _ensure_article_deletable(db: Session, article_id: int, current: User) -> Article:
    article = _ensure_article_readable(db, article_id, current)
    if current.role == UserRole.reviewer:
        return article
    if article.author_user_id != current.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="无权删除")
    return article


def _create_notification(
    db: Session,
    *,
    user_id: int,
    category: str,
    title: str,
    message: str,
    article_id: int | None = None,
) -> None:
    db.add(
        Notification(
            user_id=user_id,
            article_id=article_id,
            category=category,
            title=title,
            message=message,
        )
    )


def _run_ai_pre_review_for_article(article_id: int) -> None:
    from app.services.ai_pre_review_client import AiPreReviewError, request_ai_pre_review

    db = SessionLocal()
    try:
        article = db.get(Article, article_id)
        if article is None:
            return
        article.ai_pre_review_status = "processing"
        article.ai_pre_review_error = None
        article.ai_pre_review_at = datetime.now(timezone.utc)
        db.commit()

        try:
            review_text, review_at = request_ai_pre_review(title=article.title, body_md=article.body_md)
            article.ai_pre_review = review_text
            article.ai_pre_review_status = "ready"
            article.ai_pre_review_error = None
            article.ai_pre_review_at = review_at
            db.commit()
        except AiPreReviewError as e:
            article.ai_pre_review_status = "failed"
            article.ai_pre_review_error = e.message
            article.ai_pre_review_at = datetime.now(timezone.utc)
            db.commit()
    finally:
        db.close()


def compute_article_stats(db: Session, current: User) -> ArticleStats:
    q_base = select(Article.status, func.count(Article.id)).group_by(Article.status)
    if current.role == UserRole.writer:
        q_base = q_base.where(Article.author_user_id == current.id)

    rows = db.execute(q_base).all()
    counts = {ArticleStatus.pending: 0, ArticleStatus.approved: 0, ArticleStatus.rejected: 0}
    for st, n in rows:
        counts[st] = n
    pending = counts[ArticleStatus.pending]
    approved = counts[ArticleStatus.approved]
    rejected = counts[ArticleStatus.rejected]
    return ArticleStats(
        pending=pending, approved=approved, rejected=rejected, total=pending + approved + rejected
    )


@router.get("/stats", response_model=ArticleStats)
def article_stats(
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
) -> ArticleStats:
    return compute_article_stats(db, current)


@router.post("/pre-upload-ai-review-stream")
def pre_upload_ai_review_stream(
    body: PreUploadAiReviewBody,
    _: User = Depends(get_current_user),
) -> StreamingResponse:
    """流式 AI 预审（SSE），逐字转发上游 cowork-sundray 响应。"""
    title = body.title.strip()
    content = body.content
    if not title:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="标题不能为空")
    if not (content or "").strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="正文不能为空")

    def event_generator():
        from app.services.ai_pre_review_client import request_ai_pre_review_stream
        yield from request_ai_pre_review_stream(title=title, body_md=content)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post(
    "/pre-upload-ai-review",
    response_model=AiPreReviewFields,
    response_model_by_alias=True,
)
def pre_upload_ai_review(
    body: PreUploadAiReviewBody,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> AiPreReviewFields:
    """根据标题与 Markdown 正文生成 AI 预审意见（同步，兼容旧前端）。

    关键：先释放 DB 连接再调用 AI，避免长时间占用连接池。
    """
    from app.services.ai_pre_review_client import AiPreReviewError, request_ai_pre_review

    db.close()  # 释放 DB 连接，后续 AI 调用不占用连接池

    title = body.title.strip()
    content = body.content
    if not title:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="标题不能为空")
    if not (content or "").strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="正文不能为空")

    try:
        review_text, review_at = request_ai_pre_review(title=title, body_md=content)
        return AiPreReviewFields(
            ai_pre_review=review_text,
            ai_pre_review_status="ready",
            ai_pre_review_error=None,
            ai_pre_review_at=review_at,
        )
    except AiPreReviewError as e:
        return AiPreReviewFields(
            ai_pre_review="",
            ai_pre_review_status="failed",
            ai_pre_review_error=e.message,
            ai_pre_review_at=datetime.now(timezone.utc),
        )


@router.get("", response_model=ArticleListResponse, response_model_by_alias=True)
def list_articles(
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: PageSize = DEFAULT_PAGE_SIZE,
    status_filter: Annotated[ArticleStatus | None, Query(alias="status")] = None,
    category: Annotated[str | None, Query()] = None,
    q: Annotated[str | None, Query()] = None,
    scope_mine: Annotated[bool, Query(alias="scope_mine")] = False,
    date_from: Annotated[datetime | None, Query(alias="from")] = None,
    date_to: Annotated[datetime | None, Query(alias="to")] = None,
) -> ArticleListResponse:
    stmt = select(Article).options(joinedload(Article.author))
    stmt = _apply_access_filters(stmt, current, scope_mine)

    if status_filter is not None:
        stmt = stmt.where(Article.status == status_filter)
    if category:
        stmt = stmt.where(Article.category == category)
    if date_from is not None:
        stmt = stmt.where(Article.created_at >= date_from)
    if date_to is not None:
        stmt = stmt.where(Article.created_at <= date_to)
    if q and q.strip():
        term = f"%{q.strip()}%"
        stmt = stmt.join(User, Article.author_user_id == User.id).where(
            or_(Article.title.ilike(term), User.login_id.ilike(term), User.display_name.ilike(term))
        )

    count_stmt = select(func.count(Article.id))
    count_stmt = _apply_access_filters(count_stmt, current, scope_mine)
    if status_filter is not None:
        count_stmt = count_stmt.where(Article.status == status_filter)
    if category:
        count_stmt = count_stmt.where(Article.category == category)
    if date_from is not None:
        count_stmt = count_stmt.where(Article.created_at >= date_from)
    if date_to is not None:
        count_stmt = count_stmt.where(Article.created_at <= date_to)
    if q and q.strip():
        term = f"%{q.strip()}%"
        count_stmt = (
            count_stmt.join(User, Article.author_user_id == User.id)
            .where(or_(Article.title.ilike(term), User.login_id.ilike(term), User.display_name.ilike(term)))
        )
    total = db.scalar(count_stmt) or 0

    stmt = select(Article).options(joinedload(Article.author))
    stmt = _apply_access_filters(stmt, current, scope_mine)
    if status_filter is not None:
        stmt = stmt.where(Article.status == status_filter)
    if category:
        stmt = stmt.where(Article.category == category)
    if date_from is not None:
        stmt = stmt.where(Article.created_at >= date_from)
    if date_to is not None:
        stmt = stmt.where(Article.created_at <= date_to)
    if q and q.strip():
        term = f"%{q.strip()}%"
        stmt = stmt.join(User, Article.author_user_id == User.id).where(
            or_(Article.title.ilike(term), User.login_id.ilike(term), User.display_name.ilike(term))
        )

    stmt = stmt.order_by(Article.created_at.desc()).offset((page - 1) * page_size).limit(page_size)
    items_orm = db.scalars(stmt).unique().all()

    items: list[ArticleListItem] = []
    for a in items_orm:
        d, t = split_date_time_utc(a.created_at)
        items.append(
            ArticleListItem(
                id=a.id,
                display_number=a.display_number,
                category=a.category,
                title=a.title,
                original_file_name=a.original_file_name,
                author=_author_label(a.author),
                date=d,
                time=t,
                status=a.status,
                is_featured=a.is_featured,
                reject_reason=a.reject_reason,
                ai_pre_review_excerpt=excerpt_text(a.ai_pre_review) if a.ai_pre_review else None,
                ai_pre_review_status=a.ai_pre_review_status,
                ai_pre_review_error=a.ai_pre_review_error,
                ai_pre_review_at=a.ai_pre_review_at,
                cover_url=a.cover_url,
            )
        )
    return ArticleListResponse(items=items, total=total, page=page, page_size=page_size)


@router.get("/{article_id}", response_model=ArticleDetail, response_model_by_alias=True)
def get_article(
    article_id: int,
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
) -> ArticleDetail:
    article = _ensure_article_readable(db, article_id, current)
    d, tm = split_date_time_utc(article.created_at)
    return ArticleDetail(
        id=article.id,
        display_number=article.display_number,
        category=article.category,
        title=article.title,
        author=_author_label(article.author),
        date=d,
        time=tm,
        status=article.status,
        is_featured=article.is_featured,
        content=article.body_md,
        ai_pre_review=article.ai_pre_review,
        ai_pre_review_status=article.ai_pre_review_status,
        ai_pre_review_error=article.ai_pre_review_error,
        ai_pre_review_at=article.ai_pre_review_at,
        reject_reason=article.reject_reason,
        cover_url=article.cover_url,
    )


@router.post(
    "",
    response_model=ArticleCreateResponse,
    response_model_by_alias=True,
    status_code=status.HTTP_201_CREATED,
)
async def create_article(
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
    file: UploadFile = File(...),
    title: str | None = Form(None),
) -> ArticleCreateResponse:
    if not file.filename or not file.filename.lower().endswith(".md"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="仅支持 .md 文件")
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="文件为空")
    try:
        body_md = raw.decode("utf-8")
    except UnicodeDecodeError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="文件须为 UTF-8 编码的 Markdown",
        ) from e

    max_retries = 3
    for attempt in range(max_retries):
        max_dn = db.scalar(select(func.coalesce(func.max(Article.display_number), 0)))
        next_dn = int(max_dn or 0) + 1
        final_title = (title or "").strip() or file.filename.rsplit(".", 1)[0]

        article = Article(
            display_number=next_dn,
            category="未分类",
            title=final_title,
            body_md=body_md,
            file_size_bytes=len(raw),
            original_file_name=file.filename,
            author_user_id=current.id,
            status=ArticleStatus.pending,
            ai_pre_review="",
            ai_pre_review_status="processing",
            cover_url=generate_cover_data_url(final_title),
        )
        db.add(article)
        try:
            db.commit()
            db.refresh(article)
            break
        except IntegrityError:
            db.rollback()
            if attempt == max_retries - 1:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="系统繁忙，请稍后重试",
                )
    background_tasks.add_task(_run_ai_pre_review_for_article, article.id)
    return ArticleCreateResponse(id=article.id, display_number=article.display_number)


@router.patch("/{article_id}", response_model=ArticleDetail, response_model_by_alias=True)
def update_article(
    article_id: int,
    body: ArticleUpdateBody,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
) -> ArticleDetail:
    article = _ensure_article_readable(db, article_id, current)
    if article.author_user_id != current.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="仅作者可编辑稿件")
    if article.status not in {ArticleStatus.pending, ArticleStatus.rejected}:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="当前状态不允许编辑重提")

    changed = False
    if body.title is not None and body.title != article.title:
        article.title = body.title
        article.cover_url = generate_cover_data_url(body.title)
        changed = True
    if body.content is not None and body.content != article.body_md:
        article.body_md = body.content
        article.file_size_bytes = len(body.content.encode("utf-8"))
        changed = True
    if not changed:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="未检测到可更新内容")

    article.status = ArticleStatus.pending
    article.reject_reason = None
    article.reviewed_by_user_id = None
    article.reviewed_at = None
    if body.regenerate_ai_pre_review:
        article.ai_pre_review = ""
        article.ai_pre_review_status = "processing"
        article.ai_pre_review_error = None
        article.ai_pre_review_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(article)

    if body.regenerate_ai_pre_review:
        background_tasks.add_task(_run_ai_pre_review_for_article, article.id)

    d, tm = split_date_time_utc(article.created_at)
    return ArticleDetail(
        id=article.id,
        display_number=article.display_number,
        category=article.category,
        title=article.title,
        author=_author_label(article.author),
        date=d,
        time=tm,
        status=article.status,
        is_featured=article.is_featured,
        content=article.body_md,
        ai_pre_review=article.ai_pre_review,
        ai_pre_review_status=article.ai_pre_review_status,
        ai_pre_review_error=article.ai_pre_review_error,
        ai_pre_review_at=article.ai_pre_review_at,
        reject_reason=article.reject_reason,
        cover_url=article.cover_url,
    )


@router.post("/{article_id}/approve", response_model=ApproveArticleResponse, response_model_by_alias=True)
def approve_article(
    article_id: int,
    body: ApproveBody,
    db: Session = Depends(get_db),
    reviewer: User = Depends(require_reviewer),
) -> ApproveArticleResponse:
    article = db.get(Article, article_id)
    if article is None:
        _create_notification(
            db,
            user_id=reviewer.id,
            category="publish_api_failed",
            title="发布失败（接口）",
            message=f"稿件 #{article_id} 不存在，无法提交发布。",
        )
        db.commit()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="稿件不存在")
    if article.status != ArticleStatus.pending:
        _create_notification(
            db,
            user_id=reviewer.id,
            article_id=article.id,
            category="publish_api_failed",
            title="发布失败（接口）",
            message=f"稿件「{article.title}」当前状态为 {article.status.value}，不能重复提交发布。",
        )
        db.commit()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="仅待审核稿件可通过")

    platform_codes = body.platforms
    codes = set(platform_codes)
    if codes and (not codes <= REVIEW_APPROVE_PLATFORM_CODES):
        _create_notification(
            db,
            user_id=reviewer.id,
            article_id=article.id,
            category="publish_platform_failed",
            title="发布失败（平台）",
            message=f"稿件「{article.title}」包含不受支持的平台代码，请检查平台选择后重试。",
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="仅可选择审核工作台列出的发布平台",
        )
    valid_set: set[str] = set()
    if codes:
        valid = db.scalars(
            select(Platform.code).where(Platform.code.in_(codes), Platform.enabled.is_(True))
        ).all()
        valid_set = set(valid)
    if codes and (valid_set != codes):
        _create_notification(
            db,
            user_id=reviewer.id,
            article_id=article.id,
            category="publish_platform_failed",
            title="发布失败（平台）",
            message=f"稿件「{article.title}」存在未启用的平台，请先在平台管理中启用后再发布。",
        )
        db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="存在无效或未启用的发布平台代码")

    try:
        db.execute(delete(ArticlePublishPlatform).where(ArticlePublishPlatform.article_id == article.id))
        for c in platform_codes:
            db.add(ArticlePublishPlatform(article_id=article.id, platform_code=c))

        article.status = ArticleStatus.approved
        article.is_featured = body.is_featured
        article.reviewed_by_user_id = reviewer.id
        article.reviewed_at = datetime.now(timezone.utc)
        db.commit()
    except Exception:
        db.rollback()
        # 回滚后 article 对象可能处于不一致状态，重新获取并恢复为 pending
        article = db.get(Article, article_id)
        if article:
            article.status = ArticleStatus.pending
            db.commit()
        _create_notification(
            db,
            user_id=reviewer.id,
            article_id=article_id,
            category="publish_api_failed",
            title="发布失败（接口）",
            message=f"稿件「{article.title if article else article_id}」提交发布时发生系统异常，请稍后重试。",
        )
        db.commit()
        raise

    article = db.get(Article, article_id)
    if article is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="稿件不存在")

    task_row = PublishTask(
        article_id=article.id,
        reviewer_user_id=reviewer.id,
        platform_codes_json=json.dumps(platform_codes, ensure_ascii=False),
        selection_mode="reviewer_locked" if platform_codes else "publisher_select",
        task_state="pending_manual_confirm",
        result_summary="审核通过，待发布端领取并执行发布。" if platform_codes else "审核通过且未指定平台，请发布端选择平台后发布。",
        trace_source="missing",
    )
    db.add(task_row)
    try:
        db.commit()
        db.refresh(task_row)
    except SQLAlchemyError:
        db.rollback()
        _log.exception("publish_tasks insert failed for article_id=%s", article.id)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="无法写入发布任务表。请在后端项目执行：alembic upgrade head，并确认已生成 publish_tasks 表后重试。",
        ) from None

    task_row.client_request_id = f"publish-task-{task_row.id}"
    db.commit()

    return ApproveArticleResponse(
        detail="已通过审核",
        publish_task_id=task_row.id,
        bridge_ok=False,
        agent_post_id=None,
        agent_job_id=None,
        bridge_error=None,
    )


@router.post("/{article_id}/reject", response_model=DetailMessage)
def reject_article(
    article_id: int,
    body: RejectBody,
    db: Session = Depends(get_db),
    reviewer: User = Depends(require_reviewer),
) -> DetailMessage:
    article = db.get(Article, article_id)
    if article is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="稿件不存在")
    if article.status != ArticleStatus.pending:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="仅待审核稿件可驳回")

    db.execute(delete(ArticlePublishPlatform).where(ArticlePublishPlatform.article_id == article.id))

    article.status = ArticleStatus.rejected
    article.reject_reason = body.reason
    article.reviewed_by_user_id = reviewer.id
    article.reviewed_at = datetime.now(timezone.utc)
    db.commit()
    return DetailMessage(detail="已驳回")


@router.delete("/{article_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_article(
    article_id: int,
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
) -> None:
    article = _ensure_article_deletable(db, article_id, current)
    db.execute(delete(ArticleUploadTemp).where(ArticleUploadTemp.article_id == article.id))
    db.delete(article)
    db.commit()


@router.post("/{article_id}/ai-pre-review", response_model=AiPreReviewQueuedResponse)
def trigger_ai_pre_review(
    article_id: int,
    body: AiPreReviewBody,
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
) -> AiPreReviewQueuedResponse:
    article = _ensure_article_readable(db, article_id, current)
    _log.info("ai_pre_review trigger article_id=%s regenerate=%s", article_id, body.regenerate)
    if (
        (article.ai_pre_review_status == "ready")
        and (not body.regenerate)
        and (article.ai_pre_review or "").strip()
        and (article.ai_pre_review.strip() != DEFAULT_AI_PRE_REVIEW.strip())
    ):
        return AiPreReviewQueuedResponse(detail="AI 预审结果已就绪", regenerate=body.regenerate)

    from app.services.ai_pre_review_client import AiPreReviewError, request_ai_pre_review

    article.ai_pre_review_status = "processing"
    # 避免前端在重新预审期间短暂展示旧结果（可能包含不希望暴露的内容）。
    article.ai_pre_review = ""
    article.ai_pre_review_error = None
    article.ai_pre_review_at = datetime.now(timezone.utc)
    db.commit()

    try:
        review_text, review_at = request_ai_pre_review(title=article.title, body_md=article.body_md)
        article.ai_pre_review = review_text
        article.ai_pre_review_status = "ready"
        article.ai_pre_review_error = None
        article.ai_pre_review_at = review_at
        db.commit()
        return AiPreReviewQueuedResponse(detail="AI 预审已完成", regenerate=body.regenerate)
    except AiPreReviewError as e:
        article.ai_pre_review_status = "failed"
        article.ai_pre_review_error = e.message
        article.ai_pre_review_at = datetime.now(timezone.utc)
        db.commit()
        return AiPreReviewQueuedResponse(
            detail=f"AI 预审失败：{e.message}",
            regenerate=body.regenerate,
        )


@router.get("/{article_id}/ai-pre-review", response_model=AiPreReviewFields, response_model_by_alias=True)
def get_ai_pre_review_only(
    article_id: int,
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
) -> AiPreReviewFields:
    article = _ensure_article_readable(db, article_id, current)
    return AiPreReviewFields(
        ai_pre_review=article.ai_pre_review,
        ai_pre_review_status=article.ai_pre_review_status,
        ai_pre_review_error=article.ai_pre_review_error,
        ai_pre_review_at=article.ai_pre_review_at,
    )
