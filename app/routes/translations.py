"""Firefox's translation models, mirrored for the browser translator.

Mozilla's attachment cdn turns away chrome, and the page may only fetch from this site, so the files come
through here: each is downloaded once, checked against the hash mozilla publishes, and kept on disk.
Only model files; documents never come near this.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import re
import time
from pathlib import Path

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse, Response

from app.config import settings
from app.ratelimit import limiter

logger = logging.getLogger("allconverter.translations")

router = APIRouter()

RECORDS_URL = "https://firefox.settings.services.mozilla.com/v1/buckets/main/collections/translations-models-v2/records"
CDN = "https://firefox-settings-attachments.cdn.mozilla.net/"
# new models are published every few weeks; a few hours late is fine
RECORDS_TTL = 6 * 3600
LOCATION = re.compile(r"^main-workspace/translations-models-v2/[0-9a-f-]{36}\.zst$")
# the same choice the browser makes (translate.worker.ts), so only files someone can use are ever mirrored
MODEL_MAJOR = 3
FILE_TYPES = {"model", "lex", "vocab", "srcvocab", "trgvocab"}
RELEASE = re.compile(r"^\d+(\.\d+)*$")

_records: tuple[float, bytes, dict[str, dict]] | None = None
_records_lock = asyncio.Lock()
_file_locks: dict[str, asyncio.Lock] = {}


def _dir() -> Path:
    d = settings.TRANSLATIONS_DIR
    d.mkdir(parents=True, exist_ok=True)
    return d


def _version(v: str) -> tuple[int, ...]:
    return tuple(int(x) for x in v.split("."))


def _current(records: list[dict]) -> dict[str, dict]:
    """The attachments of the newest released file of each pair and kind, by location."""
    best: dict[tuple[str, str, str], dict] = {}
    for r in records:
        version = str(r.get("version", ""))
        if not RELEASE.match(version) or _version(version)[0] != MODEL_MAJOR or r.get("fileType") not in FILE_TYPES:
            continue
        slot = (r.get("sourceLanguage", ""), r.get("targetLanguage", ""), r["fileType"])
        if slot not in best or _version(version) > _version(best[slot]["version"]):
            best[slot] = r
    return {r["attachment"]["location"]: r["attachment"] for r in best.values()}


def _evict(keep: set[str]) -> None:
    # files mozilla has replaced are never asked for again
    for f in _dir().iterdir():
        if f.name != "records.json" and f.stem not in keep and f.name not in keep:
            f.unlink(missing_ok=True)


async def _catalogue() -> tuple[bytes, dict[str, dict]]:
    """The record list as mozilla sent it, and its attachments by location."""
    global _records
    async with _records_lock:
        if _records and time.monotonic() - _records[0] < RECORDS_TTL:
            return _records[1], _records[2]
        saved = _dir() / "records.json"
        try:
            async with httpx.AsyncClient(timeout=20) as client:
                res = await client.get(RECORDS_URL)
                res.raise_for_status()
            body = res.content
            files = _current(json.loads(body)["data"])
            saved.write_bytes(body)
        except (httpx.HTTPError, ValueError, KeyError) as e:
            # mozilla being unreachable must not take down languages already on disk
            if not saved.is_file():
                logger.warning("translation records unavailable: %s", e)
                raise HTTPException(status_code=502, detail="The list of translation languages is unavailable.") from e
            body = saved.read_bytes()
            files = _current(json.loads(body)["data"])
        _records = (time.monotonic(), body, files)
        _evict({a["hash"] for a in files.values()})
        return body, files


@router.get("/translations/records", include_in_schema=False)
async def records() -> Response:
    body, _ = await _catalogue()
    return Response(body, media_type="application/json", headers={"Cache-Control": "public, max-age=3600"})


@router.get("/translations/files/{location:path}", include_in_schema=False)
@limiter.limit("60/minute")
async def model_file(request: Request, location: str) -> FileResponse:
    if not LOCATION.match(location):
        raise HTTPException(status_code=404)
    _, files = await _catalogue()
    meta = files.get(location)
    if not meta:
        raise HTTPException(status_code=404)
    path = _dir() / meta["hash"]
    lock = _file_locks.setdefault(meta["hash"], asyncio.Lock())
    async with lock:
        if not path.is_file():
            await _download(CDN + location, path, meta["hash"], int(meta["size"]))
    # the name is the content's hash, so a url never changes meaning
    return FileResponse(path, media_type="application/zstd", headers={"Cache-Control": "public, max-age=31536000, immutable"})


async def _download(url: str, path: Path, sha256: str, size: int) -> None:
    part = path.with_suffix(".part")
    digest = hashlib.sha256()
    got = 0
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(30, read=120)) as client, client.stream("GET", url) as res:
            res.raise_for_status()
            with part.open("wb") as out:
                async for chunk in res.aiter_bytes(1 << 20):
                    got += len(chunk)
                    if got > size:
                        raise ValueError("larger than published")
                    digest.update(chunk)
                    out.write(chunk)
        if got != size or digest.hexdigest() != sha256:
            raise ValueError("hash mismatch")
        part.replace(path)
    except (httpx.HTTPError, ValueError, OSError) as e:
        part.unlink(missing_ok=True)
        logger.warning("translation model %s failed: %s", url, e)
        raise HTTPException(status_code=502, detail="A translation model couldn't be fetched.") from e
