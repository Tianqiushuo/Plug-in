from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_current_user_optional
from app.database import get_db
from app.models.user import User, UserRole
from app.schemas.auth import (
    ChangePasswordRequest,
    LoginRequest,
    LogoutMessage,
    PasswordChangedMessage,
    RegisterRequest,
    TokenResponse,
)
from app.schemas.user import UserOut
from app.services.security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post(
    "/register",
    response_model=UserOut,
    response_model_by_alias=True,
    status_code=status.HTTP_201_CREATED,
)
def register(
    body: RegisterRequest,
    db: Session = Depends(get_db),
    current: User | None = Depends(get_current_user_optional),
) -> UserOut:
    """未登录仅可注册写手；已登录审核员可为他人注册写手或审核员。"""
    if current is None:
        if body.role != UserRole.writer:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="未登录仅可注册写手账号；审核员账号须由已登录审核员创建",
            )
    elif current.role != UserRole.reviewer:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="仅审核员可为他人注册账号",
        )
    exists = db.scalar(select(User).where(User.login_id == body.login_id))
    if exists is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="账号已存在")
    user = User(
        login_id=body.login_id,
        password_hash=hash_password(body.password),
        role=body.role,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="账号已存在")
    db.refresh(user)
    return UserOut.model_validate(user)


@router.post("/login", response_model=TokenResponse, response_model_by_alias=True)
def login(body: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    user = db.scalar(select(User).where(User.login_id == body.login_id))
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="账号或密码错误",
            headers={"WWW-Authenticate": "Bearer"},
        )
    token = create_access_token(str(user.id))
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/logout", response_model=LogoutMessage)
def logout() -> LogoutMessage:
    return LogoutMessage()


@router.get("/me", response_model=UserOut, response_model_by_alias=True)
def me(current: User = Depends(get_current_user)) -> UserOut:
    return UserOut.model_validate(current)


@router.post("/change-password", response_model=PasswordChangedMessage)
def change_password(
    body: ChangePasswordRequest,
    current: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PasswordChangedMessage:
    if not verify_password(body.current_password, current.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="原密码错误",
            headers={"WWW-Authenticate": "Bearer"},
        )
    current.password_hash = hash_password(body.new_password)
    db.add(current)
    db.commit()
    return PasswordChangedMessage()
