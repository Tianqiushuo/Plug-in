from __future__ import annotations

import enum
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    DateTime,
    Enum as SAEnum,
    ForeignKey,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class ArticleStatus(str, enum.Enum):
    pending = "pending"
    approved = "approved"
    rejected = "rejected"


class Article(Base):
    __tablename__ = "articles"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    display_number: Mapped[int] = mapped_column(Integer, unique=True, nullable=False)
    category: Mapped[str] = mapped_column(String(64), nullable=False, default="未分类")
    title: Mapped[str] = mapped_column(String(512), nullable=False)

    body_md: Mapped[str] = mapped_column(Text, nullable=False, default="")
    file_size_bytes: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    content_type: Mapped[str | None] = mapped_column(
        String(128), nullable=True, default="text/markdown; charset=utf-8"
    )
    original_file_name: Mapped[str] = mapped_column(String(512), nullable=False)
    cover_url: Mapped[str | None] = mapped_column(Text, nullable=True)

    author_user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id"), nullable=False, index=True
    )
    status: Mapped[ArticleStatus] = mapped_column(
        SAEnum(
            ArticleStatus,
            name="article_status",
            values_callable=lambda x: [e.value for e in x],
        ),
        nullable=False,
    )
    reject_reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    ai_pre_review: Mapped[str] = mapped_column(Text, nullable=False, default="")
    ai_pre_review_status: Mapped[str | None] = mapped_column(String(24), nullable=True)
    ai_pre_review_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    ai_pre_review_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    is_featured: Mapped[bool] = mapped_column(nullable=False, default=False)

    reviewed_by_user_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("users.id"), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    author: Mapped["User"] = relationship(
        "User", foreign_keys="Article.author_user_id", back_populates="articles_authored"
    )
    reviewed_by: Mapped["User | None"] = relationship(
        "User", foreign_keys="Article.reviewed_by_user_id", back_populates="articles_reviewed"
    )
    publish_targets: Mapped[list["ArticlePublishPlatform"]] = relationship(
        "ArticlePublishPlatform", back_populates="article", cascade="all, delete-orphan"
    )
    upload_temp: Mapped["ArticleUploadTemp | None"] = relationship(
        "ArticleUploadTemp", back_populates="article", uselist=False
    )
    publish_tasks: Mapped[list["PublishTask"]] = relationship(
        "PublishTask", back_populates="article", cascade="all, delete-orphan"
    )
