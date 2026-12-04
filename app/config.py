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

    MAX_FILE_SIZE: int = 1024 * 1024 * 1024  # 1 GiB
    # 0 means one worker per cpu core
    MAX_WORKERS: int = 0

    JOB_TTL_HOURS: float = 2.0
    CLEANUP_INTERVAL_SECONDS: float = 600.0

    CORS_ORIGINS: str = ""
    TRUST_PROXY_HEADERS: bool = False
    REQUIRE_INTERNAL_HEADER: bool = True
    INTERNAL_HEADER_VALUE: str = "AllConverter"

    RATE_LIMIT_JOBS: str = "120/minute"

    LOG_FORMAT: str = "%(asctime)s | %(levelname)-8s | %(name)s | %(message)s"
    LOG_LEVEL: str = "INFO"

    USE_STATIC_FFMPEG: bool = True
    FFMPEG_TIMEOUT_SECONDS: int = 3600
    OFFICE_TIMEOUT_SECONDS: int = 240

    @property
    def worker_count(self) -> int:
        return self.MAX_WORKERS if self.MAX_WORKERS > 0 else max(1, os.cpu_count() or 1)


settings = Settings()
