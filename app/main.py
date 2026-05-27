import logging
import os
from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)-8s %(name)s: %(message)s",
)

from app.api.routes import (
    activities,
    agent_rpc,
    articles,
    auth,
    dashboard,
    notifications,
    platform_accounts,
    publish_bundles,
    publish_tasks,
)
from app.config import get_settings
from app.services.publish_task_reconciler import (
    start_publish_task_reconciler,
    stop_publish_task_reconciler,
)
import os

STATIC_DIR = os.path.join(os.path.dirname(__file__), "static")

app = FastAPI(
    title="mod_pl-api",
    description="文稿审核与多平台发布配套 API",
    version="0.1.0",
)

# 挂载静态文件服务（账号管理页面、平台图标等）
if os.path.isdir(STATIC_DIR):
    app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

settings = get_settings()
if settings.cors_origins.strip() == "*":
    # 通配符模式：允许所有来源，但不携带凭证，防止 CSRF 攻击
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )
else:
    origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

def register_api_routers(target: FastAPI | APIRouter) -> None:
    """业务路由（无前缀）。同时挂一份到 /api/*，便于直连后端时使用 /api/...（与部分网关配置一致）。"""
    target.include_router(auth.router)
    target.include_router(dashboard.router)
    target.include_router(activities.router)
    target.include_router(articles.router)
    target.include_router(notifications.router)
    target.include_router(platform_accounts.router)
    target.include_router(publish_tasks.router)
    target.include_router(publish_bundles.router)
    target.include_router(agent_rpc.router)


register_api_routers(app)

api_prefixed = APIRouter(prefix="/api")
register_api_routers(api_prefixed)
app.include_router(api_prefixed)


@app.on_event("startup")
def _on_startup() -> None:
    start_publish_task_reconciler()


@app.on_event("shutdown")
def _on_shutdown() -> None:
    stop_publish_task_reconciler()


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/")
def root() -> dict[str, str]:
    return {"service": "mod_pl-api", "docs": "/docs"}


@app.get("/accounts")
def accounts_page():
    """账号管理页面 — 与扩展端布局、样式、平台数量一致。"""
    return FileResponse(os.path.join(STATIC_DIR, "accounts.html"))
