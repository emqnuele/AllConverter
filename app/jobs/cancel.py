"""Stops a running conversion once its job is deleted.

The worker process stays alive for the next job; only the engines it started for this one are killed.
"""

from __future__ import annotations

import contextlib
import os
import signal
import subprocess
import threading
from collections.abc import Iterator
from pathlib import Path

from . import store

POLL_SECONDS = 0.5
MARKER = "cancel"


class Cancelled(Exception):
    """The visitor deleted the job while it was running."""


# a pool worker runs one job at a time; each watch gets its own event so a late poll never touches the next job
_current = threading.Event()


def request(job_id: str) -> None:
    """Marks a job as cancelled; the folder is removed right after, the marker covers the gap."""
    with contextlib.suppress(OSError, KeyError):
        (store.job_dir(job_id) / MARKER).touch()


def requested(job_id: str) -> bool:
    try:
        folder = store.job_dir(job_id)
    except KeyError:
        return True
    return not folder.is_dir() or (folder / MARKER).exists()


def check() -> None:
    if _current.is_set():
        raise Cancelled


def _children(pid: int) -> list[int]:
    proc = Path("/proc")
    if proc.is_dir():
        found = []
        for entry in proc.iterdir():
            if not entry.name.isdigit():
                continue
            try:
                stat = (entry / "stat").read_text()
            except OSError:
                continue
            # the command name sits in parentheses and may itself contain spaces
            fields = stat.rpartition(")")[2].split()
            if len(fields) > 1 and fields[1] == str(pid):
                found.append(int(entry.name))
        return found
    try:
        out = subprocess.run(["pgrep", "-P", str(pid)], capture_output=True, text=True, timeout=5).stdout
    except (OSError, subprocess.SubprocessError):
        return []
    return [int(line) for line in out.split() if line.isdigit()]


def kill_children(pid: int | None = None) -> None:
    """Kills every process below this one, deepest first, so libreoffice's own helpers go too."""
    for child in _children(pid or os.getpid()):
        kill_children(child)
        with contextlib.suppress(ProcessLookupError, PermissionError):
            os.kill(child, signal.SIGKILL)


@contextlib.contextmanager
def watch(job_id: str) -> Iterator[None]:
    global _current
    event = _current = threading.Event()
    stop = threading.Event()
    # held while killing, so the job cannot finish and the next one start under a kill in progress
    killing = threading.Lock()

    def poll() -> None:
        while not stop.wait(POLL_SECONDS):
            if requested(job_id):
                with killing:
                    if stop.is_set():
                        return
                    event.set()
                    kill_children()
                return

    thread = threading.Thread(target=poll, name=f"cancel-{job_id[:8]}", daemon=True)
    thread.start()
    try:
        yield
    finally:
        with killing:
            stop.set()
        thread.join()


def cancelled() -> bool:
    return _current.is_set()
