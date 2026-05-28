from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, field_validator
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, require_reviewer
from app.constants import PLATFORM_DISPLAY_NAMES, REVIEW_APPROVE_PLATFORM_CODES
from app.database import get_db
from app.models.article import Article
from app.models.publish_task import PublishTask
from app.models.platform import Platform
from app.models.user import User, UserRole
from app.schemas.publish_task import (
    PublishTaskListItem,
    PublishTaskListResponse,
    PublishTaskResultItem,
    PublishTaskTarget,
)
from app.services.agent_bridge_client import (
    AgentBridgeError,
    bridge_cancel_job,
    bridge_find_job,
    bridge_get_job,
    bridge_publish_post_with_request,
    dispatch_publish_for_article,
    normalize_bridge_job,
    summarize_job,
)

router = APIRouter(prefix="/publish-tasks", tags=["publish-tasks"])


class JobReportResultItem(BaseModel):
    platform: str
    accountId: str
    status: str
    url: str | None = None
    error: str | None = None


class JobReportPayload(BaseModel):
    jobId: str
    clientRequestId: str | None = None
    status: str  # 'success' | 'failed' | 'reviewing'
    error: str | None = None
    url: str | None = None
    platform: str | None = None
    accountId: str | None = None
    results: list[JobReportResultItem] | None = None


class DispatchBody(BaseModel):
    platforms: list[str]

    @field_validator("platforms")
    @classmethod
    def normalize_platforms(cls, v: list[str]) -> list[str]:
        cleaned = [str(x).strip() for x in v if str(x).strip()]
        if not cleaned:
            raise ValueError("请至少选择一个平台")
        return list(dict.fromkeys(cleaned))


def _platform_labels(codes: list[str]) -> list[str]:
    return [PLATFORM_DISPLAY_NAMES.get(c, c) for c in codes]


def _parse_codes(raw: str) -> list[str]:
    try:
        data = json.loads(raw)
        if isinstance(data, list):
            return [str(x) for x in data if x]
    except json.JSONDecodeError:
        pass
    return []


def _writer_scope(q: Any, current: User) -> Any:
    if current.role == UserRole.writer:
        return q.where(Article.author_user_id == current.id)
    return q


def _raise_db_schema_hint(exc: SQLAlchemyError) -> None:
    message = str(exc).lower()
    if "client_request_id" in message or "trace_source" in message:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="发布任务表结构未更新。请在 mod_pl-api 执行 `alembic upgrade head` 后重启服务。",
        ) from exc
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail=f"发布任务查询失败：{exc}",
    ) from exc


def _ensure_task_readable(db: Session, task_id: int, current: User) -> PublishTask:
    task = db.scalars(
        select(PublishTask).where(PublishTask.id == task_id).options(joinedload(PublishTask.article))
    ).first()
    if task is None or task.article is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="任务不存在")
    if current.role == UserRole.writer and task.article.author_user_id != current.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="无权查看该任务")
    return task


def _build_client_request_id(task: PublishTask) -> str:
    existing = (task.client_request_id or "").strip()
    if existing:
        return existing
    return f"publish-task-{task.id}"


def _try_recover_job_tracking(task: PublishTask, platform_codes: list[str]) -> bool:
    # 扩展已上报结果，直接使用 DB 数据，不再尝试连接 bridge。
    if (task.trace_source or "").strip() == "extension_report":
        return True
    post_id = (task.agent_post_id or "").strip()
    if not post_id:
        return False
    try:
        payload = bridge_find_job(
            client_request_id=(task.client_request_id or "").strip() or None,
            post_id=post_id,
            platform_codes=platform_codes or None,
        )
    except AgentBridgeError:
        return False
    if not payload.get("found"):
        return False
    job = payload.get("job")
    if not isinstance(job, dict) or not job.get("jobId"):
        return False

    normalized = normalize_bridge_job(job)
    task.agent_job_id = str(job["jobId"])
    task.task_state = normalized["state"] or task.task_state
    task.result_summary = summarize_job(normalized)
    task.results_json = json.dumps(normalized["results"] or [], ensure_ascii=False)
    task.error_message = None
    task.trace_source = "recovered"
    return True


