"""平台账号密码：使用 Fernet + 派生自主密钥，用于库内密文存储（非不可逆哈希，便于合规场景下解密）。"""

from __future__ import annotations

import base64
import hashlib

from cryptography.fernet import Fernet

from app.config import get_settings


def _fernet() -> Fernet:
    settings = get_settings()
    # 使用独立密钥优先，未配置时从 JWT secret 加盐派生（向后兼容）
    if settings.credential_encryption_key:
        key = settings.credential_encryption_key.encode("utf-8")
        # 确保是有效的 Fernet key 格式（32 字节 base64 编码 = 44 字符）
        if len(key) != 44:
            key = base64.urlsafe_b64encode(hashlib.sha256(key).digest())
    else:
        secret = settings.jwt_secret.encode("utf-8")
        key = base64.urlsafe_b64encode(hashlib.sha256(b"credential-encryption-v1:" + secret).digest())
    return Fernet(key)


def encrypt_platform_password(plain: str) -> str:
    return _fernet().encrypt(plain.encode("utf-8")).decode("ascii")


def decrypt_platform_password(token: str) -> str:
    return _fernet().decrypt(token.encode("ascii")).decode("utf-8")
