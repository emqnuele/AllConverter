from __future__ import annotations

import os
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

_BASE_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    BASE_DIR: Path = _BASE_DIR
    JOBS_DIR: Path = _BASE_DIR / "jobs"
    FRONTEND_DIST: Path = _BASE_DIR / "frontend" / "dist"
    # mirrored language models for the browser translator; safe to delete, they come back on demand
    TRANSLATIONS_DIR: Path = _BASE_DIR / "translations"

    # the address pages are canonical at, the same one the frontend build writes into its links
    PUBLIC_URL: str = "https://allconverter.emqnuele.dev"

    MAX_FILE_SIZE: int = 1024 * 1024 * 1024  # 1 GiB
    # 0 means one worker per cpu core
    MAX_WORKERS: int = 0

    JOB_TTL_HOURS: float = 2.0
    CLEANUP_INTERVAL_SECONDS: float = 600.0

    CORS_ORIGINS: str = ""
    TRUST_PROXY_HEADERS: bool = False
    # reverse proxies in front of the app, e.g. 1 for traefik alone, 2 for cloudflare in front of traefik
    TRUSTED_PROXY_HOPS: int = 1
    REQUIRE_INTERNAL_HEADER: bool = True
    INTERNAL_HEADER_VALUE: str = "AllConverter"

    RATE_LIMIT_JOBS: str = "120/minute"
    RATE_LIMIT_CHUNKS: str = "300/minute"
    # jobs one visitor may have uploading, waiting or running at once
    MAX_ACTIVE_JOBS_PER_IP: int = 10
    # jobs waiting for a worker before new ones are turned away with 503
    MAX_QUEUED_JOBS: int = 64
    # free space kept on the jobs disk beyond the file being accepted
    MIN_FREE_DISK_BYTES: int = 2 * 1024 * 1024 * 1024

    LOG_FORMAT: str = "%(asctime)s | %(levelname)-8s | %(name)s | %(message)s"
    LOG_LEVEL: str = "INFO"

    # downloads an ffmpeg build at first use when none is installed; the docker image ships its own
    USE_STATIC_FFMPEG: bool = True
    FFMPEG_TIMEOUT_SECONDS: int = 3600
    OFFICE_TIMEOUT_SECONDS: int = 240

    # set at image build time so /health can say which version is live
    GIT_COMMIT: str = ""
    BUILD_TIME: str = ""

    @property
    def worker_count(self) -> int:
        return self.MAX_WORKERS if self.MAX_WORKERS > 0 else max(1, os.cpu_count() or 1)


settings = Settings()
