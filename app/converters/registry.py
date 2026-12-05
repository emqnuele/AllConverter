from __future__ import annotations

from functools import cache
from typing import Any

from .audio import AudioConverter
from .base import BaseConverter
from .document import PDF_OPERATIONS, DocumentConverter
from .enhance import DENOISE_IN, MEDIA_OPERATIONS
from .image import ImageConverter
from .video import VideoConverter

# order matters: an extension owned by several converters (e.g. webm audio) resolves to the first
_CONVERTERS: tuple[BaseConverter, ...] = (
    ImageConverter(), VideoConverter(), AudioConverter(), DocumentConverter(),
)


def resolve(src: str, dst: str) -> BaseConverter | None:
    return next((c for c in _CONVERTERS if c.supports(src, dst)), None)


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
    }
