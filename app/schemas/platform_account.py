from datetime import datetime

from pydantic import AliasChoices, BaseModel, ConfigDict, Field, field_validator


class PlatformAccountUpsert(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    platform_code: str = Field(
        ...,
        min_length=1,
        max_length=64,
        validation_alias=AliasChoices("platform_code", "platformCode", "platform"),
    )
    login_id: str = Field(
        ...,
        min_length=1,
        max_length=128,
        validation_alias=AliasChoices("login_id", "loginId"),
    )
    password: str = Field(..., min_length=1)

    @field_validator("platform_code")
    @classmethod
    def strip_platform(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("平台不能为空")
        return s

    @field_validator("login_id")
    @classmethod
    def strip_login(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("账号不能为空")
        return s


class PlatformAccountOut(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    id: int
    platform_code: str = Field(serialization_alias="platformCode")
    login_id: str = Field(serialization_alias="loginId")
    created_at: datetime = Field(serialization_alias="createdAt")
    updated_at: datetime = Field(serialization_alias="updatedAt")
    # 扩展端推送的状态字段
    nickname: str | None = None
    avatar: str | None = None
    is_enabled: bool = Field(True, serialization_alias="isEnabled")
    login_status: str | None = Field(None, serialization_alias="loginStatus")
    last_check_at: datetime | None = Field(None, serialization_alias="lastCheckAt")
    cookie_expires_at: datetime | None = Field(None, serialization_alias="cookieExpiresAt")
    last_error: str | None = Field(None, serialization_alias="lastError")
    is_default_publish: bool = Field(False, serialization_alias="isDefaultPublish")


class PlatformAccountListResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    items: list[PlatformAccountOut]


class PlatformAccountVerifyIn(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    platform_code: str = Field(
        ...,
        min_length=1,
        max_length=64,
        validation_alias=AliasChoices("platform_code", "platformCode", "platform"),
    )
    login_id: str = Field(
        ...,
        min_length=1,
        max_length=128,
        validation_alias=AliasChoices("login_id", "loginId"),
    )
    password: str = Field(..., min_length=1)

    @field_validator("platform_code")
    @classmethod
    def strip_platform_verify(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("平台不能为空")
        return s

    @field_validator("login_id")
    @classmethod
    def strip_login_verify(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("账号不能为空")
        return s


class PlatformAccountVerifyOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    platform_code: str = Field(serialization_alias="platformCode")
    valid: bool
    checker: str
    message: str
