import logging
from collections.abc import Generator

from sqlalchemy import create_engine, exc
from sqlalchemy.orm import Session, sessionmaker, DeclarativeBase

from app.config import get_settings

logger = logging.getLogger(__name__)


class Base(DeclarativeBase):
    pass


def _engine():
    return create_engine(
        get_settings().database_url,
        pool_pre_ping=True,
        pool_size=15,
        max_overflow=20,
        pool_recycle=600,
    )


engine = _engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        try:
            db.close()
        except exc.SQLAlchemyError as e:
            # 连接已过期/断开时 close() 会触发回滚异常，忽略即可。
            logger.warning("db.close() failed (stale connection): %s", e)
