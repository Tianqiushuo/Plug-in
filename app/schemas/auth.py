from pydantic import AliasChoices, BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.user import UserRole
from app.schemas.user import UserOut


class LoginRequest(BaseModel):
    login_id: str = Field(
        ...,
        min_length=1,
        max_length=64,
        validation_alias=AliasChoices("login_id", "loginId"),
    )
    password: str = Field(..., min_length=1)

    @field_validator("login_id")
    @classmethod
    def strip_login_id(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("账号 ID 不能为空")
        return s


class TokenResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    access_token: str = Field(serialization_alias="accessToken")
    token_type: str = Field(default="bearer", serialization_alias="tokenType")
    user: UserOut


class LogoutMessage(BaseModel):
    detail: str = "已退出登录"


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(
        ...,
        min_length=1,
        validation_alias=AliasChoices("current_password", "currentPassword"),
    )
    new_password: str = Field(
        ...,
        min_length=1,
        validation_alias=AliasChoices("new_password", "newPassword"),
    )
    confirm_new_password: str = Field(
        ...,
        min_length=1,
        validation_alias=AliasChoices("confirm_new_password", "confirmNewPassword"),
    )

    @field_validator("new_password")
    @classmethod
    def password_bcrypt_limit(cls, v: str) -> str:
        if len(v.encode("utf-8")) > 72:
            raise ValueError("密码过长（bcrypt 最多 72 字节）")
        return v

    @model_validator(mode="after")
    def passwords_match(self) -> "ChangePasswordRequest":
        if self.new_password != self.confirm_new_password:
            raise ValueError("两次输入的新密码不一致")
        return self


class PasswordChangedMessage(BaseModel):
    detail: str = "密码已修改"


class RegisterRequest(BaseModel):
    """注册新用户（需由已登录审核员调用）。"""

    login_id: str = Field(
        ...,
        min_length=1,
        max_length=64,
        validation_alias=AliasChoices("login_id", "loginId"),
    )
    password: str = Field(..., min_length=1)
    role: UserRole

    @field_validator("login_id")
    @classmethod
    def strip_login_id(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("账号不能为空")
        return s

    @field_validator("password")
    @classmethod
    def password_bcrypt_limit(cls, v: str) -> str:
        if len(v.encode("utf-8")) > 72:
            raise ValueError("密码过长（bcrypt 最多 72 字节）")
        return v
