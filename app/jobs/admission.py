"""Decides whether the server takes one more job, so one visitor or a full disk cannot sink it for everyone."""

from __future__ import annotations

import shutil
import threading

from fastapi import HTTPException

from app.config import settings

from . import runner, store

_ACTIVE = ("uploading", "queued", "running")
# held in memory only: visitor addresses never reach the job folders
_by_ip: dict[str, set[str]] = {}
_lock = threading.Lock()


def _still_active(job_id: str) -> bool:
    try:
        return store.read_state(job_id).status in _ACTIVE
    except (KeyError, ValueError, OSError):
        return False


def active(ip: str) -> int:
    with _lock:
        jobs = _by_ip.get(ip, set())
        jobs = {j for j in jobs if _still_active(j)}
        if jobs:
            _by_ip[ip] = jobs
        else:
            _by_ip.pop(ip, None)
        return len(jobs)


def _busy(message: str, retry_after: int) -> HTTPException:
    return HTTPException(503, message, headers={"Retry-After": str(retry_after)})


def admit(ip: str, size: int) -> None:
    """Raises when this job should wait; called before anything is written to disk."""
    if active(ip) >= settings.MAX_ACTIVE_JOBS_PER_IP:
        raise HTTPException(
            429, "Too many files are converting on the server at once. Wait for one to finish.", headers={"Retry-After": "10"},
        )
    if runner.backlog() >= settings.MAX_QUEUED_JOBS + settings.worker_count:
        raise _busy("The server is busy right now. Please try again in a minute.", 30)
    settings.JOBS_DIR.mkdir(parents=True, exist_ok=True)
    if shutil.disk_usage(settings.JOBS_DIR).free - size < settings.MIN_FREE_DISK_BYTES:
        raise _busy("The server is short on space right now. Please try again in a few minutes.", 120)


def track(ip: str, job_id: str) -> None:
    with _lock:
        _by_ip.setdefault(ip, set()).add(job_id)
