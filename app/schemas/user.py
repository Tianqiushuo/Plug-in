from pydantic import BaseModel, ConfigDict, Field

from app.models.user import UserRole


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    id: int
    login_id: str = Field(serialization_alias="loginId")
    role: UserRole
    display_name: str | None = Field(None, serialization_alias="displayName")
