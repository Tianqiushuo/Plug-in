from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.pagination import DEFAULT_PAGE_SIZE, PageSize
from app.database import get_db
from app.models.notification import Notification
from app.models.user import User
from app.schemas.common import DetailMessage
from app.schemas.notification import (
    MarkAllReadResponse,
    NotificationItem,
    NotificationListResponse,
    NotificationUnreadCount,
)

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("", response_model=NotificationListResponse, response_model_by_alias=True)
def list_notifications(
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: PageSize = DEFAULT_PAGE_SIZE,
    unread_only: Annotated[bool, Query(alias="unreadOnly")] = False,
) -> NotificationListResponse:
    stmt = select(Notification).where(Notification.user_id == current.id)
    count_stmt = select(func.count(Notification.id)).where(Notification.user_id == current.id)
    if unread_only:
        stmt = stmt.where(Notification.is_read.is_(False))
        count_stmt = count_stmt.where(Notification.is_read.is_(False))

    total = db.scalar(count_stmt) or 0
    rows = db.scalars(
        stmt.order_by(Notification.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return NotificationListResponse(
        items=[NotificationItem.model_validate(x) for x in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/unread-count", response_model=NotificationUnreadCount)
def unread_count(
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
) -> NotificationUnreadCount:
    unread = db.scalar(
        select(func.count(Notification.id)).where(
            Notification.user_id == current.id,
            Notification.is_read.is_(False),
        )
    ) or 0
    return NotificationUnreadCount(unread=unread)


@router.post("/{notification_id}/read", response_model=DetailMessage)
def mark_read(
    notification_id: int,
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
) -> DetailMessage:
    notification = db.scalar(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.user_id == current.id,
        )
    )
    if notification is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="通知不存在")
    if not notification.is_read:
        notification.is_read = True
        notification.read_at = datetime.now(timezone.utc)
        db.commit()
    return DetailMessage(detail="已标记为已读")


@router.post("/read-all", response_model=MarkAllReadResponse, response_model_by_alias=True)
def mark_all_read(
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
) -> MarkAllReadResponse:
    now = datetime.now(timezone.utc)
    res = db.execute(
        update(Notification)
        .where(
            Notification.user_id == current.id,
            Notification.is_read.is_(False),
        )
        .values(is_read=True, read_at=now)
    )
    db.commit()
    marked = int(res.rowcount or 0)
    return MarkAllReadResponse(marked=marked)
