"""Decides whether the server takes one more job, so one visitor or a full disk cannot sink it for everyone."""

from __future__ import annotations

import shutil
import threading
import time

from fastapi import HTTPException

from app.config import settings

from . import runner, store

_ACTIVE = ("uploading", "queued", "running")
# held in memory only: visitor addresses never reach the job folders
_by_ip: dict[str, set[str]] = {}
_lock = threading.Lock()
_SWEEP_EVERY = 200
# an upload that sends nothing for this long stops holding space, so announcing and stalling cannot fill the disk
_STALLED_SECONDS = 300
_tracked = 0


def _still_active(job_id: str) -> bool:
    try:
        return store.read_state(job_id).status in _ACTIVE
    except (KeyError, ValueError, OSError):
        return False


def _prune(ip: str) -> int:
    jobs = {j for j in _by_ip.get(ip, set()) if _still_active(j)}
    if jobs:
        _by_ip[ip] = jobs
    else:
        _by_ip.pop(ip, None)
    return len(jobs)


def active(ip: str) -> int:
    with _lock:
        return _prune(ip)


def stalled(state: store.JobState) -> bool:
    """True when no byte has arrived for a while; the input file grows while a piece streams in."""
    try:
        last = store.input_path(state).stat().st_mtime
    except OSError:
        return True
    return time.time() - max(last, state.updated) > _STALLED_SECONDS


def _promised() -> int:
    """Bytes that announced uploads have yet to send, so many slow uploads cannot overbook the disk together."""
    total = 0
    with _lock:
        jobs = [j for ids in _by_ip.values() for j in ids]
    for job_id in jobs:
        try:
            state = store.read_state(job_id)
            if state.status == "uploading" and state.upload_size and not stalled(state):
                total += max(0, state.upload_size - store.input_path(state).stat().st_size)
        except (KeyError, ValueError, OSError):
            continue
    return total


def room() -> int:
    """Free bytes on the jobs disk beyond the reserve and what is already promised."""
    settings.JOBS_DIR.mkdir(parents=True, exist_ok=True)
    return shutil.disk_usage(settings.JOBS_DIR).free - settings.MIN_FREE_DISK_BYTES - _promised()


def short_on_space() -> HTTPException:
    return _busy("The server is short on space right now. Please try again in a few minutes.", 120)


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
    if room() < size:
        raise short_on_space()


def track(ip: str, job_id: str) -> None:
    global _tracked
    with _lock:
        _by_ip.setdefault(ip, set()).add(job_id)
        _tracked += 1
        # visitors who never come back would otherwise stay in the map for good
        if _tracked % _SWEEP_EVERY == 0:
            for other in list(_by_ip):
                _prune(other)
