from __future__ import annotations

import asyncio
import fcntl
import json
import os
import re
import shutil
import time
from typing import AsyncIterator
from urllib.parse import quote, unquote

import aiofiles
from aiofiles.threadpool.binary import AsyncBufferedIOBase, AsyncFileIO
from fastapi import APIRouter, Header, HTTPException, Query, Request
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import ValidationError

from app.config import settings
from app.converters import capabilities, resolve
from app.converters.document import PDF_OPERATIONS
from app.converters.enhance import MEDIA_OPERATIONS, denoise_target
from app.jobs import admission, cancel, runner, store
from app.jobs.options import JobOptions
from app.ratelimit import client_ip, limiter

router = APIRouter()
_EXT_RE = re.compile(r"^[a-z0-9]{1,8}$")


@router.get("/capabilities")
async def get_capabilities() -> dict:
    return {**capabilities(), "max_file_size": settings.MAX_FILE_SIZE}


def _load(job_id: str, token: str) -> store.JobState:
    try:
        return store.authorize(job_id, token)
    except KeyError:
        raise HTTPException(404, "Job not found or expired") from None
    except PermissionError:
        raise HTTPException(403, "Invalid job token") from None


def _too_large() -> HTTPException:
    return HTTPException(413, f"Files are limited to {settings.MAX_FILE_SIZE // 1024 ** 2} MB.")


def _parse_job(x_file_name: str, x_target: str, x_operation: str, x_job_options: str) -> tuple[str, str, str, dict]:
    name = store.safe_name(unquote(x_file_name))
    src_ext = name.rpartition(".")[2].lower() if "." in name else ""
    operation = x_operation.strip().lower()
    target = x_target.strip().lower().lstrip(".")

    if operation == "convert":
        if not _EXT_RE.match(target) or resolve(src_ext, target) is None:
            raise HTTPException(422, f"Converting .{src_ext or '?'} to .{target or '?'} is not supported.")
    elif operation in PDF_OPERATIONS:
        if src_ext != "pdf":
            raise HTTPException(422, "PDF operations need a PDF file.")
        target = "pdf"
    elif operation in MEDIA_OPERATIONS:
        expected = denoise_target(src_ext)
        if expected is None:
            raise HTTPException(422, f"Noise removal does not take .{src_ext or '?'} files.")
        target = expected
    else:
        raise HTTPException(422, f"Unknown operation '{operation}'.")

    try:
        options = JobOptions.model_validate(json.loads(unquote(x_job_options) or "{}"))
    except (json.JSONDecodeError, ValidationError) as exc:
        raise HTTPException(422, f"Invalid options: {exc}") from None
    return name, target, operation, options.for_converter()


async def _write_body(request: Request, fh: AsyncBufferedIOBase | AsyncFileIO, room: int, too_large: HTTPException) -> int:
    received = 0
    async for chunk in request.stream():
        received += len(chunk)
        if received > room:
            raise too_large
        view = memoryview(chunk)
        while view:
            # unbuffered files may accept only part of a write
            view = view[await fh.write(view):]
    return received


@router.post("/jobs", status_code=202)
@limiter.limit(settings.RATE_LIMIT_JOBS)
async def create_job(
    request: Request,
    x_file_name: str = Header(..., max_length=1024),
    x_target: str = Header(default="", max_length=16),
    x_operation: str = Header(default="convert", max_length=16),
    x_job_options: str = Header(default="{}", max_length=8192),
    content_length: int | None = Header(default=None),
) -> dict:
    """Accepts the raw file as the request body, streaming it straight to disk."""
    name, target, operation, options = _parse_job(x_file_name, x_target, x_operation, x_job_options)
    if content_length is not None and content_length > settings.MAX_FILE_SIZE:
        raise _too_large()
    ip = client_ip(request)
    admission.admit(ip, content_length or 0)

    state, token = store.new_job(name, target, operation, options)
    admission.track(ip, state.id)
    try:
        async with aiofiles.open(store.input_path(state), "wb") as fh:
            received = await _write_body(request, fh, settings.MAX_FILE_SIZE, _too_large())
        if received == 0:
            raise HTTPException(400, "The uploaded file is empty.")
    except BaseException:
        shutil.rmtree(store.job_dir(state.id), ignore_errors=True)
        raise

    store.write_state(state)
    runner.submit(state.id)
    return {"id": state.id, "token": token}


@router.post("/jobs/chunked", status_code=201)
@limiter.limit(settings.RATE_LIMIT_JOBS)
async def create_chunked_job(
    request: Request,
    x_upload_length: int = Header(..., ge=0),
    x_file_name: str = Header(..., max_length=1024),
    x_target: str = Header(default="", max_length=16),
    x_operation: str = Header(default="convert", max_length=16),
    x_job_options: str = Header(default="{}", max_length=8192),
) -> dict:
    """Starts a job whose file arrives in pieces through PATCH /jobs/{id}/content.

    Proxies such as Cloudflare cap the size of one request body, so large files cannot go up in one piece.
    """
    name, target, operation, options = _parse_job(x_file_name, x_target, x_operation, x_job_options)
    if x_upload_length == 0:
        raise HTTPException(400, "The uploaded file is empty.")
    if x_upload_length > settings.MAX_FILE_SIZE:
        raise _too_large()
    ip = client_ip(request)
    admission.admit(ip, x_upload_length)

    state, token = store.new_job(name, target, operation, options)
    admission.track(ip, state.id)
    state.status, state.stage, state.upload_size = "uploading", "uploading", x_upload_length
    store.input_path(state).touch()
    store.write_state(state)
    return {"id": state.id, "token": token}


