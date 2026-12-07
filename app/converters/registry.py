from __future__ import annotations

import shutil
import subprocess
from functools import cache
from typing import Any

from .audio import AudioConverter
from .base import BaseConverter
from .document import PDF_OPERATIONS, DocumentConverter
from .ebook import EbookConverter
from .enhance import DENOISE_IN, MEDIA_OPERATIONS
from .image import ImageConverter
from .video import VideoConverter

# order matters: an extension owned by several converters (e.g. webm audio) resolves to the first;
# calibre comes before the document converter, since it lays out a book better than pandoc does
_CONVERTERS: tuple[BaseConverter, ...] = (
    ImageConverter(), VideoConverter(), AudioConverter(), EbookConverter(), DocumentConverter(),
)


def resolve(src: str, dst: str) -> BaseConverter | None:
    return next((c for c in _CONVERTERS if c.supports(src, dst)), None)


def ocr_languages() -> list[str]:
    """Tesseract languages installed on this server, without the script and orientation helpers."""
    exe = shutil.which("tesseract")
    if exe is None:
        return []
    try:
        out = subprocess.run([exe, "--list-langs"], capture_output=True, text=True, timeout=10).stdout
    except (OSError, subprocess.SubprocessError):
        return []
    # the first line is a header; osd and equ are not languages people pick
    return sorted(line.strip() for line in out.splitlines()[1:] if line.strip() and line.strip() not in ("osd", "equ"))


@cache
def capabilities() -> dict[str, Any]:
    routes: dict[str, set[str]] = {}
    categories: dict[str, str] = {}
    for conv in _CONVERTERS:
        for src, dsts in conv.routes().items():
            routes.setdefault(src, set()).update(dsts)
            categories.setdefault(src, conv.category)
    return {
        "routes": {src: sorted(dsts) for src, dsts in sorted(routes.items())},
        "categories": categories,
        "operations": {"pdf": sorted(PDF_OPERATIONS), "media": sorted(MEDIA_OPERATIONS)},
        "denoise_inputs": sorted(DENOISE_IN),
        "ocr_languages": ocr_languages(),
    }
