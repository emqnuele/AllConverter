from __future__ import annotations

import shutil
import tempfile
from pathlib import Path
from typing import Any, Callable, Mapping

from ..base import BaseConverter, ConversionError, ProgressFn, _noop
from . import markup, office, pdf, sheets
from .html_docx import html_to_docx

Handler = Callable[[Path, Path, dict[str, Any], ProgressFn], Path | None]

WORD = frozenset({"docx", "doc", "odt", "rtf"})
SHEET = frozenset({"xlsx", "xls", "xlsm", "xlsb", "ods"})
SLIDES = frozenset({"pptx", "ppt", "odp"})
MARKUP = frozenset({"md", "markdown", "html", "htm", "txt"})
PANDOC_IN = frozenset({"epub", "tex", "rst", "org", "ipynb", "typ"})

_HAS_LO = office.SOFFICE is not None
_HAS_PANDOC = office.PANDOC is not None


def _html_of(src: Path, ext: str) -> str:
    """Best-effort semantic html for any text-like source."""
    if ext in ("md", "markdown"):
        return markup.markdown_to_html(markup.read_text(src))
    if ext in ("html", "htm"):
        return markup.read_text(src)
    if ext == "txt":
        return markup.text_to_html(markup.read_text(src))
    if ext == "docx":
        return office.docx_to_html(src)
    if ext in SHEET:
        return markup.wrap_html(sheets.tables_to_html(sheets.read_workbook(src)), src.stem)
    if ext in ("csv", "tsv"):
        return markup.wrap_html(sheets.tables_to_html([(src.stem, sheets.read_csv(src))]), src.stem)
    if ext == "json":
        return markup.wrap_html(sheets.tables_to_html([(src.stem, sheets.read_json_records(src))]), src.stem)
    if ext in SLIDES and ext == "pptx":
        body = []
        for i, (title, lines) in enumerate(office.pptx_slides(src), 1):
            body.append(f"<section><h2>{i}. {markup.html_lib.escape(title or 'Slide')}</h2><ul>")
            body.extend(f"<li>{markup.html_lib.escape(line)}</li>" for line in lines)
            body.append("</ul></section>")
        return markup.wrap_html("".join(body), src.stem)
    if _HAS_PANDOC and ext in (PANDOC_IN | {"odt", "rtf"}):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "out.html"
            office.pandoc(src, out, {})
            return out.read_text(encoding="utf-8")
    if _HAS_LO and ext in (WORD | SLIDES):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / f"{src.stem}.html"
            office.libreoffice(src, out)
            return out.read_text(encoding="utf-8", errors="replace")
    raise ConversionError(f"No conversion path from .{ext} on this server.")


def _wrapped(html: str, title: str) -> str:
    return html if "<html" in html[:2000].lower() else markup.wrap_html(html, title)