@router.patch("/jobs/{job_id}/content")
@limiter.limit(settings.RATE_LIMIT_CHUNKS)
async def upload_chunk(
    request: Request,
    job_id: str,
    token: str = Query(...),
    x_upload_offset: int = Header(..., ge=0),
    content_length: int | None = Header(default=None),
) -> dict:
    """Appends one piece of the file; the job starts once every announced byte has arrived."""
    not_waiting = HTTPException(409, "This job is not waiting for a file.")
    try:
        fh = await aiofiles.open(store.input_path(_load(job_id, token)), "r+b", buffering=0)
    except FileNotFoundError:
        # the worker removes the input once a conversion has run
        raise not_waiting from None

    try:
        try:
            # a lock on the file itself also holds across uvicorn worker processes
            fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise HTTPException(409, "Another piece of this file is still uploading.") from None
        # read again under the lock, an earlier request may have just completed the upload
        state = _load(job_id, token)
        if state.status != "uploading" or state.upload_size is None:
            raise not_waiting
        # every piece refreshes the folder's mtime, so without a fixed deadline a trickle would keep it forever
        if time.time() - state.created > settings.JOB_TTL_HOURS * 3600:
            shutil.rmtree(store.job_dir(job_id), ignore_errors=True)
            raise HTTPException(410, "The upload took too long, please try again.")

        offset = os.fstat(fh.fileno()).st_size
        if x_upload_offset != offset:
            raise HTTPException(409, "The upload offset does not match.", headers={"X-Upload-Offset": str(offset)})
        room = state.upload_size - offset
        too_large = HTTPException(413, "The file is larger than announced.")
        if content_length is not None and content_length > room:
            raise too_large
        if admission.stalled(state):
            # a stalled upload gave its reservation back, so resuming must win the space again
            if admission.room() < room:
                raise admission.short_on_space()
        elif shutil.disk_usage(settings.JOBS_DIR).free - (content_length or room) < settings.MIN_FREE_DISK_BYTES // 2:
            # space was promised at the start; this only catches a disk filled by something else since
            raise admission.short_on_space()

        await fh.seek(offset)
        try:
            received = await _write_body(request, fh, room, too_large)
        except BaseException:
            # a piece is kept whole or not at all, so a retry can resend it from the same offset
            os.ftruncate(fh.fileno(), offset)
            raise

        offset += received
        if offset == state.upload_size:
            state.status, state.stage = "queued", "queued"
        try:
            # also refreshes the folder's mtime, so cleanup never removes a slow upload in progress
            store.write_state(state)
        except FileNotFoundError:
            raise HTTPException(404, "Job not found or expired") from None
    finally:
        # closing also releases the lock
        await fh.close()

    if state.status == "queued":
        runner.submit(job_id)
    return {"received": offset}


@router.get("/jobs/{job_id}")
async def job_status(job_id: str, token: str = Query(...)) -> dict:
    return _load(job_id, token).public()


@router.get("/jobs/{job_id}/events")
async def job_events(request: Request, job_id: str, token: str = Query(...)) -> StreamingResponse:
    _load(job_id, token)

    async def stream() -> AsyncIterator[str]:
        last: dict | None = None
        idle = 0.0
        while True:
            if await request.is_disconnected():
                return
            try:
                state = store.read_state(job_id)
            except KeyError:
                yield "event: error\ndata: {\"error\": \"expired\"}\n\n"
                return
            except (json.JSONDecodeError, OSError):
                await asyncio.sleep(0.05)
                continue
            payload = state.public()
            if payload != last:
                last = payload
                idle = 0.0
                yield f"data: {json.dumps(payload)}\n\n"
                if state.status in ("done", "error"):
                    return
            else:
                idle += 0.2
                if idle >= 15:
                    idle = 0.0
                    yield ": keep-alive\n\n"
            await asyncio.sleep(0.2)

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
    )


@router.get("/jobs/{job_id}/result")
async def job_result(job_id: str, token: str = Query(...)) -> FileResponse:
    state = _load(job_id, token)
    if state.status != "done" or not state.out_file:
        raise HTTPException(409, "The job has not finished yet.")
    path = store.job_dir(job_id) / state.out_file
    if not path.is_file():
        raise HTTPException(410, "The result has expired.")
    return FileResponse(
        path,
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(state.out_name or path.name)}",
            # the result passes through the cdn and must never be kept there
            "Cache-Control": "no-store, private",
        },
    )


@router.delete("/jobs/{job_id}", status_code=204)
async def delete_job(job_id: str, token: str = Query(...)) -> None:
    _load(job_id, token)
    # the worker watches for this and kills the engine it is running for the job
    cancel.request(job_id)
    await asyncio.to_thread(shutil.rmtree, store.job_dir(job_id), True)
