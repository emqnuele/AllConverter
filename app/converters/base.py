from __future__ import annotations

from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any, Callable, Mapping

ProgressFn = Callable[[float, str], None]


def _noop(_pct: float, _stage: str) -> None:
    return None


class ConversionError(Exception):
    """Raised with a message that is safe to show to the end user."""


class BaseConverter(ABC):
    category: str = ""

    @abstractmethod
    def routes(self) -> Mapping[str, frozenset[str]]:
        """Map of source extension to the set of reachable target extensions."""

    @abstractmethod
    def convert(
        self,
        input_path: Path,
        output_path: Path,
        options: dict[str, Any],
        progress: ProgressFn = _noop,
    ) -> Path:
        """Convert and return the produced file (may differ from output_path, e.g. a zip)."""

    def supports(self, src: str, dst: str) -> bool:
        return dst in self.routes().get(src, frozenset())

    @staticmethod
    def ext(path: Path) -> str:
        return path.suffix.lstrip(".").lower()