def _refresh_task_from_bridge(db: Session, task: PublishTask) -> None:
    # 扩展已上报结果，直接使用 DB 数据，不再尝试连接 bridge。
    if (task.trace_source or "").strip() == "extension_report":
        # 确保终态任务不会被覆盖为中间态。
        if (task.task_state or "").strip() in {"published", "verified", "promoted"}:
            return
        codes = _parse_codes(task.platform_codes_json)
        if not task.client_request_id:
            task.client_request_id = _build_client_request_id(task)
        if not task.agent_job_id:
            _try_recover_job_tracking(task, codes)
        return

    codes = _parse_codes(task.platform_codes_json)
    if not task.client_request_id:
        task.client_request_id = _build_client_request_id(task)
    if not task.agent_job_id:
        if _try_recover_job_tracking(task, codes):
            return
        return
    try:
        job = bridge_get_job(task.agent_job_id)
    except AgentBridgeError as e:
        if e.code == "job_not_found":
            task.agent_job_id = None
            task.trace_source = "missing"
            if _try_recover_job_tracking(task, codes):
                return
        # bridge 连接失败时，不覆盖已有的状态和摘要，仅追加错误提示。
        if not (task.trace_source or "").strip():
            task.error_message = e.message
            task.result_summary = f"同步桥接状态失败：{e.message}"
        return
    normalized = normalize_bridge_job(job)
    task.task_state = normalized["state"] or task.task_state
    task.result_summary = summarize_job(normalized)
    task.results_json = json.dumps(normalized["results"] or [], ensure_ascii=False)
    err = job.get("error")
    task.error_message = err if isinstance(err, str) else task.error_message
    task.trace_source = "direct"


def _task_to_item(task: PublishTask) -> PublishTaskListItem:
    article = task.article
    title = article.title if article else ""
    codes = _parse_codes(task.platform_codes_json)
    targets = [PublishTaskTarget(platform=c) for c in codes]
    labels = _platform_labels(codes)
    results: list[PublishTaskResultItem] = []
    try:
        raw_results = json.loads(task.results_json or "[]")
    except json.JSONDecodeError:
        raw_results = []
    if isinstance(raw_results, list):
        for r in raw_results:
            if not isinstance(r, dict):
                continue
            results.append(
                PublishTaskResultItem(
                    platform=str(r.get("platform") or ""),
                    status=str(r.get("status") or ""),
                    account_id=r.get("accountId") if r.get("accountId") is not None else None,
                    url=r.get("url") if isinstance(r.get("url"), str) else None,
                    error=r.get("error") if isinstance(r.get("error"), str) else None,
                    updated_at=int(r["updatedAt"]) if isinstance(r.get("updatedAt"), (int, float)) else None,
                )
            )
    prog = 100
    if task.task_state == "dispatching":
        prog = 10
    error_msg = task.error_message
    summary = task.result_summary or ""
    has_job_trace = bool(task.agent_job_id and str(task.agent_job_id).strip())
    if task.task_state == "pending_manual_confirm":
        # 管理台语义：待人工确认表示审核通过，等待发布端执行。
        if has_job_trace:
            error_msg = None
            if not summary or ("失败" in summary) or ("异常" in summary):
                summary = "草稿已下发到插件，待插件端确认发布"
        else:
            # 无 jobId：审核通过，尚未下发到桥接，等待发布端执行。
            if not summary or "待插件端确认发布" in summary:
                summary = "审核通过，待发布端领取并执行发布"

    trace_source = (task.trace_source or "").strip().lower()
    if trace_source not in {"direct", "recovered", "missing", "extension_report"}:
        trace_source = "direct" if has_job_trace else "missing"

    return PublishTaskListItem(
        id=task.id,
        article_id=task.article_id,
        article_title=title,
        targets=targets,
        target_labels=labels,
        selection_mode=(task.selection_mode or "reviewer_locked"),
        client_request_id=task.client_request_id or "",
        post_id=task.agent_post_id or "",
        job_id=task.agent_job_id or "",
        trace_source=trace_source,
        state=task.task_state,
        progress=prog,
        result_summary=summary,
        error=error_msg,
        results=results,
        created_at=task.created_at,
        updated_at=task.updated_at,
    )


@router.post("/{job_id}/report", response_model=PublishTaskListItem, response_model_by_alias=True)
def report_job_result(
    job_id: str,
    body: JobReportPayload,
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
) -> PublishTaskListItem:
    """接收扩展端直接上报的 job 执行结果，更新 publish_tasks 表。"""
    try:
        task = db.scalars(
            select(PublishTask).where(PublishTask.agent_job_id == job_id)
        ).first()
        # agent_job_id 为空时（审核通过直接创建的任务），通过 client_request_id 匹配
        if task is None and body.clientRequestId:
            task = db.scalars(
                select(PublishTask).where(PublishTask.client_request_id == body.clientRequestId)
            ).first()
        if task is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="任务不存在或尚未建立追踪",
            )

        bridge_compat = {
            "state": body.status,
            "results": [dict(r) for r in (body.results or [])],
        }
        normalized = normalize_bridge_job(bridge_compat)

        task.task_state = normalized["state"] or task.task_state
        task.result_summary = summarize_job(normalized)
        task.results_json = json.dumps(normalized["results"] or [], ensure_ascii=False)
        if normalized["state"] == "published":
            task.error_message = None
        elif normalized["state"] == "pending_manual_confirm":
            # 发布中/待人工确认不应保留旧的「失败」错误文案
            task.error_message = None
        elif body.error:
            task.error_message = body.error
        task.trace_source = "extension_report"

        db.commit()
        db.refresh(task)
        return _task_to_item(task)
    except SQLAlchemyError as exc:
        _raise_db_schema_hint(exc)


