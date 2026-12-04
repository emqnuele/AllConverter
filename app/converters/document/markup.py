from __future__ import annotations

import contextlib
import html as html_lib
import io
import logging
from pathlib import Path
from typing import Any

import html2text
import markdown as md_lib
from bs4 import BeautifulSoup

from ..base import ConversionError

logger = logging.getLogger(__name__)

try:
    # weasyprint prints a long banner when its native libs are missing
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
        from weasyprint import HTML as WeasyHTML

    _WEASYPRINT = True
except Exception:  # weasyprint raises OSError when pango is missing
    _WEASYPRINT = False

import pymupdf

_PAPER = {"a4": (595, 842), "a3": (842, 1191), "a5": (420, 595), "letter": (612, 792), "legal": (612, 1008)}

BASE_CSS = """
body { font-family: Helvetica, Arial, sans-serif; font-size: 11pt; line-height: 1.55; color: #1a1a1a; }
h1 { font-size: 22pt; margin: 0 0 12pt; } h2 { font-size: 17pt; margin: 18pt 0 8pt; }
h3 { font-size: 13.5pt; margin: 14pt 0 6pt; } p { margin: 0 0 8pt; }
code, pre { font-family: Courier, monospace; font-size: 9.5pt; background: #f4f4f5; }
pre { padding: 8pt; white-space: pre-wrap; }
blockquote { margin: 0 0 8pt; padding-left: 10pt; border-left: 3pt solid #ddd; color: #555; }
table { border-collapse: collapse; width: 100%; margin: 0 0 10pt; }
th, td { border: 0.6pt solid #ccc; padding: 4pt 6pt; text-align: left; vertical-align: top; }
th { background: #f4f4f5; font-weight: bold; }
img { max-width: 100%; }
"""

_MD_EXTENSIONS = ["tables", "fenced_code", "sane_lists", "toc", "attr_list", "footnotes", "nl2br"]


def read_text(path: Path) -> str:
    raw = path.read_bytes()
    for enc in ("utf-8-sig", "utf-16"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("latin-1")


def wrap_html(body: str, title: str = "Document") -> str:
    return (
        "<!doctype html><html><head><meta charset='utf-8'>"
        f"<title>{html_lib.escape(title)}</title><style>{BASE_CSS}</style></head>"
        f"<body>{body}</body></html>"
    )


def markdown_to_html(text: str) -> str:
    return md_lib.markdown(text, extensions=_MD_EXTENSIONS, output_format="html")


def text_to_html(text: str) -> str:
    paragraphs = [p for p in text.replace("\r\n", "\n").split("\n\n")]
    return "".join(
        "<p>" + html_lib.escape(p).replace("\n", "<br>") + "</p>" for p in paragraphs if p.strip()
    )


def html_to_markdown(html: str) -> str:
    conv = html2text.HTML2Text()
    conv.body_width = 0
    conv.ignore_images = False
    conv.images_to_alt = False
    conv.protect_links = True
    conv.unicode_snob = True
    conv.pad_tables = True
    return conv.handle(html).strip() + "\n"


def html_to_text(html: str) -> str:
    soup = BeautifulSoup(html, "html.parser")
    for tag in soup(["script", "style", "head"]):
        tag.decompose()
    for br in soup.find_all("br"):
        br.replace_with("\n")
    blocks = []
    for el in soup.find_all(["p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "pre", "tr", "blockquote"]):
        if el.find_parent(["p", "li", "pre", "tr", "blockquote"]) is not None:
            continue
        text = el.get_text(" " if el.name == "tr" else "", strip=False).strip()
        if text:
            blocks.append(("- " if el.name == "li" else "") + text)
    return "\n\n".join(blocks) if blocks else soup.get_text("\n").strip()


def sanitize_html(html: str) -> str:
    soup = BeautifulSoup(html, "html.parser")
    for tag in soup(["script", "iframe", "object", "embed", "link", "meta"]):
        tag.decompose()
    for el in soup.find_all(True):
        for attr in list(el.attrs):
            value = str(el.attrs[attr]).strip().lower()
            if attr.lower().startswith("on") or value.startswith("javascript:"):
                del el.attrs[attr]
            elif attr.lower() in ("src", "href", "srcset", "data", "poster") and not value.startswith(("data:", "#", "http:", "https:", "mailto:")):
                del el.attrs[attr]
    return str(soup)


def _page_css(opts: dict[str, Any]) -> str:
    paper = opts.get("paper_size", "a4")
    margin = int(opts.get("margin_mm", 18))
    landscape = " landscape" if opts.get("landscape") else ""
    font = f"body {{ font-size: {int(opts['font_size'])}pt; }}" if opts.get("font_size") else ""
    return f"@page {{ size: {paper}{landscape}; margin: {margin}mm; }} {font}"


def html_to_pdf(html: str, out: Path, opts: dict[str, Any]) -> None:
    html = sanitize_html(html)
    if _WEASYPRINT:
        def fetcher(url: str, **kw: Any) -> Any:
            from weasyprint import default_url_fetcher

            # file: would let a crafted document embed arbitrary server files into the pdf
            if not url.startswith("data:"):
                raise ValueError("external resources are disabled")
            return default_url_fetcher(url, **kw)

        from weasyprint import CSS

        WeasyHTML(string=html, base_url=None, url_fetcher=fetcher).write_pdf(
            out, stylesheets=[CSS(string=_page_css(opts))], presentational_hints=True,
        )
        return
    _story_pdf(html, out, opts)


def _story_pdf(html: str, out: Path, opts: dict[str, Any]) -> None:
    """Dependency-free html->pdf using the pymupdf story layout engine."""
    w, h = _PAPER.get(opts.get("paper_size", "a4"), _PAPER["a4"])
    if opts.get("landscape"):
        w, h = h, w
    margin = int(opts.get("margin_mm", 18)) * 72 / 25.4
    body = BeautifulSoup(html, "html.parser")
    content = str(body.body or body)
    css = BASE_CSS + (f"body {{ font-size: {int(opts['font_size'])}pt; }}" if opts.get("font_size") else "")
    story = pymupdf.Story(html=content, user_css=css)
    writer = pymupdf.DocumentWriter(str(out))
    mediabox = pymupdf.Rect(0, 0, w, h)
    where = mediabox + (margin, margin, -margin, -margin)
    more = True
    pages = 0
    while more:
        device = writer.begin_page(mediabox)
        more, _ = story.place(where)
        story.draw(device)
        writer.end_page()
        pages += 1
        if pages > 5000:
            raise ConversionError("The document is too long to lay out.")
    writer.close()
