"""
YAML 统一配置加载器
类似 Spring Boot 的配置加载机制：
  1. 加载 application.yaml（公共基础配置）
  2. 根据 APP_ENV 环境变量加载 application-{env}.yaml
  3. 环境变量覆盖 YAML 中的 ${VAR} 占位符
  4. .env 文件中的配置最后覆盖

环境激活方式：
  - export APP_ENV=dev    # 开发
  - export APP_ENV=test   # 测试
  - export APP_ENV=prod   # 生产
  - 默认使用 dev 环境
"""

import logging
import os
import re
import secrets
from functools import lru_cache
from pathlib import Path

import yaml
from dotenv import load_dotenv
from pydantic import BaseModel, model_validator

logger = logging.getLogger(__name__)

# ============================================================
# 配置目录解析
# ============================================================

CONFIG_DIR = Path(__file__).parent.parent / "config"


def _get_active_env() -> str:
    """获取当前激活的环境，优先使用 APP_ENV，其次使用 ENV，默认 dev"""
    return os.getenv("APP_ENV") or os.getenv("ENV", "dev")


def _load_yaml(path: Path) -> dict:
    """安全加载 YAML 文件"""
    if not path.exists():
        logger.warning("配置文件不存在: %s", path)
        return {}
    with open(path, "r", encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


def _resolve_env_vars(value: str) -> str:
    """
    解析 ${VAR} 或 ${VAR:default} 占位符
    - ${DB_PASSWORD}           → 环境变量 DB_PASSWORD
    - ${DB_HOST:127.0.0.1}     → 环境变量 DB_HOST，未设置则用 127.0.0.1
    """
    pattern = re.compile(r"\$\{([^}:]+)(?::([^}]*))?\}")

    def _replace(match: re.Match) -> str:
        var_name = match.group(1)
        default = match.group(2)
        env_val = os.getenv(var_name)
        if env_val is not None:
            return env_val
        if default is not None:
            return default
        return match.group(0)  # 未找到且无默认值，保留原文

    return pattern.sub(_replace, value)


def _deep_merge(base: dict, override: dict) -> dict:
    """深度合并两个字典，override 优先"""
    result = base.copy()
    for key, val in override.items():
        if key in result and isinstance(result[key], dict) and isinstance(val, dict):
            result[key] = _deep_merge(result[key], val)
        else:
            result[key] = val
    return result


def _resolve_all_env_vars(cfg: dict) -> dict:
    """递归解析配置中所有的 ${VAR} 占位符"""
    result = {}
    for key, val in cfg.items():
        if isinstance(val, dict):
            result[key] = _resolve_all_env_vars(val)
        elif isinstance(val, str):
            result[key] = _resolve_env_vars(val)
        else:
            result[key] = val
    return result


# ============================================================
# 配置加载
# ============================================================

def load_config() -> dict:
    """
    加载配置（Spring Boot 风格）:
      1. application.yaml          基础配置
      2. application-{env}.yaml    环境覆盖
      3. 环境变量 ${VAR} 替换
      4. .env 文件最终覆盖
    """
    active_env = _get_active_env()

    # 1. 加载公共基础配置
    base_cfg = _load_yaml(CONFIG_DIR / "application.yaml")

    # 2. 加载环境覆盖配置
    env_cfg = _load_yaml(CONFIG_DIR / f"application-{active_env}.yaml")

    # 3. 深度合并
    merged = _deep_merge(base_cfg, env_cfg)

    # 4. 解析环境变量占位符
    merged = _resolve_all_env_vars(merged)

    # 5. 加载 .env 文件（最后覆盖）
    env_path = Path(".env")
    if env_path.exists():
        load_dotenv(env_path, override=True)
        # .env 中的值也需要解析占位符
        for key in merged:
            env_val = os.getenv(key.upper())
            if env_val:
                merged[key] = _resolve_env_vars(env_val)

    logger.info("配置加载完成 | 环境: %s | 基础: application.yaml | 覆盖: application-%s.yaml", active_env, active_env)
    return merged


# ============================================================
# Pydantic Settings（保持向后兼容）
# ============================================================

class Settings(BaseModel):
    """应用配置（从 YAML 加载）"""

    database_url: str
    jwt_secret: str
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 10080
    cors_origins: str = "*"
    synccaster_agent_base: str = "http://127.0.0.1:39124"
    ai_pre_review_base_url: str = "http://10.6.148.84:8001"
    ai_pre_review_workspace_id: int = 977
    ai_pre_review_employee_code: str = "7579"
    ai_pre_review_jwt_secret: str = "change-me-to-random-32-hex"
    ai_pre_review_user_id: int = 49412
    ai_pre_review_org_id: int = 1
    ai_pre_review_role: str = "admin"
    credential_encryption_key: str | None = None

    @classmethod
    def from_yaml(cls) -> "Settings":
        """从 YAML 配置创建设置实例"""
        cfg = load_config()

        # 组装 database_url
        db = cfg.get("database", {})
        database_url = cfg.get("database_url") or (
            f"{db.get('driver', 'mysql+pymysql')}://{db.get('username', 'root')}:{db.get('password', '')}"
            f"@{db.get('host', '127.0.0.1')}:{db.get('port', 3306)}"
            f"/{db.get('name', 'moderation_platform')}?charset={db.get('charset', 'utf8mb4')}"
        )

        jwt = cfg.get("jwt", {})
        ai = cfg.get("ai_pre_review", {})
        server = cfg.get("server", {})
        synccaster = cfg.get("synccaster", {})

        return cls(
            database_url=database_url,
            jwt_secret=jwt.get("secret", "change-me"),
            jwt_algorithm=jwt.get("algorithm", "HS256"),
            jwt_expire_minutes=jwt.get("expire_minutes", 10080),
            cors_origins=cfg.get("cors_origins", server.get("cors_origins", "*")),
            synccaster_agent_base=synccaster.get("agent_base", "http://127.0.0.1:39124"),
            ai_pre_review_base_url=ai.get("base_url", "http://10.6.148.84:8001"),
            ai_pre_review_workspace_id=ai.get("workspace_id", 977),
            ai_pre_review_employee_code=ai.get("employee_code", "7579"),
            ai_pre_review_jwt_secret=ai.get("jwt_secret", "change-me-to-random-32-hex"),
            ai_pre_review_user_id=ai.get("user_id", 49412),
            ai_pre_review_org_id=ai.get("org_id", 1),
            ai_pre_review_role=ai.get("role", "admin"),
        )

    @model_validator(mode="after")
    def _ensure_secrets_safe(self) -> "Settings":
        if self.jwt_secret in ("change-me", "dev-change-me-in-production"):
            new_secret = secrets.token_hex(32)
            object.__setattr__(self, "jwt_secret", new_secret)
            env_path = Path(".env")
            env_line = f"JWT_SECRET={new_secret}\n"
            if env_path.exists():
                content = env_path.read_text(encoding="utf-8")
                if "JWT_SECRET" not in content:
                    with env_path.open("a", encoding="utf-8") as f:
                        f.write(env_line)
            else:
                env_path.write_text(env_line, encoding="utf-8")
            logger.warning(
                "JWT_SECRET 使用默认值，已自动生成安全随机密钥并保存到 .env。"
                "所有现有 JWT Token 已失效，用户需要重新登录。"
            )
        # ai_pre_review_jwt_secret 不再自动生成/覆盖。
        # 请直接通过 YAML 配置或环境变量设置。
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings.from_yaml()
