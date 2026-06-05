"""Agent 远程 RPC 路由：SSE 长连接、命令下发、回调接收。"""
from __future__ import annotations

import logging
import uuid

from fastapi import APIRouter, Depends
from typing import Any
from pydantic import BaseModel, Field
from sse_starlette.sse import EventSourceResponse

from app.api.deps import get_current_user
from app.models.user import User
from app.services.agent_sse_relay import agent_sse_relay

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/agent", tags=["agent-rpc"])


class AgentRpcRequestBody(BaseModel):
    action: str = Field(..., min_length=1)
    payload: dict | None = None
    userId: int | None = None
    timeout: int | None = Field(60000, ge=1000, le=300000)


class AgentCallbackBody(BaseModel):
    reqId: str = Field(..., min_length=1)
    ok: bool = True
    data: Any | None = None
    error: dict | None = None


# ── SSE 端点（扩展端连接） ─────────────────────────────────────

@router.get("/sse")
async def sse_endpoint(current: User = Depends(get_current_user)) -> EventSourceResponse:
    """扩展端 SSE 连接入口。使用 JWT 认证，自动关联 user_id。"""
    user_id = current.id

    async def event_generator():
        async for event in agent_sse_relay.subscribe(user_id):
            yield event

    return EventSourceResponse(event_generator())


# ── RPC 命令下发（前端调用） ──────────────────────────────────────

@router.post("/rpc")
async def agent_rpc(
    body: AgentRpcRequestBody,
    current: User = Depends(get_current_user),
):
    """前端通过后端向扩展端下发 RPC 命令。

    请求体:
    {
        "userId": int,          # 目标用户 ID（通常与当前登录用户一致）
        "action": str,          # RPC 动作，如 "list_accounts"
        "payload": dict | None, # 动作参数
        "timeout": int | None   # 超时毫秒数，默认 60000
    }
    """
    action = body.action
    payload = body.payload or {}
    target_user_id = body.userId if body.userId is not None else current.id
    timeout_ms = body.timeout if body.timeout is not None else 60000

    # 权限检查：只能调用自己的扩展
    if target_user_id != current.id:
        return {
            "ok": False,
            "error": {
                "code": "permission_denied",
                "message": "只能操作自己的扩展",
            },
        }

    if not action:
        # Pydantic already validates min_length=1, this is unreachable
        return {"ok": False, "error": {"code": "validation_error", "message": "action is required"}}

    req_id = str(uuid.uuid4())
    timeout_sec = timeout_ms / 1000.0

    try:
        result = await agent_sse_relay.send_command(
            user_id=target_user_id,
            req_id=req_id,
            action=action,
            payload=payload or {},
            timeout=timeout_sec,
        )
        return {"ok": True, "data": result}
    except ConnectionError as e:
        return {"ok": False, "error": {"code": "agent_offline", "message": str(e)}}
    except TimeoutError as e:
        return {"ok": False, "error": {"code": "timeout", "message": str(e)}}
    except Exception as e:
        logger.error("rpc", "Agent RPC failed", extra={"error": str(e)})
        return {"ok": False, "error": {"code": "internal_error", "message": str(e)}}


# ── 回调端点（扩展端调用） ──────────────────────────────────────

@router.post("/callback")
async def agent_callback(body: AgentCallbackBody):
    req_id = body.reqId
    success = agent_sse_relay.handle_callback(req_id, body.model_dump())
    return {"ok": success}


# ── 连接状态查询（管理用） ──────────────────────────────────────

@router.get("/connections")
async def list_connections(current: User = Depends(get_current_user)):
    """查看当前在线的扩展连接。"""
    users = agent_sse_relay.connected_users
    return {
        "connected_users": users,
        "count": len(users),
    }
