from __future__ import annotations

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class PublishTask(Base):
    """审核通过后向 SyncCaster 桥接下发的发布任务记录。"""

    __tablename__ = "publish_tasks"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    article_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("articles.id", ondelete="CASCADE"), nullable=False, index=True
    )
    reviewer_user_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )

    platform_codes_json: Mapped[str] = mapped_column(Text, nullable=False)
    selection_mode: Mapped[str] = mapped_column(String(32), nullable=False, default="reviewer_locked")
    client_request_id: Mapped[str | None] = mapped_column(String(192), nullable=True, index=True)
    agent_post_id: Mapped[str | None] = mapped_column(String(192), nullable=True)
    agent_job_id: Mapped[str | None] = mapped_column(String(192), nullable=True, index=True)
    trace_source: Mapped[str | None] = mapped_column(String(32), nullable=True)

    task_state: Mapped[str] = mapped_column(String(48), nullable=False, index=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    result_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    results_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    bridge_version: Mapped[str | None] = mapped_column(String(64), nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    article: Mapped["Article"] = relationship("Article", back_populates="publish_tasks")
