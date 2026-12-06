from __future__ import annotations

import html as html_lib
import io
import secrets
import zipfile
from pathlib import Path
from typing import Any

import pymupdf

from ..base import ConversionError, ProgressFn


def open_pdf(path: Path, password: str | None = None) -> pymupdf.Document:
    try:
        doc = pymupdf.open(str(path))
    except Exception as exc:
        raise ConversionError("This PDF is damaged or not a PDF.") from exc
    if doc.needs_pass:
        if not password or not doc.authenticate(password):
            doc.close()
            raise ConversionError("This PDF is password protected. Provide the password to open it.")
    return doc


_RENDER_PIXEL_BUDGET = 40_000_000
_MAX_RENDER_PAGES = 2000


def safe_dpi(page: pymupdf.Page, dpi: int) -> int:
    """Lower the dpi so one rendered page stays within a fixed pixel budget."""
    if page.rect.width > 14400 or page.rect.height > 14400:
        raise ConversionError("A page in this PDF is too large to render.")
    area_pt = max(1.0, page.rect.width * page.rect.height)
    max_dpi = int(72 * (_RENDER_PIXEL_BUDGET / area_pt) ** 0.5)
    if max_dpi < 18:
        raise ConversionError("A page in this PDF is too large to render.")
    return min(dpi, max_dpi)


def page_range(doc: pymupdf.Document, spec: str | None) -> list[int]:
    """Parse '1-3,5,8-' into zero-based page indexes."""
    n = doc.page_count
    if not spec:
        return list(range(n))
    pages: list[int] = []
    for part in spec.replace(" ", "").split(","):
        if not part:
            continue
        a, sep, b = part.partition("-")
        start = int(a) if a else 1
        end = (int(b) if b else n) if sep else start
        pages.extend(i - 1 for i in range(max(1, start), min(n, end) + 1))
    if not pages:
        raise ConversionError("The page selection is empty.")
    return list(dict.fromkeys(pages))


