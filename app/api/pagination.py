"""列表接口共用的分页查询参数类型。"""

from typing import Annotated

from fastapi import Query
from pydantic import AliasChoices

from app.constants import DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE

PageSize = Annotated[
    int,
    Query(
        ge=1,
        le=MAX_PAGE_SIZE,
        validation_alias=AliasChoices("page_size", "pageSize"),
        description=f"每页条数，最大 {MAX_PAGE_SIZE}",
    ),
]

__all__ = ["DEFAULT_PAGE_SIZE", "PageSize"]
