from __future__ import annotations

import logging
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any

from app.config import settings

from ..base import ConversionError

logger = logging.getLogger(__name__)

SOFFICE = shutil.which("soffice") or shutil.which("libreoffice") or (
    "/Applications/LibreOffice.app/Contents/MacOS/soffice"
    if Path("/Applications/LibreOffice.app/Contents/MacOS/soffice").exists() else None
)
PANDOC = shutil.which("pandoc")

_LO_FILTERS = {
    "pdf": "pdf",
    "docx": "docx:MS Word 2007 XML",
    "odt": "odt",
    "rtf": "rtf",
    "doc": "doc:MS Word 97",
    "txt": "txt:Text (encoded):UTF8",
    "xlsx": "xlsx:Calc MS Excel 2007 XML",
    "ods": "ods",
    "csv": "csv:Text - txt - csv (StarCalc):44,34,76",
    "pptx": "pptx:Impress MS PowerPoint 2007 XML",
    "odp": "odp",
    "html": "html",
}


_OLE2 = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
_ZIP = b"PK\x03\x04"


def _sniff_office(src: Path) -> None:
    """Refuse anything that is not really a binary office container.

    libreoffice sniffs content, so an html or xml body renamed to .doc would be
    imported as a web page and could fetch remote resources.
    """
    with src.open("rb") as fh:
        head = fh.read(8)
    ext = src.suffix.lstrip(".").lower()
    ok = {
        "doc": head.startswith(_OLE2), "xls": head.startswith(_OLE2), "ppt": head.startswith(_OLE2),
        "rtf": head.startswith(b"{\\rtf"),
    }.get(ext, head.startswith(_ZIP))
    if not ok:
        raise ConversionError("The file content does not match its extension.")


def libreoffice(src: Path, out: Path) -> None:
    if SOFFICE is None:
        raise ConversionError("Office conversion is not available on this server.")
    _sniff_office(src)
    target = out.suffix.lstrip(".").lower()
    with tempfile.TemporaryDirectory(prefix="lo-") as tmp:
        tmp_path = Path(tmp)
        # every call needs its own profile: concurrent soffice processes sharing one deadlock or exit silently
        profile = (tmp_path / "profile").as_uri()
        cmd = [
            SOFFICE, f"-env:UserInstallation={profile}", "--headless", "--norestore",
            "--nolockcheck", "--nodefault", "--nofirststartwizard",
            "--convert-to", _LO_FILTERS.get(target, target), "--outdir", str(tmp_path / "out"), str(src),
        ]
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=settings.OFFICE_TIMEOUT_SECONDS)
        except subprocess.TimeoutExpired as exc:
            raise ConversionError("The office engine timed out on this document.") from exc
        produced = next((tmp_path / "out").glob(f"*.{target}"), None) if (tmp_path / "out").exists() else None
        if proc.returncode != 0 or produced is None:
            logger.error("libreoffice failed: %s %s", proc.stdout[-500:], proc.stderr[-1500:])
            raise ConversionError("The office engine could not convert this document.")
        shutil.move(str(produced), out)


def pandoc(src: Path, out: Path, opts: dict[str, Any], src_format: str | None = None) -> None:
    if PANDOC is None:
        raise ConversionError("This conversion needs pandoc, which is not installed on this server.")
    cmd = [PANDOC, str(src), "-o", str(out), "--standalone", "--sandbox", "--embed-resources"]
    if src_format:
        cmd += ["-f", src_format]
    if opts.get("toc"):
        cmd.append("--toc")
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=settings.OFFICE_TIMEOUT_SECONDS)
    except subprocess.TimeoutExpired as exc:
        raise ConversionError("pandoc timed out on this document.") from exc
    if proc.returncode != 0 or not out.exists():
        logger.error("pandoc failed: %s", proc.stderr[-1500:])
        raise ConversionError("pandoc could not convert this document.")


def docx_to_html(src: Path) -> str:
    import mammoth

    with src.open("rb") as fh:
        result = mammoth.convert_to_html(fh)
    return result.value


def docx_to_text(src: Path) -> str:
    import mammoth

    with src.open("rb") as fh:
        return mammoth.extract_raw_text(fh).value


def pptx_slides(src: Path) -> list[tuple[str, list[str]]]:
    from pptx import Presentation

    slides: list[tuple[str, list[str]]] = []
    for slide in Presentation(str(src)).slides:
        title = ""
        lines: list[str] = []
        if slide.shapes.title is not None and slide.shapes.title.has_text_frame:
            title = slide.shapes.title.text_frame.text.strip()
        for shape in slide.shapes:
            if shape == slide.shapes.title:
                continue
            if getattr(shape, "has_text_frame", False) and shape.text_frame.text.strip():
                lines.extend(p.text.strip() for p in shape.text_frame.paragraphs if p.text.strip())
            if getattr(shape, "has_table", False):
                for row in shape.table.rows:
                    lines.append(" | ".join(c.text.strip() for c in row.cells))
        notes = slide.notes_slide.notes_text_frame.text.strip() if slide.has_notes_slide and slide.notes_slide.notes_text_frame else ""
        if notes:
            lines.append(f"Notes: {notes}")
        slides.append((title, lines))
    return slides
