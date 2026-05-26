from sqlalchemy import select
from sqlalchemy.orm import Session

from fastapi import APIRouter, Depends, HTTPException, status

from app.api.deps import get_current_user
from app.database import get_db
from app.models.user import User
from app.models.user_platform_credential import UserPlatformCredential
from app.schemas.platform_account import (
    PlatformAccountListResponse,
    PlatformAccountOut,
    PlatformAccountUpsert,
    PlatformAccountVerifyIn,
    PlatformAccountVerifyOut,
)
from app.schemas.platform_account_sync import (
    PlatformAccountSyncBatchIn,
    PlatformAccountSyncBatchResponse,
    PlatformAccountSyncIn,
    PlatformAccountSyncResponse,
)
from app.services.credential_crypto import encrypt_platform_password
from app.services.platform_login_verifier import verify_platform_login

router = APIRouter(prefix="/platform-accounts", tags=["platform-accounts"])


@router.post("", response_model=PlatformAccountOut, response_model_by_alias=True)
def upsert_platform_account(
    body: PlatformAccountUpsert,
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
) -> PlatformAccountOut:
    enc = encrypt_platform_password(body.password)

    row = db.scalar(
        select(UserPlatformCredential).where(
            UserPlatformCredential.user_id == current.id,
            UserPlatformCredential.platform_code == body.platform_code,
        )
    )
    if row is None:
        row = UserPlatformCredential(
            user_id=current.id,
            platform_code=body.platform_code,
            login_id=body.login_id,
            password_encrypted=enc,
        )
        db.add(row)
    else:
        row.login_id = body.login_id
        row.password_encrypted = enc
    db.commit()
    db.refresh(row)
    return PlatformAccountOut.model_validate(row)


@router.get("", response_model=PlatformAccountListResponse, response_model_by_alias=True)
def list_platform_accounts(
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
) -> PlatformAccountListResponse:
    # 审核员可查看全平台所有账号，写手仅查看自己的
    query = select(UserPlatformCredential)
    if current.role.value != "reviewer":
        query = query.where(UserPlatformCredential.user_id == current.id)
    rows = db.scalars(
        query.order_by(UserPlatformCredential.updated_at.desc())
    ).all()
    return PlatformAccountListResponse(items=[PlatformAccountOut.model_validate(r) for r in rows])


@router.post("/verify", response_model=PlatformAccountVerifyOut, response_model_by_alias=True)
def verify_platform_account(
    body: PlatformAccountVerifyIn,
    current: User = Depends(get_current_user),
) -> PlatformAccountVerifyOut:
    _ = current  # 确保只有登录用户可发起校验，避免匿名刷平台登录接口
    result = verify_platform_login(body.platform_code, body.login_id, body.password)
    return PlatformAccountVerifyOut(
        platform_code=body.platform_code,
        valid=result.valid,
        checker=result.checker,
        message=result.message,
    )


@router.post("/sync-status", response_model=PlatformAccountSyncResponse)
def sync_account_status(
    body: PlatformAccountSyncIn,
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
) -> PlatformAccountSyncResponse:
    """接收扩展端单账号状态推送，upsert 模式。"""
    row = db.scalar(
        select(UserPlatformCredential).where(
            UserPlatformCredential.user_id == current.id,
            UserPlatformCredential.platform_code == body.platform,
        )
    )
    if row is None:
        # 仅当扩展端提供了 loginId 时才创建（避免创建空凭证）
        if body.login_id:
            row = UserPlatformCredential(
                user_id=current.id,
                platform_code=body.platform,
                login_id=body.login_id,
                password_encrypted="",  # 扩展端推送不含密码，留待后续绑定
                nickname=body.nickname,
                avatar=body.avatar,
                is_enabled=body.enabled,
                login_status=body.status,
                is_default_publish=body.is_default_publish,
            )
            db.add(row)
    else:
        if body.login_id:
            row.login_id = body.login_id
        row.nickname = body.nickname
        row.avatar = body.avatar
        row.is_enabled = body.enabled
        row.login_status = body.status
        row.last_check_at = body.cookie_expires_at or row.last_check_at
        if body.cookie_expires_at:
            row.cookie_expires_at = body.cookie_expires_at
        row.last_error = body.last_error
        row.is_default_publish = body.is_default_publish
    db.commit()
    db.refresh(row)
    return PlatformAccountSyncResponse(ok=True)


@router.post("/sync-status/batch", response_model=PlatformAccountSyncBatchResponse)
def sync_account_status_batch(
    body: PlatformAccountSyncBatchIn,
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
) -> PlatformAccountSyncBatchResponse:
    """接收扩展端批量状态推送。"""
    synced = 0
    for item in body.accounts:
        row = db.scalar(
            select(UserPlatformCredential).where(
                UserPlatformCredential.user_id == current.id,
                UserPlatformCredential.platform_code == item.platform,
            )
        )
        if row is None:
            if item.login_id:
                row = UserPlatformCredential(
                    user_id=current.id,
                    platform_code=item.platform,
                    login_id=item.login_id,
                    password_encrypted="",
                    nickname=item.nickname,
                    avatar=item.avatar,
                    is_enabled=item.enabled,
                    login_status=item.status,
                    is_default_publish=item.is_default_publish,
                )
                db.add(row)
                synced += 1
        else:
            if item.login_id:
                row.login_id = item.login_id
            row.nickname = item.nickname
            row.avatar = item.avatar
            row.is_enabled = item.enabled
            row.login_status = item.status
            if item.cookie_expires_at:
                row.cookie_expires_at = item.cookie_expires_at
            row.last_error = item.last_error
            row.is_default_publish = item.is_default_publish
            synced += 1
    db.commit()
    return PlatformAccountSyncBatchResponse(synced=synced)


@router.delete("/{platform_code}")
def delete_platform_account(
    platform_code: str,
    db: Session = Depends(get_db),
    current: User = Depends(get_current_user),
) -> dict:
    """删除指定平台账号（扩展端退出登录时调用；审核员可删除任意账号）。"""
    query = select(UserPlatformCredential).where(
        UserPlatformCredential.platform_code == platform_code,
    )
    if current.role.value != "reviewer":
        query = query.where(UserPlatformCredential.user_id == current.id)
    row = db.scalar(query)
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="平台账号不存在",
        )
    db.delete(row)
    db.commit()
    return {"ok": True}
