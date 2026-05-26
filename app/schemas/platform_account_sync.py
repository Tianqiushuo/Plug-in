from datetime import datetime

from pydantic import AliasChoices, BaseModel, ConfigDict, Field


class PlatformAccountSyncIn(BaseModel):
    """扩展端推送的单账号状态"""
    model_config = ConfigDict(populate_by_name=True)

    platform: str = Field(..., min_length=1, max_length=64)
    account_id: str = Field(
        ...,
        min_length=1,
        max_length=256,
        validation_alias=AliasChoices("account_id", "accountId"),
    )
    nickname: str | None = Field(None, max_length=128)
    avatar: str | None = None
    enabled: bool = True
    status: str | None = Field(None, max_length=16)  # active/expired/error
    login_id: str | None = Field(
        None,
        max_length=128,
        validation_alias=AliasChoices("login_id", "loginId"),
    )
    last_error: str | None = Field(None, validation_alias=AliasChoices("last_error", "lastError"))
    cookie_expires_at: datetime | None = Field(
        None,
        validation_alias=AliasChoices("cookie_expires_at", "cookieExpiresAt"),
    )
    is_default_publish: bool = Field(
        False,
        validation_alias=AliasChoices("is_default_publish", "isDefaultPublish"),
    )


class PlatformAccountSyncBatchIn(BaseModel):
    """扩展端批量推送"""
    accounts: list[PlatformAccountSyncIn]


class PlatformAccountSyncResponse(BaseModel):
    ok: bool


class PlatformAccountSyncBatchResponse(BaseModel):
    synced: int
