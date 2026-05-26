from __future__ import annotations

import enum
from datetime import datetime

from sqlalchemy import DateTime, Enum as SAEnum, String, BigInteger, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class UserRole(str, enum.Enum):
    reviewer = "reviewer"
    writer = "writer"


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    login_id: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[UserRole] = mapped_column(
        SAEnum(UserRole, name="user_role", values_callable=lambda x: [e.value for e in x]),
        nullable=False,
    )
    display_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    articles_authored: Mapped[list["Article"]] = relationship(
        "Article", foreign_keys="Article.author_user_id", back_populates="author"
    )
    articles_reviewed: Mapped[list["Article"]] = relationship(
        "Article", foreign_keys="Article.reviewed_by_user_id", back_populates="reviewed_by"
    )
    upload_temps: Mapped[list["ArticleUploadTemp"]] = relationship(
        "ArticleUploadTemp", back_populates="author"
    )
