from __future__ import annotations

import asyncio
import json
import re
import shutil
from typing import AsyncIterator
from urllib.parse import quote, unquote

import aiofiles
from fastapi import APIRouter, Header, HTTPException, Query, Request
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import ValidationError

from app.config import settings
from app.converters import capabilities, resolve
from app.converters.document import PDF_OPERATIONS
from app.jobs import runner, store
from app.jobs.options import JobOptions
from app.ratelimit import limiter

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
    else:
        raise HTTPException(422, f"Unknown operation '{operation}'.")

    if content_length is not None and content_length > settings.MAX_FILE_SIZE:
        raise HTTPException(413, f"Files are limited to {settings.MAX_FILE_SIZE // 1024 ** 2} MB.")

    try:
        options = JobOptions.model_validate(json.loads(unquote(x_job_options) or "{}"))
    except (json.JSONDecodeError, ValidationError) as exc:
        raise HTTPException(422, f"Invalid options: {exc}") from None

    state, token = store.new_job(name, target, operation, options.for_converter())
    dest = store.input_path(state)
    received = 0
    try:
        async with aiofiles.open(dest, "wb") as fh:
            async for chunk in request.stream():
                received += len(chunk)
                if received > settings.MAX_FILE_SIZE:
                    raise HTTPException(413, f"Files are limited to {settings.MAX_FILE_SIZE // 1024 ** 2} MB.")
                await fh.write(chunk)
        if received == 0:
            raise HTTPException(400, "The uploaded file is empty.")
    except BaseException:
        shutil.rmtree(store.job_dir(state.id), ignore_errors=True)
        raise

    store.write_state(state)
    runner.submit(state.id)
    return {"id": state.id, "token": token}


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
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(state.out_name or path.name)}"},
    )


@router.delete("/jobs/{job_id}", status_code=204)
async def delete_job(job_id: str, token: str = Query(...)) -> None:
    _load(job_id, token)
    await asyncio.to_thread(shutil.rmtree, store.job_dir(job_id), True)
