"""Agent SSE 中继：管理扩展端的长连接与 RPC 消息路由。"""
from __future__ import annotations

import asyncio
import logging
from typing import AsyncGenerator

from sse_starlette.sse import ServerSentEvent

logger = logging.getLogger(__name__)


class _AgentSseRelay:
    """单例：每个 user_id 最多维持一条 SSE 连接。

    内存数据结构：
      _queues:  user_id → asyncio.Queue[ServerSentEvent]
      _futures: req_id  → asyncio.Future[dict]
    """

    def __init__(self) -> None:
        self._queues: dict[int, asyncio.Queue] = {}
        self._futures: dict[str, asyncio.Future] = {}

    # ── 连接管理 ──────────────────────────────────────────────

    def connect(self, user_id: int) -> asyncio.Queue:
        """注册一条新 SSE 连接，返回对应的消息队列。"""
        if user_id in self._queues:
            # 已有连接，先清理旧队列（旧连接应已失效）
            logger.warning("relay", "duplicate SSE connection for user %d, replacing", user_id)
            self.disconnect(user_id)

        queue: asyncio.Queue = asyncio.Queue()
        self._queues[user_id] = queue
        logger.info("relay", "SSE connection established for user %d", user_id)
        return queue

    def disconnect(self, user_id: int) -> None:
        """断开某用户的 SSE 连接，清理队列。"""
        self._queues.pop(user_id, None)
        # 将该用户所有挂起的 Future 标记为失败
        # 注意：需要先 copy 列表，避免遍历时修改 dict
        cancelled_req_ids = [rid for rid, fut in list(self._futures.items()) if not fut.done()]
        for rid in cancelled_req_ids:
            fut = self._futures.pop(rid)
            fut.set_exception(
                ConnectionError(f"SSE connection lost (req_id={rid})")
            )
        logger.info("relay", "SSE connection removed for user %d", user_id)

    def is_connected(self, user_id: int) -> bool:
        return user_id in self._queues

    @property
    def connected_users(self) -> list[int]:
        return list(self._queues.keys())

    # ── SSE 订阅流 ────────────────────────────────────────────

    async def subscribe(self, user_id: int) -> AsyncGenerator[ServerSentEvent, None]:
        """SSE 端点的主循环：从队列中取事件推送给客户端。"""
        queue = self.connect(user_id)
        try:
            # 先发送一条心跳确认连接已建立
            yield ServerSentEvent(
                event="connected",
                data='{"user_id":' + str(user_id) + '}',
            )
            while True:
                try:
                    # 30 秒超时，用于检测客户端是否断开。
                    # 超时后不抛出异常断开连接，而是发送 ping 心跳保持连接。
                    event = await asyncio.wait_for(queue.get(), timeout=30)
                    yield event
                except asyncio.TimeoutError:
                    # 空闲时发送心跳，防止 Nginx 或浏览器因超时而断开连接
                    yield ServerSentEvent(event="ping", data="keep-alive")
        except (GeneratorExit, asyncio.CancelledError):
            pass  # 客户端正常断开或服务端取消
        finally:
            self.disconnect(user_id)

    # ── 命令下发（前端 → 扩展） ────────────────────────────────

    async def send_command(
        self,
        user_id: int,
        req_id: str,
        action: str,
        payload: dict | None = None,
        timeout: float = 60.0,
    ) -> dict:
        """向指定用户的扩展端下发 RPC 命令，等待回调结果。"""
        queue = self._queues.get(user_id)
        if queue is None:
            raise ConnectionError(
                f"Agent not connected for user {user_id}. "
                "Please ensure the extension is installed and connected."
            )

        future: asyncio.Future[dict] = asyncio.get_running_loop().create_future()
        self._futures[req_id] = future

        # 通过 SSE 下发命令
        import json
        await queue.put(
            ServerSentEvent(
                event="command",
                data=json.dumps({
                    "reqId": req_id,
                    "action": action,
                    "payload": payload or {},
                }),
            )
        )

        try:
            result = await asyncio.wait_for(future, timeout=timeout)
            return result
        except asyncio.TimeoutError:
            self._futures.pop(req_id, None)
            raise TimeoutError(
                f"Agent RPC timeout after {timeout}s (req_id={req_id})"
            )

    # ── 回调处理（扩展 → 后端） ───────────────────────────────

    def handle_callback(self, req_id: str, result: dict) -> bool:
        """接收扩展端的执行结果，resolve 对应的 Future。"""
        future = self._futures.pop(req_id, None)
        if future is None:
            logger.warning("relay", "callback for unknown req_id: %s", req_id)
            return False
        if not future.done():
            future.set_result(result)
            logger.info("relay", "callback resolved for req_id %s", req_id)
        return True


agent_sse_relay = _AgentSseRelay()