def to_text(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> None:
    with open_pdf(src, opts.get("password")) as doc:
        pages = page_range(doc, opts.get("pages"))
        with out.open("w", encoding="utf-8") as fh:
            for i, idx in enumerate(pages):
                # sort=True gives natural reading order for multi-column layouts
                fh.write(doc[idx].get_text("text", sort=True))
                fh.write("\n\f\n" if i < len(pages) - 1 else "\n")
                progress((i + 1) / len(pages), "extracting text")


def to_markdown(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> None:
    import pymupdf4llm

    with open_pdf(src, opts.get("password")) as doc:
        pages = page_range(doc, opts.get("pages"))
        progress(0.1, "analysing layout")
        md = pymupdf4llm.to_markdown(doc, pages=pages, show_progress=False)
    out.write_text(md, encoding="utf-8")


def to_html(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> None:
    with open_pdf(src, opts.get("password")) as doc:
        pages = page_range(doc, opts.get("pages"))
        parts = ["<!doctype html><html><head><meta charset='utf-8'>",
                 f"<title>{html_lib.escape(doc.metadata.get('title') or src.stem)}</title>",
                 "<style>body{max-width:860px;margin:2rem auto;font-family:system-ui,sans-serif;line-height:1.6;padding:0 1rem}"
                 "section{margin-bottom:3rem}img{max-width:100%}</style></head><body>"]
        for i, idx in enumerate(pages):
            parts.append(f"<section id='page-{idx + 1}'>{doc[idx].get_text('xhtml')}</section>")
            progress((i + 1) / len(pages), "extracting pages")
        parts.append("</body></html>")
    out.write_text("".join(parts), encoding="utf-8")


def to_images(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> Path:
    """Render pages; a single page yields the image itself, several yield a zip."""
    fmt = out.suffix.lstrip(".").lower()
    dpi = int(opts.get("dpi") or 150)
    quality = int(opts.get("quality") or 90)
    with open_pdf(src, opts.get("password")) as doc:
        pages = page_range(doc, opts.get("pages"))
        if len(pages) > _MAX_RENDER_PAGES:
            raise ConversionError(f"At most {_MAX_RENDER_PAGES} pages can be rendered at once.")

        def render(idx: int) -> bytes:
            page = doc[idx]
            pix = page.get_pixmap(dpi=safe_dpi(page, dpi), alpha=fmt == "png" and opts.get("transparent", False))
            if fmt == "png":
                return pix.tobytes("png")
            if fmt in ("jpg", "jpeg"):
                return pix.tobytes("jpg", jpg_quality=quality)
            from PIL import Image

            buf = io.BytesIO()
            img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
            img.save(buf, format="WEBP" if fmt == "webp" else fmt.upper(), quality=quality)
            return buf.getvalue()

        if len(pages) == 1:
            out.write_bytes(render(pages[0]))
            return out
        zip_path = out.with_suffix(f".{fmt}.zip")
        width = len(str(doc.page_count))
        # rendered images are already compressed; storing avoids burning cpu on deflate
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_STORED) as zf:
            for i, idx in enumerate(pages):
                zf.writestr(f"{src.stem}-page-{idx + 1:0{width}d}.{fmt}", render(idx))
                progress((i + 1) / len(pages), "rendering pages")
        return zip_path


def to_docx(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> None:
    from pdf2docx import Converter

    with open_pdf(src, opts.get("password")) as doc:
        n = doc.page_count
        pages = page_range(doc, opts.get("pages"))
    progress(0.05, "analysing layout")
    cv = Converter(str(src), password=opts.get("password"))
    try:
        cv.convert(
            str(out),
            pages=pages,
            multi_processing=n >= 40,
            cpu_count=0,
        )
    finally:
        cv.close()


def compress(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> None:
    level = opts.get("level", "balanced")
    target_dpi, quality = {"light": (220, 85), "balanced": (150, 75), "strong": (100, 55)}[level]
    with open_pdf(src, opts.get("password")) as doc:
        progress(0.1, "recompressing images")
        doc.rewrite_images(
            dpi_threshold=target_dpi + 20, dpi_target=target_dpi, quality=quality,
            lossy=True, lossless=True, bitonal=True, color=True, gray=True,
        )
        progress(0.6, "subsetting fonts")
        try:
            doc.subset_fonts()
        except Exception:
            pass
        progress(0.8, "rewriting structure")
        doc.scrub(metadata=False, xml_metadata=True, thumbnails=True, reset_fields=False,
                  reset_responses=False, javascript=True, embedded_files=False, attached_files=False,
                  clean_pages=True, hidden_text=False, redactions=False, redact_images=0, remove_links=False)
        doc.save(str(out), garbage=4, deflate=True, deflate_images=True, deflate_fonts=True,
                 use_objstms=True, compression_effort=50)
    if out.stat().st_size >= src.stat().st_size:
        # never hand back a "compressed" file that grew
        out.write_bytes(src.read_bytes())


def protect(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> None:
    pw = opts.get("new_password")
    if not pw:
        raise ConversionError("A password is required to protect the PDF.")
    perms = pymupdf.PDF_PERM_ACCESSIBILITY
    if opts.get("allow_print", True):
        perms |= pymupdf.PDF_PERM_PRINT | pymupdf.PDF_PERM_PRINT_HQ
    if opts.get("allow_copy", True):
        perms |= pymupdf.PDF_PERM_COPY
    if opts.get("allow_modify", True):
        perms |= pymupdf.PDF_PERM_MODIFY | pymupdf.PDF_PERM_ANNOTATE | pymupdf.PDF_PERM_FORM | pymupdf.PDF_PERM_ASSEMBLE
    restricted = not (opts.get("allow_print", True) and opts.get("allow_copy", True) and opts.get("allow_modify", True))
    # opening with the owner password lifts every restriction, so it must differ from the one people are given
    owner = secrets.token_urlsafe(24) if restricted else pw
    with open_pdf(src, opts.get("password")) as doc:
        doc.save(str(out), encryption=pymupdf.PDF_ENCRYPT_AES_256, owner_pw=owner, user_pw=pw,
                 permissions=perms, garbage=3, deflate=True)
    progress(1, "encrypted")


def unlock(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> None:
    with open_pdf(src, opts.get("password")) as doc:
        doc.save(str(out), encryption=pymupdf.PDF_ENCRYPT_NONE, garbage=3, deflate=True)
    progress(1, "decrypted")


def repair(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> None:
    """Mupdf rebuilds a broken cross-reference table on open; saving with garbage collection writes a clean file."""
    with open_pdf(src, opts.get("password")) as doc:
        if doc.page_count == 0:
            raise ConversionError("No pages could be recovered from this PDF.")
        progress(0.5, "rebuilding")
        doc.save(str(out), garbage=4, deflate=True, clean=True, use_objstms=True)
    progress(1, "rebuilt")


# fewer characters than this and the page is treated as a picture of text; a stamp or a page number alone doesn't count
_OCR_MIN_CHARS = 32


def _needs_ocr(page: pymupdf.Page) -> bool:
    return len("".join(page.get_text().split())) < _OCR_MIN_CHARS


def _text_layer(page: pymupdf.Page, lang: str) -> pymupdf.Document:
    """A one page pdf holding only the recognised words, invisible and placed where they are on the page."""
    # rendered without the page's rotation, so the layer lines up with the unrotated content it is stamped on
    rotation = page.rotation
    page.set_rotation(0)
    try:
        pix = page.get_pixmap(dpi=safe_dpi(page, 300))
    finally:
        page.set_rotation(rotation)
    layer = pymupdf.open("pdf", pix.pdfocr_tobytes(language=lang))
    for img in layer[0].get_images(full=True):
        layer[0].delete_image(img[0])
    return layer


def ocr(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> None:
    """Add an invisible text layer to the pages that are pictures, leaving every page itself untouched."""
    import shutil

    if shutil.which("tesseract") is None:
        raise ConversionError("OCR is not available on this server.")
    lang = opts.get("lang") or "eng"
    with open_pdf(src, opts.get("password")) as doc:
        if doc.page_count > 500:
            raise ConversionError("OCR is limited to 500 pages per document.")
        todo = [page.number for page in doc if _needs_ocr(page)]
        if not todo:
            raise ConversionError("Every page already has text you can select and copy, so there is nothing to recognise.")
        for i, number in enumerate(todo):
            page = doc[number]
            with _text_layer(page, lang) as layer:
                # stamped on the unrotated page, so it turns with the page as the reader shows it
                page.show_pdf_page(page.cropbox, layer, 0, overlay=True)
            progress((i + 1) / len(todo), f"recognising text, page {i + 1} of {len(todo)}")
        doc.save(str(out), garbage=4, deflate=True)
