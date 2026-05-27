from __future__ import annotations

import json
import base64
import hashlib
import hmac
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Generator

import httpx

from app.config import get_settings


class AiPreReviewError(Exception):
    def __init__(self, message: str) -> None:
        self.message = message
        super().__init__(message)


@dataclass(frozen=True)
class _AiPreReviewCfg:
    base_url: str
    workspace_id: int
    employee_code: str
    jwt_secret: str
    user_id: int
    org_id: int
    role: str


def _load_cfg() -> _AiPreReviewCfg:
    s = get_settings()
    return _AiPreReviewCfg(
        base_url=s.ai_pre_review_base_url.rstrip("/"),
        workspace_id=s.ai_pre_review_workspace_id,
        employee_code=s.ai_pre_review_employee_code,
        jwt_secret=s.ai_pre_review_jwt_secret,
        user_id=s.ai_pre_review_user_id,
        org_id=s.ai_pre_review_org_id,
        role=s.ai_pre_review_role,
    )


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def _build_access_token(cfg: _AiPreReviewCfg) -> str:
    now = int(datetime.now(timezone.utc).timestamp())
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "user_id": cfg.user_id,
        "org_id": cfg.org_id,
        "role": cfg.role,
        "user_code": cfg.employee_code,
        "exp": now + 6 * 60 * 60,
        "type": "access",
    }
    header_part = _b64url(json.dumps(header, separators=(",", ":"), ensure_ascii=False).encode("utf-8"))
    payload_part = _b64url(
        json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    )
    signing_input = f"{header_part}.{payload_part}".encode("utf-8")
    signature = hmac.new(cfg.jwt_secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{header_part}.{payload_part}.{_b64url(signature)}"


def _headers(cfg: _AiPreReviewCfg) -> dict[str, str]:
    return {
        "Accept": "*/*",
        "Content-Type": "application/json",
        "Authorization": f"Bearer {_build_access_token(cfg)}",
        "Accept-Language": "zh-CN,zh;q=0.9",
    }


def _unwrap_data(payload: Any) -> Any:
    if not isinstance(payload, dict):
        return payload
    if isinstance(payload.get("data"), (dict, list)):
        return payload["data"]
    return payload


def _is_thinking_type(msg_type: str) -> bool:
    t = (msg_type or "").strip().lower()
    return ("think" in t) or ("reason" in t) or ("analysis" in t)


def _extract_texts(node: Any, collector: list[str]) -> None:
    if isinstance(node, dict):
        msg_type = str(node.get("type") or "").lower()
        if _is_thinking_type(msg_type):
            # 忽略模型思考/推理内容，仅保留面向用户的可展示输出。
            for v in node.values():
                _extract_texts(v, collector)
            return
        text = node.get("text")
        if isinstance(text, str) and text.strip() and ("text" in msg_type or msg_type in {"", "output"}):
            collector.append(text)
        delta = node.get("delta")
        if isinstance(delta, str) and delta.strip():
            collector.append(delta)
        for v in node.values():
            _extract_texts(v, collector)
        return
    if isinstance(node, list):
        for item in node:
            _extract_texts(item, collector)


def _extract_ai_text_from_sse(raw: str) -> str:
    deltas: list[str] = []
    snapshots: list[str] = []
    for ln in raw.splitlines():
        line = ln.strip()
        if not line.startswith("data:"):
            continue
        data = line[5:].strip()
        if not data or data == "[DONE]":
            continue
        try:
            event = json.loads(data)
        except json.JSONDecodeError:
            continue

        if isinstance(event, dict):
            evt_type = str(event.get("type") or "").lower()
            if evt_type.endswith(".delta"):
                d = event.get("delta")
                if isinstance(d, str) and d.strip() and (not _is_thinking_type(evt_type)):
                    deltas.append(d)
                    continue

            text_hits: list[str] = []
            _extract_texts(event, text_hits)
            if text_hits:
                snapshots.append("".join(text_hits))

    if deltas:
        merged = "".join(deltas).strip()
        if merged:
            return merged

    if snapshots:
        # 取最后一帧文本，避免多次增量重复
        txt = snapshots[-1].strip()
        if txt:
            return txt
    return ""


def _ensure_text(res: httpx.Response) -> str:
    if not res.text:
        raise AiPreReviewError(f"AI 预审接口返回空响应（HTTP {res.status_code}）")
    ctype = (res.headers.get("content-type") or "").lower()
    body = res.text
    if "text/event-stream" in ctype or "data:" in body:
        sse_text = _extract_ai_text_from_sse(body)
        if sse_text:
            return sse_text
        raise AiPreReviewError("AI 预审流式响应中未解析到文本")

    try:
        payload = _unwrap_data(res.json())
    except json.JSONDecodeError:
        # 非 SSE 且非 JSON，直接兜底返回原文
        plain = body.strip()
        if plain:
            return plain
        raise AiPreReviewError(f"AI 预审响应不可解析（HTTP {res.status_code}）") from None

    hits: list[str] = []
    _extract_texts(payload, hits)
    if hits:
        return "".join(hits).strip()
    raise AiPreReviewError("AI 预审 JSON 响应中未找到可用文本")


def _sanitize_ai_output(raw_text: str) -> str:
    text = (raw_text or "").strip()
    if not text:
        return ""

    # 去除常见 think/reasoning 标签块。
    text = re.sub(r"(?is)<\s*think\s*>.*?<\s*/\s*think\s*>", "", text)
    text = re.sub(r"(?is)<\s*thinking\s*>.*?<\s*/\s*thinking\s*>", "", text)

    cleaned_lines: list[str] = []
    planning_line_re = re.compile(
        r"^\s*(我(?:需要|应该|先|再|会|将|要)|让我|现在让我|首先|接下来|然后|第一步|第二步|第三步)"
    )
    planning_detail_re = re.compile(
        r"(查看|读取|搜索|检索|分析)\s*.*(文件|文档|规则|技能|仓库|代码库)"
    )
    numbered_step_re = re.compile(r"^\s*\d+[\.、]\s*(然后|接下来|先|再|对这篇|进行审核)")
    meta_keywords = (
        "用户要求",
        "系统指令",
        "技能",
        "tweet-md-audit-wiki",
        "不要输出思考过程",
        "禁止出现",
        "直接输出最终可展示内容",
        "这是一个品牌推文审核任务",
        "我应该使用这个技能",
        "读取该技能",
    )
    plan_outline_titles = {"摘要", "合规层", "基础层", "规范层", "待确认项"}
    for line in text.splitlines():
        s = line.strip()
        ls = s.lower()
        if (
            s in {"思考过程", "推理过程", "分析过程"}
            or ls in {"reasoning", "analysis", "thinking"}
            or s.startswith("【思考过程")
            or s.startswith("【推理过程")
        ):
            continue
        # 过滤模型把“内部执行计划/自述推理”写入最终正文的情况。
        if planning_line_re.search(s):
            continue
        if numbered_step_re.search(s):
            continue
        if planning_detail_re.search(s) and ("我" in s or "让我" in s):
            continue
        if s in plan_outline_titles:
            continue
        if any(k in s for k in meta_keywords):
            continue
        cleaned_lines.append(line)
    return "\n".join(cleaned_lines).strip()


def _build_prompt(cfg: _AiPreReviewCfg, title: str, body_md: str) -> str:
    return (
        "你是内容审核助手，请对以下稿件给出 AI 预审意见。\n"
        "请直接输出最终可展示内容，不要输出思考过程、执行步骤、自我对话或计划描述。\n"
        "禁止出现“我需要/我将/让我/首先/接下来”等过程性表达。\n\n"
        f"工号：{cfg.employee_code}\n"
        f"标题：{title}\n"
        "正文：\n"
        f"{body_md}"
    )


def _create_session(client: httpx.Client, cfg: _AiPreReviewCfg) -> int:
    url = f"{cfg.base_url}/api/v1/user/workspaces/{cfg.workspace_id}/sessions"
    res = client.post(url, headers=_headers(cfg), json={})
    if res.status_code >= 400:
        body_text = res.text[:600]
        if res.status_code == 405:
            raise AiPreReviewError(
                "上游 AI 网关返回 HTTP 405（Method Not Allowed）：该地址不接受当前 POST 方法，"
                "请核对 BASE_URL、会话/聊天接口路径及网关文档；响应片段："
                + body_text[:180]
            )
        # CoPaw 侧 agent 丢失时，先触发 warmup 再重试一次创建会话。
        if (res.status_code >= 500) and ("not found" in body_text.lower()):
            warmup_url = f"{cfg.base_url}/api/v1/user/workspaces/{cfg.workspace_id}/warmup"
            client.post(warmup_url, headers=_headers(cfg), json={})
            retry = client.post(url, headers=_headers(cfg), json={})
            if retry.status_code < 400:
                res = retry
            else:
                raise AiPreReviewError(
                    f"创建会话失败（重试后 HTTP {retry.status_code}）：{retry.text[:240]}"
                )
        else:
            raise AiPreReviewError(f"创建会话失败（HTTP {res.status_code}）：{res.text[:240]}")
    try:
        payload = _unwrap_data(res.json())
    except json.JSONDecodeError as e:
        raise AiPreReviewError(f"创建会话响应非 JSON（HTTP {res.status_code}）") from e
    if not isinstance(payload, dict) or not payload.get("id"):
        raise AiPreReviewError("创建会话成功但响应缺少 session id")
    return int(payload["id"])


import logging

logger = logging.getLogger(__name__)


def request_ai_pre_review_stream(*, title: str, body_md: str) -> Generator[str, None, None]:
    """流式请求 AI 预审，使用 httpx.stream + iter_lines 逐行解析 SSE。

    使用 client.stream() 保持连接打开，iter_lines() 按行读取。
    不用 context manager 避免 yield from 时连接提前关闭。
    """
    cfg = _load_cfg()
    prompt = _build_prompt(cfg, title=title, body_md=body_md)
    timeout = httpx.Timeout(120.0, connect=8.0)

    logger.info("[StreamAI] starting session creation, title=%r", title)
    client = httpx.Client(timeout=timeout)
    try:
        session_id = _create_session(client, cfg)
        logger.info("[StreamAI] session created, id=%d, calling cowork-sundray chat", session_id)
        url = f"{cfg.base_url}/api/v1/user/chat"
        req_body = {
            "workspace_id": cfg.workspace_id,
            "session_id": session_id,
            "input": [{
                "role": "user",
                "type": "message",
                "content": [{"type": "text", "text": prompt, "status": "created"}],
            }],
            "stream": True,
        }
        res = client.send(
            client.build_request("POST", url, headers=_headers(cfg), json=req_body),
            stream=True,
        )
        try:
            if res.status_code >= 400:
                error_text = res.read().decode("utf-8", errors="replace")[:300]
                logger.error("[StreamAI] cowork-sundray returned HTTP %d: %s", res.status_code, error_text)
                yield f"data: {json.dumps({'error': f'HTTP {res.status_code}: {error_text}'})}\n\n"
                return

            logger.info("[StreamAI] cowork-sundray responded, status=%d, headers=%r", res.status_code, dict(res.headers))
            for line in res.iter_lines():
                line = line.strip()
                if not line or line.startswith(":"):
                    continue  # 跳过空行和心跳
                if not line.startswith("data:"):
                    continue
                data = line[5:].strip()
                if not data or data == "[DONE]":
                    continue
                try:
                    event = json.loads(data)
                except json.JSONDecodeError:
                    yield f"data: {json.dumps({'delta': data})}\n\n"
                    continue

                evt_type = str(event.get("type") or "").lower()
                delta = _extract_delta(event, evt_type)
                if delta:
                    yield f"data: {json.dumps({'delta': delta})}\n\n"
            logger.info("[StreamAI] stream ended normally")
        finally:
            res.close()
    except Exception as e:
        logger.error("[StreamAI] exception: %s: %s", type(e).__name__, e)
        yield f"data: {json.dumps({'error': f'{type(e).__name__}: {e}'})}\n\n"
        raise
    finally:
        client.close()


def _extract_delta(event: dict, evt_type: str) -> str | None:
    """从 SSE 事件中提取文本 delta。"""
    # 1. delta 字段（OpenAI 兼容格式）
    if "delta" in evt_type or evt_type.endswith(".delta"):
        d = event.get("delta")
        if isinstance(d, str) and d.strip() and (not _is_thinking_type(evt_type)):
            return d
    # 2. text 字段
    text = event.get("text")
    if isinstance(text, str) and text.strip() and (not _is_thinking_type(evt_type)):
        return text
    # 3. content 字段
    content = event.get("content")
    if isinstance(content, str) and content.strip() and (not _is_thinking_type(evt_type)):
        return content
    # 4. output 字段
    output = event.get("output")
    if isinstance(output, str) and output.strip():
        return output
    # 5. 递归提取嵌套对象中的文本
    hits: list[str] = []
    _extract_texts(event, hits)
    if hits:
        return "".join(hits)
    return None


def request_ai_pre_review(*, title: str, body_md: str) -> tuple[str, datetime]:
    cfg = _load_cfg()
    prompt = _build_prompt(cfg, title=title, body_md=body_md)
    timeout = httpx.Timeout(90.0, connect=8.0)
    try:
        with httpx.Client(timeout=timeout) as client:
            session_id = _create_session(client, cfg)
            url = f"{cfg.base_url}/api/v1/user/chat"
            req_body = {
                "workspace_id": cfg.workspace_id,
                "session_id": session_id,
                "input": [{
                    "role": "user",
                    "type": "message",
                    "content": [{"type": "text", "text": prompt, "status": "created"}],
                }],
                "stream": True,
            }
            res = client.post(url, headers=_headers(cfg), json=req_body)
            if res.status_code >= 400:
                snippet = (res.text or "").strip()[:240] or getattr(res, "reason_phrase", "") or f"HTTP {res.status_code}"
                if res.status_code == 405:
                    raise AiPreReviewError(
                        "上游聊天接口返回 HTTP 405（Method Not Allowed）：请确认 "
                        f"{url} 是否支持 POST + JSON（stream）。片段：{snippet}"
                    )
                raise AiPreReviewError(f"AI 预审请求失败（HTTP {res.status_code}）：{snippet}")
            content = _sanitize_ai_output(_ensure_text(res)).strip()
            if not content:
                raise AiPreReviewError("AI 预审结果为空")
            return content, datetime.now(timezone.utc)
    except httpx.RequestError as e:
        raise AiPreReviewError(
            f"无法连接 AI 预审网关 {cfg.base_url}（{type(e).__name__}: {e}）。"
            "请在本机检查：① VPN/内网是否可达该地址；② mod_pl-api/.env 中 AI_PRE_REVIEW_BASE_URL 是否与 CoPaw 环境一致；③ 防火墙是否拦截出站。"
        ) from e
