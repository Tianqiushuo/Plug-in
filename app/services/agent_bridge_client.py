from __future__ import annotations

import json
from typing import Any
from urllib.parse import quote

import httpx

from app.config import get_settings


class AgentBridgeError(Exception):
    def __init__(
        self,
        code: str,
        message: str,
        *,
        post_id: str | None = None,
        job_id: str | None = None,
    ) -> None:
        self.code = code
        self.message = message
        self.post_id = post_id
        self.job_id = job_id
        super().__init__(message)


def _unwrap_envelope(res: httpx.Response) -> Any:
    try:
        body = res.json()
    except json.JSONDecodeError as e:
        raise AgentBridgeError("invalid_json", f"桥接返回非 JSON（HTTP {res.status_code}）") from e
    if not isinstance(body, dict):
        raise AgentBridgeError("invalid_body", "桥接响应格式异常")
    if body.get("ok") is True:
        return body.get("data")
    err = body.get("error") or {}
    code = str(err.get("code") or "agent_error")
    msg = str(err.get("message") or f"桥接错误 HTTP {res.status_code}")
    raise AgentBridgeError(code, msg)


def _request_json(method: str, path: str, *, json_body: dict[str, Any] | None = None) -> Any:
    base = get_settings().synccaster_agent_base.rstrip("/")
    suffix = path if path.startswith("/") else f"/{path}"
    url = f"{base}{suffix}"
    timeout = httpx.Timeout(120.0, connect=8.0)
    try:
        with httpx.Client(timeout=timeout) as client:
            res = client.request(
                method,
                url,
                json=json_body,
                headers={"Accept": "application/json", "Content-Type": "application/json"},
            )
            return _unwrap_envelope(res)
    except httpx.RequestError as e:
        raise AgentBridgeError(
            "bridge_unreachable",
            f"无法连接发布桥接（{base}）：{e}",
        ) from e


def bridge_health() -> dict[str, Any]:
    data = _request_json("GET", "/v1/health")
    return data if isinstance(data, dict) else {}


def bridge_create_post(
    *,
    title: str,
    body_md: str,
    summary: str,
    article_id: int,
    cover_url: str | None = None,
    selection_mode: str = "reviewer_locked",
    approved_platforms: list[str] | None = None,
) -> str:
    data = _request_json(
        "POST",
        "/v1/posts",
        json_body={
            "title": title,
            "body_md": body_md,
            "summary": summary,
            "meta": {
                "articleId": article_id,
                "coverUrl": cover_url,
                "selectionMode": selection_mode,
                "approvedPlatforms": approved_platforms or [],
            },
        },
    )
    if not isinstance(data, dict) or not data.get("postId"):
        raise AgentBridgeError("invalid_response", "创建稿件响应缺少 postId")
    return str(data["postId"])


def bridge_publish_post(post_id: str, platform_codes: list[str]) -> str:
    return bridge_publish_post_with_request(post_id, platform_codes)


def bridge_publish_post_with_request(
    post_id: str, platform_codes: list[str], *, client_request_id: str | None = None
) -> str:
    targets = [{"platform": c} for c in platform_codes]
    enc = quote(post_id, safe="")
    body: dict[str, Any] = {"targets": targets}
    if client_request_id:
        body["clientRequestId"] = client_request_id
    data = _request_json(
        "POST",
        f"/v1/posts/{enc}/publish",
        json_body=body,
    )
    if not isinstance(data, dict) or not data.get("jobId"):
        raise AgentBridgeError("invalid_response", "发布任务响应缺少 jobId")
    return str(data["jobId"])


def bridge_find_job(
    *,
    client_request_id: str | None = None,
    post_id: str | None = None,
    platform_codes: list[str] | None = None,
) -> dict[str, Any]:
    payload: dict[str, Any] = {}
    if client_request_id:
        payload["clientRequestId"] = client_request_id
    if post_id:
        payload["postId"] = post_id
    if platform_codes:
        payload["platforms"] = platform_codes
    data = _request_json("POST", "/v1/jobs/find", json_body=payload)
    return data if isinstance(data, dict) else {}


