from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


class PublishBundleItem(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: int
    name: str
    platform_codes: list[str] = Field(serialization_alias="platformCodes")
    is_default: bool = Field(serialization_alias="isDefault")
    created_at: datetime = Field(serialization_alias="createdAt")
    updated_at: datetime = Field(serialization_alias="updatedAt")


class PublishBundleCreateBody(BaseModel):
    name: str
    platform_codes: list[str] = Field(serialization_alias="platformCodes")
    is_default: bool = Field(False, serialization_alias="isDefault")

    @field_validator("name")
    @classmethod
    def normalize_name(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("套餐名称不能为空")
        return s

    @field_validator("platform_codes")
    @classmethod
    def normalize_platforms(cls, v: list[str]) -> list[str]:
        cleaned = [str(x).strip() for x in v if str(x).strip()]
        if not cleaned:
            raise ValueError("套餐至少包含一个平台")
        return list(dict.fromkeys(cleaned))


class PublishBundleUpdateBody(BaseModel):
    name: str | None = None
    platform_codes: list[str] | None = Field(None, serialization_alias="platformCodes")
    is_default: bool | None = Field(None, serialization_alias="isDefault")

    @field_validator("name")
    @classmethod
    def normalize_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        s = v.strip()
        if not s:
            raise ValueError("套餐名称不能为空")
        return s

    @field_validator("platform_codes")
    @classmethod
    def normalize_platforms(cls, v: list[str] | None) -> list[str] | None:
        if v is None:
            return None
        cleaned = [str(x).strip() for x in v if str(x).strip()]
        if not cleaned:
            raise ValueError("套餐至少包含一个平台")
        return list(dict.fromkeys(cleaned))


class PublishBundleListResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    items: list[PublishBundleItem]