def _any_to_pdf(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> None:
    ext = BaseConverter.ext(src)
    if _HAS_LO and ext in (WORD | SLIDES | SHEET):
        progress(0.1, "rendering with office engine")
        office.libreoffice(src, out)
        return
    progress(0.15, "reading document")
    html = _wrapped(_html_of(src, ext), src.stem)
    progress(0.5, "laying out pages")
    markup.html_to_pdf(html, out, opts)


def _any_to_html(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> None:
    out.write_text(_wrapped(_html_of(src, BaseConverter.ext(src)), src.stem), encoding="utf-8")


def _any_to_md(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> None:
    ext = BaseConverter.ext(src)
    if ext in SHEET:
        text = sheets.tables_to_markdown(sheets.read_workbook(src))
    elif ext in ("csv", "tsv"):
        text = sheets.tables_to_markdown([(src.stem, sheets.read_csv(src))])
    elif ext == "json":
        text = sheets.tables_to_markdown([(src.stem, sheets.read_json_records(src))])
    elif ext == "txt":
        text = markup.read_text(src)
    else:
        text = markup.html_to_markdown(_html_of(src, ext))
    out.write_text(text, encoding="utf-8")


def _any_to_txt(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> None:
    ext = BaseConverter.ext(src)
    if ext == "docx":
        text = office.docx_to_text(src)
    elif ext in SHEET:
        tsv = []
        for name, table in sheets.read_workbook(src):
            tsv.append(f"# {name}")
            tsv.extend("\t".join(sheets._str(c) for c in row) for row in table)
        text = "\n".join(tsv)
    elif ext in ("csv", "tsv"):
        text = "\n".join("\t".join(r) for r in sheets.read_csv(src))
    elif ext in ("md", "markdown"):
        text = markup.html_to_text(markup.markdown_to_html(markup.read_text(src)))
    else:
        text = markup.html_to_text(_html_of(src, ext))
    out.write_text(text.strip() + "\n", encoding="utf-8")


def _any_to_docx(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> None:
    ext = BaseConverter.ext(src)
    # html never goes through libreoffice: it would follow links and fetch remote content
    if _HAS_LO and ext in WORD - {"docx"}:
        office.libreoffice(src, out)
        return
    if _HAS_PANDOC and ext in (PANDOC_IN | {"md", "markdown", "html", "htm", "odt", "rtf"}):
        office.pandoc(src, out, opts)
        return
    html_to_docx(_html_of(src, ext), out)


def _office_native(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> None:
    if _HAS_LO:
        office.libreoffice(src, out)
    else:
        office.pandoc(src, out, opts)


def _table_of(src: Path) -> list[tuple[str, sheets.Table]]:
    ext = BaseConverter.ext(src)
    if ext in SHEET:
        return sheets.read_workbook(src)
    if ext in ("csv", "tsv"):
        return [(src.stem, sheets.read_csv(src))]
    if ext == "json":
        return [(src.stem, sheets.read_json_records(src))]
    if ext == "xml":
        return [(src.stem, sheets.xml_to_table(src))]
    raise ConversionError(f"No tabular data in .{ext}.")


def _first_sheet(src: Path, opts: dict[str, Any]) -> sheets.Table:
    tables = _table_of(src)
    idx = int(opts.get("sheet") or 0)
    return tables[min(idx, len(tables) - 1)][1] if tables else []


def _to_csv(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> None:
    sheets.write_csv(_first_sheet(src, opts), out, opts.get("delimiter") or ",")


def _to_tsv(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> None:
    sheets.write_csv(_first_sheet(src, opts), out, "\t")


def _to_json(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> None:
    if BaseConverter.ext(src) == "xml":
        sheets.xml_to_json(src, out)
        return
    sheets.write_json(_first_sheet(src, opts), out, typed=BaseConverter.ext(src) in ("csv", "tsv"))


def _to_xml(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> None:
    if BaseConverter.ext(src) == "json":
        sheets.json_to_xml(src, out)
        return
    sheets.write_xml(_first_sheet(src, opts), out)


def _to_xlsx(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> None:
    sheets.write_xlsx(_table_of(src), out)


def _pandoc_to(src: Path, out: Path, opts: dict[str, Any], progress: ProgressFn) -> None:
    office.pandoc(src, out, opts)


def _build_routes() -> dict[str, dict[str, Handler]]:
    r: dict[str, dict[str, Handler]] = {}

    def add(srcs: frozenset[str] | set[str], dsts: dict[str, Handler]) -> None:
        for s in srcs:
            r.setdefault(s, {}).update({d: h for d, h in dsts.items() if d != s})

    add({"pdf"}, {
        "txt": pdf.to_text, "md": pdf.to_markdown, "html": pdf.to_html, "docx": pdf.to_docx,
        "png": pdf.to_images, "jpg": pdf.to_images, "webp": pdf.to_images,
    })
    add({"docx"}, {"pdf": _any_to_pdf, "html": _any_to_html, "md": _any_to_md, "txt": _any_to_txt})
    if _HAS_LO:
        add(WORD, {"pdf": _any_to_pdf, "docx": _any_to_docx, "odt": _office_native, "rtf": _office_native,
                   "html": _any_to_html, "md": _any_to_md, "txt": _any_to_txt})
        add(SLIDES, {"pdf": _any_to_pdf, "pptx": _office_native, "odp": _office_native})
        add(SHEET, {"ods": _office_native})
    if _HAS_PANDOC:
        add({"odt", "rtf"}, {"docx": _any_to_docx, "html": _any_to_html, "md": _any_to_md,
                             "txt": _any_to_txt, "pdf": _any_to_pdf})
        add(PANDOC_IN, {"html": _any_to_html, "md": _any_to_md, "docx": _any_to_docx,
                        "txt": _any_to_txt, "pdf": _any_to_pdf})
        add({"md", "markdown", "html", "htm", "docx"}, {"epub": _pandoc_to, "odt": _pandoc_to,
                                                         "rtf": _pandoc_to, "tex": _pandoc_to})
    add({"pptx"}, {"txt": _any_to_txt, "md": _any_to_md, "html": _any_to_html})
    add(SHEET, {"csv": _to_csv, "tsv": _to_tsv, "json": _to_json, "xml": _to_xml, "xlsx": _to_xlsx,
                "html": _any_to_html, "md": _any_to_md, "txt": _any_to_txt, "pdf": _any_to_pdf})
    add({"csv", "tsv"}, {"csv": _to_csv, "tsv": _to_tsv, "json": _to_json, "xml": _to_xml, "xlsx": _to_xlsx,
                         "html": _any_to_html, "md": _any_to_md, "txt": _any_to_txt, "pdf": _any_to_pdf})
    add({"json"}, {"csv": _to_csv, "tsv": _to_tsv, "xml": _to_xml, "xlsx": _to_xlsx,
                   "html": _any_to_html, "md": _any_to_md})
    add({"xml"}, {"json": _to_json, "csv": _to_csv, "xlsx": _to_xlsx})
    add({"md", "markdown", "html", "htm", "txt"}, {"html": _any_to_html, "md": _any_to_md, "txt": _any_to_txt,
                                                   "pdf": _any_to_pdf, "docx": _any_to_docx})
    return r


_ROUTES = _build_routes()

# operations that keep the pdf format but transform its content
PDF_OPERATIONS: dict[str, Handler] = {
    "compress": pdf.compress,
    "protect": pdf.protect,
    "unlock": pdf.unlock,
    "repair": pdf.repair,
}
if shutil.which("tesseract"):
    PDF_OPERATIONS["ocr"] = pdf.ocr


class DocumentConverter(BaseConverter):
    category = "document"

    def routes(self) -> Mapping[str, frozenset[str]]:
        return {src: frozenset(dsts) for src, dsts in _ROUTES.items()}

    def convert(
        self,
        input_path: Path,
        output_path: Path,
        options: dict[str, Any],
        progress: ProgressFn = _noop,
    ) -> Path:
        src, dst = self.ext(input_path), self.ext(output_path)
        handler = _ROUTES.get(src, {}).get(dst)
        if handler is None:
            raise ConversionError(f"Converting .{src} to .{dst} is not supported.")
        produced = handler(input_path, output_path, options, progress)
        return produced or output_path

    @staticmethod
    def run_operation(name: str, input_path: Path, output_path: Path,
                      options: dict[str, Any], progress: ProgressFn = _noop) -> Path:
        handler = PDF_OPERATIONS.get(name)
        if handler is None:
            raise ConversionError(f"Unknown PDF operation '{name}'.")
        handler(input_path, output_path, options, progress)
        return output_path
