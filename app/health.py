"""What /health reports: the build that is running and which server engines it found."""

from __future__ import annotations

import os
import shutil
from functools import cache
from typing import Any

from app.config import settings


@cache
def engines() -> dict[str, bool]:
    from app.converters._ffmpeg import ensure_ffmpeg
    from app.converters.document import office

    ensure_ffmpeg()
    return {
        "ffmpeg": shutil.which("ffmpeg") is not None,
        "libreoffice": office.SOFFICE is not None,
        "pandoc": office.PANDOC is not None,
        "tesseract": shutil.which("tesseract") is not None,
    }


def _commit() -> str:
    # dokploy and most platforms name the commit in one of these
    return settings.GIT_COMMIT or os.environ.get("SOURCE_COMMIT", "") or os.environ.get("COMMIT_SHA", "")


def report() -> dict[str, Any]:
    found = engines()
    return {
        "status": "ok" if all(found.values()) else "degraded",
        "commit": _commit() or None,
        "built": settings.BUILD_TIME or None,
        "engines": found,
    }
