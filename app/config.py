"""
配置入口（向后兼容）
统一从 YAML 配置加载，保持 get_settings() 接口不变
"""

from app.config_yaml import Settings, get_settings

__all__ = ["Settings", "get_settings"]