@router.get("", response_model=PublishTaskListResponse, response_model_by_alias=True)
def list_publish_tasks(
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
    state_filter: Annotated[str | None, Query(alias="state")] = None,
    days: Annotated[int | None, Query(ge=1, le=366)] = None,
    refresh_pending: Annotated[bool, Query(alias="refreshPending")] = False,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
) -> PublishTaskListResponse:
    try:
        base = select(PublishTask).join(Article, PublishTask.article_id == Article.id)
        base = _writer_scope(base, current)

        count_stmt = select(func.count(PublishTask.id)).select_from(PublishTask).join(
            Article, PublishTask.article_id == Article.id
        )
        count_stmt = _writer_scope(count_stmt, current)
        if state_filter:
            count_stmt = count_stmt.where(PublishTask.task_state == state_filter)
        if days is not None:
            cutoff = datetime.now(timezone.utc) - timedelta(days=days)
            count_stmt = count_stmt.where(PublishTask.created_at >= cutoff)
        total = db.scalar(count_stmt) or 0

        stmt = base.options(joinedload(PublishTask.article))
        if state_filter:
            stmt = stmt.where(PublishTask.task_state == state_filter)
        if days is not None:
            cutoff = datetime.now(timezone.utc) - timedelta(days=days)
            stmt = stmt.where(PublishTask.created_at >= cutoff)

        stmt = stmt.order_by(PublishTask.created_at.desc()).offset((page - 1) * page_size).limit(page_size)
        rows = db.scalars(stmt).unique().all()

        if refresh_pending:
            for t in rows:
                # 跳过扩展已上报或已达终态的任务，避免无效 bridge 连接。
                if (t.trace_source or "").strip() == "extension_report":
                    continue
                if (t.task_state or "").strip() in {"published", "verified", "promoted"}:
                    continue
                if t.task_state in {"pending_manual_confirm", "dispatching", "failed"} and (
                    t.agent_job_id or t.agent_post_id
                ):
                    _refresh_task_from_bridge(db, t)
            db.commit()
            for t in rows:
                db.refresh(t)

        items = [_task_to_item(t) for t in rows]
        return PublishTaskListResponse(items=items, total=total)
    except SQLAlchemyError as exc:
        _raise_db_schema_hint(exc)


@router.get("/metrics")
def publish_task_metrics(
    db: Session = Depends(get_db),
    _: User = Depends(require_reviewer),
) -> dict[str, Any]:
    state_rows = db.execute(
        select(PublishTask.task_state, func.count(PublishTask.id)).group_by(PublishTask.task_state)
    ).all()
    trace_rows = db.execute(
        select(PublishTask.trace_source, func.count(PublishTask.id)).group_by(PublishTask.trace_source)
    ).all()
    mode_rows = db.execute(
        select(PublishTask.selection_mode, func.count(PublishTask.id)).group_by(PublishTask.selection_mode)
    ).all()
    return {
        "states": {str(k): int(v) for k, v in state_rows},
        "traceSources": {str(k or "missing"): int(v) for k, v in trace_rows},
        "selectionModes": {str(k or "reviewer_locked"): int(v) for k, v in mode_rows},
        "generatedAt": datetime.now(timezone.utc),
    }


@router.post("/{task_id}/dispatch", response_model=PublishTaskListItem, response_model_by_alias=True)
def dispatch_publish_task(
    task_id: int,
    body: DispatchBody,
    db: Session = Depends(get_db),
    reviewer: User = Depends(require_reviewer),
) -> PublishTaskListItem:
    try:
        task = _ensure_task_readable(db, task_id, reviewer)
        if task.selection_mode != "publisher_select":
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="该任务不支持二次选平台下发")
        if task.agent_job_id:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="任务已下发，无需重复操作")

        codes = body.platforms
        if not set(codes) <= REVIEW_APPROVE_PLATFORM_CODES:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="存在不支持的平台代码")
        valid = db.scalars(
            select(Platform.code).where(Platform.code.in_(codes), Platform.enabled.is_(True))
        ).all()
        if set(valid) != set(codes):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="存在无效或未启用的平台代码")

        task.platform_codes_json = json.dumps(codes, ensure_ascii=False)
        task.client_request_id = _build_client_request_id(task)
        task.selection_mode = "reviewer_locked"

        article = task.article
        if article is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="关联稿件不存在")
        post_id, job_id, job, health = dispatch_publish_for_article(
            title=article.title,
            body_md=article.body_md,
            summary=article.ai_pre_review or "",
            article_id=article.id,
            platform_codes=codes,
            client_request_id=task.client_request_id,
            cover_url=getattr(article, "cover_url", None),
            selection_mode=task.selection_mode,
        )
        normalized = normalize_bridge_job(job)
        task.agent_post_id = post_id
        task.agent_job_id = job_id
        task.trace_source = "direct"
        task.task_state = normalized["state"] or "pending_manual_confirm"
        task.result_summary = summarize_job(normalized)
        task.results_json = json.dumps(normalized["results"] or [], ensure_ascii=False)
        ver = health.get("version")
        task.bridge_version = str(ver) if ver is not None else None
        task.error_message = None

        db.commit()
        db.refresh(task)
        return _task_to_item(task)
    except AgentBridgeError as e:
        task = _ensure_task_readable(db, task_id, reviewer)
        task.task_state = "failed"
        task.trace_source = "missing"
        task.error_message = e.message
        task.result_summary = f"下发失败：{e.message}"
        db.commit()
        db.refresh(task)
        return _task_to_item(task)
    except SQLAlchemyError as exc:
        _raise_db_schema_hint(exc)