def bridge_get_job(job_id: str) -> dict[str, Any]:
    enc = quote(job_id, safe="")
    data = _request_json("GET", f"/v1/jobs/{enc}")
    return data if isinstance(data, dict) else {}


def bridge_cancel_job(job_id: str) -> None:
    enc = quote(job_id, safe="")
    _request_json("POST", f"/v1/jobs/{enc}/cancel", json_body={})


def summarize_job(job: dict[str, Any]) -> str:
    results = job.get("results") or []
    if not isinstance(results, list) or not results:
        return "任务已创建，等待桥接返回结果"
    done = sum(1 for r in results if isinstance(r, dict) and r.get("status") == "published")
    pending = sum(
        1 for r in results if isinstance(r, dict) and r.get("status") == "pending_manual_confirm"
    )
    failed = sum(1 for r in results if isinstance(r, dict) and r.get("status") == "failed")
    total = len(results)
    if failed > 0:
        return f"已失败 {failed} 个平台，成功 {done} 个，待人工确认 {pending} 个"
    if pending > 0:
        return f"已填充 {total} 个平台，待人工确认 {pending} 个"
    if done == total:
        return f"已完成 {done} 个平台发布"
    return f"任务进行中：成功 {done}/{total}"


def normalize_result_status(raw: Any) -> str:
    s = str(raw or "").strip().lower()
    if s in {"published", "failed", "pending_manual_confirm"}:
        return s
    if s in {"unconfirmed", "reviewing", "running", "pending"}:
        return "pending_manual_confirm"
    if s in {"done", "success"}:
        return "published"
    return "pending_manual_confirm"


def normalize_job_state(raw_state: Any, results: list[dict[str, Any]]) -> str:
    normalized = [normalize_result_status(r.get("status")) for r in results if isinstance(r, dict)]
    if normalized:
        if all(s == "published" for s in normalized):
            return "published"
        if all(s == "failed" for s in normalized):
            return "failed"
        if any(s == "pending_manual_confirm" for s in normalized):
            return "pending_manual_confirm"
        if any(s == "published" for s in normalized):
            return "pending_manual_confirm"

    state = str(raw_state or "").strip().lower()
    if state in {"published", "success", "done"}:
        return "published"
    if state in {"failed"}:
        return "failed"
    if state in {"dispatching", "pending", "running", "reviewing", "pending_manual_confirm"}:
        return "pending_manual_confirm"
    return "pending_manual_confirm"


def normalize_bridge_job(job: dict[str, Any]) -> dict[str, Any]:
    raw_results = job.get("results")
    results: list[dict[str, Any]] = []
    if isinstance(raw_results, list):
        for item in raw_results:
            if not isinstance(item, dict):
                continue
            copied = dict(item)
            copied["status"] = normalize_result_status(item.get("status"))
            results.append(copied)

    state = normalize_job_state(job.get("state"), results)
    return {
        "state": state,
        "results": results,
        "error": job.get("error"),
        "progress": job.get("progress"),
    }


def dispatch_publish_for_article(
    *,
    title: str,
    body_md: str,
    summary: str,
    article_id: int,
    platform_codes: list[str],
    client_request_id: str | None = None,
    cover_url: str | None = None,
    selection_mode: str = "reviewer_locked",
) -> tuple[str, str, dict[str, Any], dict[str, Any]]:
    """调用桥接创建稿件并下发发布任务；返回 (post_id, job_id, job_status_dict, health_dict)。"""
    health = bridge_health()
    if health.get("connected") is False:
        raise AgentBridgeError("extension_unavailable", "桥接已启动但浏览器扩展未连接")

    post_id = bridge_create_post(
        title=title,
        body_md=body_md,
        summary=summary,
        article_id=article_id,
        cover_url=cover_url,
        selection_mode=selection_mode,
        approved_platforms=platform_codes,
    )
    try:
        job_id = bridge_publish_post_with_request(
            post_id, platform_codes, client_request_id=client_request_id
        )
    except AgentBridgeError as e:
        raise AgentBridgeError(
            e.code,
            e.message,
            post_id=post_id,
        ) from e
    job = bridge_get_job(job_id)
    return post_id, job_id, job, health
