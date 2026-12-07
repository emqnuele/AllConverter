"""Ebooks through Calibre's ebook-convert: EPUB, MOBI, AZW3 and FB2 in both directions, and to and from PDF and Word."""

from __future__ import annotations

import logging
import shutil
import subprocess
import tempfile
import threading
import zipfile
from pathlib import Path
from typing import Any, Mapping

from app.config import settings

from .base import BaseConverter, ConversionError, ProgressFn, _noop

logger = logging.getLogger(__name__)

EBOOK_CONVERT = shutil.which("ebook-convert")

BOOKS = frozenset({"epub", "mobi", "azw3", "azw", "fb2"})
# what calibre writes well; azw (the old kindle format) is read but no longer written
BOOK_OUT = frozenset({"epub", "mobi", "azw3", "fb2"})
# documents that become a book, and what a book becomes besides another book. calibre follows links and linked
# images to any path on the disk in html, markdown, word and odt input, so those stay with pandoc and its sandbox
DOC_IN = frozenset({"pdf"})
# calibre's html output puts the pictures in a folder beside the page, which a single download would lose
DOC_OUT = frozenset({"pdf", "docx", "txt", "rtf"})

# the first bytes each container starts with; calibre sniffs content, so a mislabelled file is refused first
_MAGIC = {
    "epub": (b"PK\x03\x04",),
    "pdf": (b"%PDF",),
    "docx": (b"PK\x03\x04",),
    "odt": (b"PK\x03\x04",),
    "rtf": (b"{\\rtf",),
}

# kindle formats keep "BOOKMOBI" at byte 60 of the palm database header
_PDB_TYPE = slice(60, 68)

# ebook-convert prints its progress as "34% Converting input to HTML..."
_PROGRESS_LINE = "%"


def _sniff(src: Path, ext: str) -> None:
    with src.open("rb") as fh:
        head = fh.read(128)
    if ext in ("mobi", "azw", "azw3"):
        ok = head[_PDB_TYPE] in (b"BOOKMOBI", b"TEXtREAd")
    elif ext == "fb2":
        ok = b"<" in head[:64]
    else:
        ok = any(head.startswith(m) for m in _MAGIC.get(ext, (b"",)))
    if not ok:
        raise ConversionError("The file content does not match its extension.")
    if ext == "epub":
        try:
            with zipfile.ZipFile(src) as zf:
                if "META-INF/container.xml" not in zf.namelist():
                    raise ConversionError("This EPUB has no container file, so it can't be opened.")
        except zipfile.BadZipFile as exc:
            raise ConversionError("This EPUB is damaged.") from exc


def _args(src_ext: str, dst: str, opts: dict[str, Any]) -> list[str]:
    args: list[str] = []
    if dst == "pdf":
        paper = {"a4": "a4", "letter": "letter", "a5": "a5", "a3": "a3", "legal": "legal"}.get(str(opts.get("paper_size", "a4")), "a4")
        margin = str(round(float(opts.get("margin_mm", 15)) * 72 / 25.4))
        args += [
            "--paper-size", paper,
            "--pdf-default-font-size", str(int(opts.get("font_size", 16))),
            "--pdf-page-margin-left", margin, "--pdf-page-margin-right", margin,
            "--pdf-page-margin-top", margin, "--pdf-page-margin-bottom", margin,
            "--pdf-page-numbers",
        ]
    if dst in ("mobi", "azw3"):
        # a kindle reads the table of contents from the book itself
        args += ["--mobi-file-type", "new"] if dst == "mobi" else []
    if src_ext == "pdf":
        # pdf input has no reflowable structure: joining lines that end mid sentence gives readable paragraphs
        args += ["--unwrap-factor", "0.45"]
    return args


class EbookConverter(BaseConverter):
    category = "document"

    def routes(self) -> Mapping[str, frozenset[str]]:
        if EBOOK_CONVERT is None:
            return {}
        out: dict[str, frozenset[str]] = {}
        for src in BOOKS:
            out[src] = (BOOK_OUT | DOC_OUT) - {src}
        for src in DOC_IN:
            out[src] = BOOK_OUT
        return out

    def convert(self, input_path: Path, output_path: Path, options: dict[str, Any], progress: ProgressFn = _noop) -> Path:
        if EBOOK_CONVERT is None:
            raise ConversionError("Ebook conversion is not available on this server.")
        src_ext = self.ext(input_path)
        dst = self.ext(output_path)
        _sniff(input_path, src_ext)
        progress(0.05, "reading the book")
        with tempfile.TemporaryDirectory(prefix="calibre-") as tmp:
            tmp_path = Path(tmp)
            # calibre picks the input plugin from the extension
            src_copy = tmp_path / f"in.{src_ext}"
            shutil.copyfile(input_path, src_copy)
            out = tmp_path / f"out.{dst}"
            env = {
                "PATH": "/usr/bin:/bin:/usr/local/bin",
                "HOME": str(tmp_path),
                # its config, caches and fonts go to the throwaway folder, so concurrent jobs never share state
                "CALIBRE_CONFIG_DIRECTORY": str(tmp_path / "config"),
                "CALIBRE_CACHE_DIRECTORY": str(tmp_path / "cache"),
                "CALIBRE_TEMP_DIR": str(tmp_path),
                "QTWEBENGINE_CHROMIUM_FLAGS": "--disable-gpu --no-sandbox",
                "QT_QPA_PLATFORM": "offscreen",
            }
            cmd = [EBOOK_CONVERT, str(src_copy), str(out), *_args(src_ext, dst, options)]
            try:
                proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env, cwd=tmp)
            except OSError as exc:
                raise ConversionError("Ebook conversion is not available on this server.") from exc
            tail: list[str] = []
            timed_out = threading.Event()

            def stop() -> None:
                from app.jobs.cancel import kill_children

                timed_out.set()
                # calibre renders pdfs in helper processes, which would outlive their parent
                kill_children(proc.pid)
                proc.kill()

            # reading the output blocks for as long as calibre stays silent, so the deadline runs on its own timer
            timer = threading.Timer(settings.OFFICE_TIMEOUT_SECONDS, stop)
            timer.start()
            try:
                assert proc.stdout is not None
                for line in proc.stdout:
                    tail = (tail + [line])[-40:]
                    head = line.strip().split(" ", 1)[0]
                    if head.endswith(_PROGRESS_LINE) and head[:-1].isdigit():
                        progress(0.05 + 0.9 * int(head[:-1]) / 100, "converting the book")
                proc.wait()
            finally:
                timer.cancel()
            if timed_out.is_set():
                raise ConversionError("The ebook converter timed out on this book.")
            if proc.returncode != 0 or not out.exists() or out.stat().st_size == 0:
                logger.error("ebook-convert failed: %s", "".join(tail)[-1500:])
                text = "".join(tail)
                if "DRM" in text:
                    raise ConversionError("This book is protected with DRM, so it can't be converted.")
                raise ConversionError("The ebook converter could not convert this book.")
            shutil.move(str(out), output_path)
        progress(1.0, "done")
        return output_path