@router.post("/{task_id}/refresh", response_model=PublishTaskListItem, response_model_by_alias=True)
def refresh_publish_task(
    task_id: int,
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
) -> PublishTaskListItem:
    try:
        task = _ensure_task_readable(db, task_id, current)
        _refresh_task_from_bridge(db, task)
        db.commit()
        db.refresh(task)
        task = _ensure_task_readable(db, task_id, current)
        return _task_to_item(task)
    except SQLAlchemyError as exc:
        _raise_db_schema_hint(exc)


@router.post("/{task_id}/retry", response_model=PublishTaskListItem, response_model_by_alias=True)
def retry_publish_task(
    task_id: int,
    db: Session = Depends(get_db),
    reviewer: User = Depends(require_reviewer),
) -> PublishTaskListItem:
    try:
        task = _ensure_task_readable(db, task_id, reviewer)
        article = task.article
        codes = _parse_codes(task.platform_codes_json)
        if not codes:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="任务缺少平台信息")
        try:
            task.client_request_id = _build_client_request_id(task)
            if task.agent_post_id:
                job_id = bridge_publish_post_with_request(
                    task.agent_post_id,
                    codes,
                    client_request_id=task.client_request_id,
                )
                job = bridge_get_job(job_id)
                normalized = normalize_bridge_job(job)
                task.agent_job_id = job_id
                task.trace_source = "direct"
            else:
                post_id, job_id, job, health = dispatch_publish_for_article(
                    title=article.title,
                    body_md=article.body_md,
                    summary=article.ai_pre_review or "",
                    article_id=article.id,
                    platform_codes=codes,
                    client_request_id=task.client_request_id,
                    cover_url=getattr(article, "cover_url", None),
                    selection_mode=task.selection_mode,
                )
                normalized = normalize_bridge_job(job)
                task.agent_post_id = post_id
                task.agent_job_id = job_id
                task.trace_source = "direct"
                ver = health.get("version")
                task.bridge_version = str(ver) if ver is not None else None
            task.task_state = normalized["state"] or "pending_manual_confirm"
            task.result_summary = summarize_job(normalized)
            task.results_json = json.dumps(normalized["results"] or [], ensure_ascii=False)
            task.error_message = None
        except AgentBridgeError as e:
            if e.post_id:
                task.agent_post_id = e.post_id
            if _try_recover_job_tracking(task, codes):
                db.commit()
                db.refresh(task)
                return _task_to_item(task)
            # 没有 jobId 代表任务追踪未建立；统一标记失败并提示重试，避免误判为"待确认"。
            task.task_state = "failed"
            task.trace_source = "missing"
            task.error_message = e.message
            if task.agent_post_id:
                task.result_summary = f"已创建草稿但未建立任务追踪：{e.message}"
            else:
                task.result_summary = f"重试失败：{e.message}"
        db.commit()
        db.refresh(task)
        return _task_to_item(task)
    except SQLAlchemyError as exc:
        _raise_db_schema_hint(exc)


@router.post("/{task_id}/cancel", response_model=PublishTaskListItem, response_model_by_alias=True)
def cancel_publish_task(
    task_id: int,
    db: Session = Depends(get_db),
    reviewer: User = Depends(require_reviewer),
) -> PublishTaskListItem:
    try:
        task = _ensure_task_readable(db, task_id, reviewer)
        if task.agent_job_id:
            try:
                bridge_cancel_job(task.agent_job_id)
            except AgentBridgeError:
                pass
        task.task_state = "failed"
        task.error_message = task.error_message or "已取消"
        task.result_summary = "任务已取消"
        db.commit()
        db.refresh(task)
        return _task_to_item(task)
    except SQLAlchemyError as exc:
        _raise_db_schema_hint(exc)
