from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import time
import uuid
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Literal

from app.config import settings

Status = Literal["uploading", "queued", "running", "done", "error"]
_ID_RE = re.compile(r"^[a-f0-9]{32}$")
_UNSAFE_NAME = re.compile(r"[^\w.\- ()\[\]]+", re.UNICODE)


@dataclass(slots=True)
class JobState:
    id: str
    token_hash: str
    src_name: str
    src_ext: str
    target: str
    operation: str
    options: dict[str, Any]
    status: Status = "queued"
    progress: float = 0.0
    stage: str = "queued"
    out_file: str | None = None
    out_name: str | None = None
    size: int | None = None
    error: str | None = None
    # announced size of a file that arrives in pieces; none for single request uploads
    upload_size: int | None = None
    created: float = field(default_factory=time.time)
    updated: float = field(default_factory=time.time)

    def public(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "status": self.status,
            "progress": round(self.progress, 4),
            "stage": self.stage,
            "out_name": self.out_name,
            "size": self.size,
            "error": self.error,
        }


def safe_name(name: str) -> str:
    name = Path(name.replace("\\", "/")).name
    stem, dot, ext = name.rpartition(".")
    if not dot:
        stem, ext = name, ""
    stem = _UNSAFE_NAME.sub("_", stem).strip(" .") or "file"
    return f"{stem[:120]}.{ext.lower()}" if ext else stem[:120]


def job_dir(job_id: str) -> Path:
    if not _ID_RE.match(job_id):
        raise KeyError(job_id)
    return settings.JOBS_DIR / job_id


def new_job(src_name: str, target: str, operation: str, options: dict[str, Any]) -> tuple[JobState, str]:
    token = secrets.token_urlsafe(24)
    name = safe_name(src_name)
    state = JobState(
        id=uuid.uuid4().hex,
        token_hash=hashlib.sha256(token.encode()).hexdigest(),
        src_name=name,
        src_ext=Path(name).suffix.lstrip(".").lower(),
        target=target,
        operation=operation,
        options=options,
    )
    job_dir(state.id).mkdir(parents=True)
    return state, token


def input_path(state: JobState) -> Path:
    return job_dir(state.id) / f"input.{state.src_ext or 'bin'}"


def write_state(state: JobState) -> None:
    state.updated = time.time()
    path = job_dir(state.id) / "state.json"
    tmp = path.with_suffix(f".{os.getpid()}.tmp")
    tmp.write_text(json.dumps(asdict(state)), encoding="utf-8")
    # atomic replace so readers in other processes never see a half-written file
    os.replace(tmp, path)


def read_state(job_id: str) -> JobState:
    path = job_dir(job_id) / "state.json"
    try:
        return JobState(**json.loads(path.read_text(encoding="utf-8")))
    except FileNotFoundError as exc:
        raise KeyError(job_id) from exc


def authorize(job_id: str, token: str) -> JobState:
    state = read_state(job_id)
    digest = hashlib.sha256(token.encode()).hexdigest()
    if not hmac.compare_digest(digest, state.token_hash):
        raise PermissionError(job_id)
    return state
