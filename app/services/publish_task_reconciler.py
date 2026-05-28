from __future__ import annotations

import json
import logging
import threading
import time

from sqlalchemy import select

from app.database import SessionLocal
from app.models.publish_task import PublishTask
from app.services.agent_bridge_client import (
    AgentBridgeError,
    bridge_find_job,
    normalize_bridge_job,
    summarize_job,
)

_log = logging.getLogger(__name__)
_STOP_EVENT = threading.Event()
_THREAD: threading.Thread | None = None
_INTERVAL_SECONDS = 30
_BATCH_SIZE = 100


def _parse_codes(raw: str) -> list[str]:
    try:
        data = json.loads(raw)
        if isinstance(data, list):
            return [str(x) for x in data if x]
    except json.JSONDecodeError:
        pass
    return []


def reconcile_publish_tasks_once(limit: int = _BATCH_SIZE) -> int:
    recovered = 0
    db = SessionLocal()
    try:
        # 仅 reconciler 尚未建立 jobId 的任务；跳过扩展已上报或已达终态的任务。
        rows = db.scalars(
            select(PublishTask)
            .where(
                PublishTask.agent_job_id.is_(None),
                PublishTask.agent_post_id.is_not(None),
                PublishTask.trace_source != "extension_report",
                PublishTask.task_state.notin_(["published", "verified", "promoted"]),
            )
            .order_by(PublishTask.updated_at.asc())
            .limit(limit)
        ).all()

        for task in rows:
            post_id = (task.agent_post_id or "").strip()
            if not post_id:
                continue
            if not task.client_request_id:
                task.client_request_id = f"publish-task-{task.id}"
            try:
                payload = bridge_find_job(
                    client_request_id=task.client_request_id,
                    post_id=post_id,
                    platform_codes=_parse_codes(task.platform_codes_json) or None,
                )
            except AgentBridgeError:
                task.trace_source = task.trace_source or "missing"
                continue
            if not payload.get("found"):
                task.trace_source = task.trace_source or "missing"
                continue
            job = payload.get("job")
            if not isinstance(job, dict):
                continue
            job_id = str(job.get("jobId") or "").strip()
            if not job_id:
                continue

            normalized = normalize_bridge_job(job)
            task.agent_job_id = job_id
            task.trace_source = "recovered"
            task.task_state = normalized["state"] or task.task_state
            task.result_summary = summarize_job(normalized)
            task.results_json = json.dumps(normalized["results"] or [], ensure_ascii=False)
            task.error_message = None
            recovered += 1

        if rows:
            db.commit()
    except Exception:
        db.rollback()
        _log.exception("publish task reconcile failed")
    finally:
        db.close()
    return recovered


def _worker() -> None:
    while not _STOP_EVENT.is_set():
        try:
            recovered = reconcile_publish_tasks_once()
            if recovered:
                _log.info("publish task reconcile recovered %s tasks", recovered)
        except Exception:
            _log.exception("publish task reconcile loop failed")
        _STOP_EVENT.wait(_INTERVAL_SECONDS)


def start_publish_task_reconciler() -> None:
    global _THREAD
    if _THREAD and _THREAD.is_alive():
        return
    _STOP_EVENT.clear()
    _THREAD = threading.Thread(target=_worker, name="publish-task-reconciler", daemon=True)
    _THREAD.start()


def stop_publish_task_reconciler() -> None:
    _STOP_EVENT.set()
    if _THREAD and _THREAD.is_alive():
        _THREAD.join(timeout=10)
        if _THREAD.is_alive():
            _log.warning("publish-task-reconciler did not stop within 10 seconds")
