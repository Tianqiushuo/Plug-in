from __future__ import annotations

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class ArticleUploadTemp(Base):
    """上传后、正式入库 articles 前的临时表：正文字段存库 + AI 预审结果。"""

    __tablename__ = "article_upload_temp"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    upload_file_id: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)

    body_md: Mapped[str] = mapped_column(Text, nullable=False, default="")
    original_file_name: Mapped[str] = mapped_column(String(512), nullable=False)
    title: Mapped[str | None] = mapped_column(String(512), nullable=True)

    author_user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id"), nullable=False, index=True
    )

    ai_pre_review: Mapped[str] = mapped_column(Text, nullable=False, default="")
    ai_pre_review_status: Mapped[str | None] = mapped_column(String(24), nullable=True)
    ai_pre_review_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    ai_pre_review_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    article_id: Mapped[int | None] = mapped_column(
        BigInteger,
        ForeignKey("articles.id", ondelete="SET NULL"),
        unique=True,
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    author: Mapped["User"] = relationship("User", back_populates="upload_temps")
    article: Mapped["Article | None"] = relationship(
        "Article", back_populates="upload_temp", uselist=False
    )
