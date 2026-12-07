from __future__ import annotations

import logging
import multiprocessing as mp
import sys
import threading
import time
from concurrent.futures import Future, ProcessPoolExecutor
from concurrent.futures.process import BrokenProcessPool
from pathlib import Path
from typing import Callable

from app.config import settings

from . import cancel, store

logger = logging.getLogger(__name__)

_pool: ProcessPoolExecutor | None = None
_waiting = 0
_waiting_lock = threading.Lock()


def backlog() -> int:
    """Jobs handed to the pool that have not finished yet, running ones included."""
    return _waiting


def _warm() -> int:
    # importing the converters up front moves pillow/pymupdf/ffmpeg setup out of the first request
    from app.converters import capabilities
    from app.converters._ffmpeg import ensure_ffmpeg

    ensure_ffmpeg()
    return len(capabilities()["routes"])


def execute(job_id: str) -> None:
    """Runs inside a worker process; all state goes through the job directory."""
    from app.converters import ConversionError

    if cancel.requested(job_id):
        return
    try:
        state = store.read_state(job_id)
    except KeyError:
        return
    state.status, state.stage, state.progress = "running", "starting", 0.01
    try:
        store.write_state(state)
    except FileNotFoundError:
        return

    last_flush = 0.0

    def progress(pct: float, stage: str) -> None:
        nonlocal last_flush
        cancel.check()
        now = time.monotonic()
        state.progress = max(state.progress, min(0.99, pct))
        state.stage = stage
        # throttled because every flush is a file write the event stream polls
        if now - last_flush > 0.15:
            last_flush = now
            store.write_state(state)

    src = store.input_path(state)
    stem = Path(state.src_name).stem
    # files on disk carry no part of the visitor's file name, so error output and logs never contain it
    out = store.job_dir(job_id) / f"output.{state.target}"
    try:
        with cancel.watch(job_id):
            produced = _run(state, src, out, progress)
        if cancel.cancelled():
            raise cancel.Cancelled
        if not produced.exists() or produced.stat().st_size == 0:
            raise ConversionError("The conversion produced an empty file.")
        state.status, state.stage, state.progress = "done", "done", 1.0
        state.out_file = produced.name
        state.out_name = stem + produced.name.removeprefix("output")
        state.size = produced.stat().st_size
    except Exception as exc:
        if cancel.cancelled() or cancel.requested(job_id):
            # the visitor deleted the job; whatever the killed engine reported is noise
            src.unlink(missing_ok=True)
            return
        if isinstance(exc, ConversionError):
            state.status, state.error = "error", str(exc)
        else:
            logging.getLogger("app.jobs").exception("job %s crashed", job_id)
            state.status, state.error = "error", "Unexpected error while converting this file."
    src.unlink(missing_ok=True)
    try:
        store.write_state(state)
    except FileNotFoundError:
        pass


def _run(state: store.JobState, src: Path, out: Path, progress: Callable[[float, str], None]) -> Path:
    from app.converters import ConversionError, resolve
    from app.converters.document import DocumentConverter
    from app.converters.enhance import MEDIA_OPERATIONS

    if state.operation == "convert":
        converter = resolve(state.src_ext, state.target)
        if converter is None:
            raise ConversionError(f"Converting .{state.src_ext} to .{state.target} is not supported.")
        return converter.convert(src, out, state.options, progress)
    if state.operation in MEDIA_OPERATIONS:
        return MEDIA_OPERATIONS[state.operation](src, out, state.options, progress)
    return DocumentConverter.run_operation(state.operation, src, out, state.options, progress)


def _make_pool() -> ProcessPoolExecutor:
    # spawn avoids inheriting the event loop and threads of the server process
    ctx = mp.get_context("forkserver" if sys.platform.startswith("linux") else "spawn")
    return ProcessPoolExecutor(
        max_workers=settings.worker_count, mp_context=ctx, max_tasks_per_child=200,
    )


def start() -> None:
    global _pool
    _pool = _make_pool()
    for _ in range(settings.worker_count):
        _pool.submit(_warm)


def stop() -> None:
    if _pool is not None:
        _pool.shutdown(wait=False, cancel_futures=True)


def submit(job_id: str) -> None:
    global _pool, _waiting
    if _pool is None:
        start()
    assert _pool is not None
    try:
        fut: Future[None] = _pool.submit(execute, job_id)
    except BrokenProcessPool:
        logger.warning("process pool was broken, recreating")
        _pool = _make_pool()
        fut = _pool.submit(execute, job_id)

    with _waiting_lock:
        _waiting += 1

    def _done(f: Future[None]) -> None:
        global _waiting
        with _waiting_lock:
            _waiting -= 1
        exc = None if f.cancelled() else f.exception()
        if exc is not None:
            # a worker killed by the os (oom) never writes its own failure state
            logger.error("job %s worker died: %r", job_id, exc)
            try:
                state = store.read_state(job_id)
                if state.status not in ("done", "error"):
                    state.status, state.error = "error", "The converter ran out of resources on this file."
                    store.write_state(state)
            except KeyError:
                pass

    fut.add_done_callback(_done)
