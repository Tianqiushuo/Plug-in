from __future__ import annotations

import json

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_reviewer
from app.constants import REVIEW_APPROVE_PLATFORM_CODES
from app.database import get_db
from app.models.publish_bundle import PublishBundle
from app.models.user import User
from app.schemas.publish_bundle import (
    PublishBundleCreateBody,
    PublishBundleItem,
    PublishBundleListResponse,
    PublishBundleUpdateBody,
)

router = APIRouter(prefix="/publish-bundles", tags=["publish-bundles"])


def _to_item(bundle: PublishBundle) -> PublishBundleItem:
    try:
        codes = json.loads(bundle.platform_codes_json)
        platforms = [str(x) for x in codes if str(x).strip()] if isinstance(codes, list) else []
    except json.JSONDecodeError:
        platforms = []
    return PublishBundleItem(
        id=bundle.id,
        name=bundle.name,
        platform_codes=platforms,
        is_default=bundle.is_default,
        created_at=bundle.created_at,
        updated_at=bundle.updated_at,
    )


def _validate_platforms(platforms: list[str]) -> None:
    invalid = sorted(set(platforms) - REVIEW_APPROVE_PLATFORM_CODES)
    if invalid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"套餐包含不支持的平台: {', '.join(invalid)}",
        )


@router.get("", response_model=PublishBundleListResponse, response_model_by_alias=True)
def list_publish_bundles(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> PublishBundleListResponse:
    rows = db.scalars(select(PublishBundle).order_by(PublishBundle.is_default.desc(), PublishBundle.id.asc())).all()
    return PublishBundleListResponse(items=[_to_item(x) for x in rows])


@router.post("", response_model=PublishBundleItem, response_model_by_alias=True)
def create_publish_bundle(
    body: PublishBundleCreateBody,
    db: Session = Depends(get_db),
    reviewer: User = Depends(require_reviewer),
) -> PublishBundleItem:
    _validate_platforms(body.platform_codes)
    exists = db.scalars(select(PublishBundle).where(PublishBundle.name == body.name)).first()
    if exists is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="套餐名称已存在")
    if body.is_default:
        for row in db.scalars(select(PublishBundle)).all():
            row.is_default = False
    row = PublishBundle(
        name=body.name,
        platform_codes_json=json.dumps(body.platform_codes, ensure_ascii=False),
        is_default=body.is_default,
        created_by_user_id=reviewer.id,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _to_item(row)


@router.patch("/{bundle_id}", response_model=PublishBundleItem, response_model_by_alias=True)
def update_publish_bundle(
    bundle_id: int,
    body: PublishBundleUpdateBody,
    db: Session = Depends(get_db),
    _: User = Depends(require_reviewer),
) -> PublishBundleItem:
    row = db.get(PublishBundle, bundle_id)
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="套餐不存在")
    if body.name is not None and body.name != row.name:
        dup = db.scalars(
            select(PublishBundle).where(PublishBundle.name == body.name, PublishBundle.id != bundle_id)
        ).first()
        if dup is not None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="套餐名称已存在")
        row.name = body.name
    if body.platform_codes is not None:
        _validate_platforms(body.platform_codes)
        row.platform_codes_json = json.dumps(body.platform_codes, ensure_ascii=False)
    if body.is_default is not None:
        if body.is_default:
            for x in db.scalars(select(PublishBundle)).all():
                x.is_default = (x.id == row.id)
        else:
            row.is_default = False
    db.commit()
    db.refresh(row)
    return _to_item(row)


@router.delete("/{bundle_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_publish_bundle(
    bundle_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_reviewer),
) -> None:
    row = db.get(PublishBundle, bundle_id)
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="套餐不存在")
    db.delete(row)
    db.commit()
