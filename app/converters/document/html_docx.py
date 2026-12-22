"""Semantic html -> docx writer used when pandoc is not installed."""
from __future__ import annotations

import base64
import io
import re
from pathlib import Path

from bs4 import BeautifulSoup, NavigableString, Tag
from docx import Document
from docx.enum.text import WD_COLOR_INDEX
from docx.shared import Inches, Pt, RGBColor
from docx.text.paragraph import Paragraph

_HEADINGS = {f"h{i}": i for i in range(1, 7)}
_BLOCKS = {"p", "div", "section", "article", "header", "footer", "main", "blockquote", "pre",
           "ul", "ol", "table", "hr", "figure", *_HEADINGS}
_DATA_URI = re.compile(r"^data:image/[a-z+]+;base64,(.*)$", re.IGNORECASE | re.DOTALL)


class _Writer:
    def __init__(self) -> None:
        self.doc = Document()
        style = self.doc.styles["Normal"]
        style.font.name = "Calibri"
        style.font.size = Pt(11)

    def run_inline(self, para: Paragraph, node: Tag | NavigableString, fmt: dict[str, bool]) -> None:
        if isinstance(node, NavigableString):
            text = str(node)
            if not text.strip() and not text:
                return
            text = re.sub(r"\s+", " ", text) if not fmt.get("pre") else text
            run = para.add_run(text)
            run.bold = fmt.get("b") or None
            run.italic = fmt.get("i") or None
            run.underline = fmt.get("u") or None
            if fmt.get("strike"):
                run.font.strike = True
            if fmt.get("code"):
                run.font.name = "Consolas"
                run.font.highlight_color = WD_COLOR_INDEX.GRAY_25
            if fmt.get("link"):
                run.font.color.rgb = RGBColor(0x1A, 0x5F, 0xB4)
                run.underline = True
            if fmt.get("sup"):
                run.font.superscript = True
            if fmt.get("sub"):
                run.font.subscript = True
            return
        name = node.name
        if name == "br":
            para.add_run().add_break()
            return
        if name == "img":
            self.image(para, node)
            return
        child_fmt = dict(fmt)
        child_fmt.update({
            "b": fmt.get("b") or name in ("b", "strong", "th"),
            "i": fmt.get("i") or name in ("i", "em", "cite"),
            "u": fmt.get("u") or name == "u",
            "strike": fmt.get("strike") or name in ("s", "del", "strike"),
            "code": fmt.get("code") or name in ("code", "kbd", "samp"),
            "link": fmt.get("link") or name == "a",
            "sup": name == "sup", "sub": name == "sub",
        })
        for child in node.children:
            self.run_inline(para, child, child_fmt)

    def image(self, para: Paragraph, node: Tag) -> None:
        match = _DATA_URI.match(str(node.get("src", "")))
        if not match:
            alt = node.get("alt")
            if alt:
                para.add_run(f"[{alt}]").italic = True
            return
        try:
            data = base64.b64decode(match.group(1))
            para.add_run().add_picture(io.BytesIO(data), width=Inches(5.5))
        except Exception:
            para.add_run("[image]").italic = True

    def block(self, node: Tag | NavigableString, list_level: int = 0) -> None:
        if isinstance(node, NavigableString):
            if node.strip():
                self.run_inline(self.doc.add_paragraph(), node, {})
            return
        name = node.name
        if name in _HEADINGS:
            para = self.doc.add_heading(level=min(_HEADINGS[name], 9))
            self.run_inline(para, node, {})
        elif name in ("ul", "ol"):
            style = "List Number" if name == "ol" else "List Bullet"
            if list_level:
                style += f" {min(list_level + 1, 3)}"
            for li in node.find_all("li", recursive=False):
                para = self.doc.add_paragraph(style=style)
                nested = []
                for child in li.children:
                    if isinstance(child, Tag) and child.name in ("ul", "ol"):
                        nested.append(child)
                    else:
                        self.run_inline(para, child, {})
                for sub in nested:
                    self.block(sub, list_level + 1)
        elif name == "pre":
            para = self.doc.add_paragraph()
            self.run_inline(para, node, {"code": True, "pre": True})
        elif name == "blockquote":
            para = self.doc.add_paragraph(style="Intense Quote")
            self.run_inline(para, node, {})
        elif name == "table":
            self.table(node)
        elif name == "hr":
            self.doc.add_paragraph("_" * 40)
        elif name in ("div", "section", "article", "header", "footer", "main", "body", "figure", "html", "[document]"):
            inline_buffer: list[Tag | NavigableString] = []
            for child in node.children:
                if isinstance(child, Tag) and child.name in _BLOCKS:
                    self._flush(inline_buffer)
                    self.block(child, list_level)
                else:
                    inline_buffer.append(child)
            self._flush(inline_buffer)
        else:
            para = self.doc.add_paragraph()
            self.run_inline(para, node, {})

    def _flush(self, buffer: list[Tag | NavigableString]) -> None:
        if any((isinstance(n, Tag)) or str(n).strip() for n in buffer):
            para = self.doc.add_paragraph()
            for n in buffer:
                self.run_inline(para, n, {})
        buffer.clear()

    def table(self, node: Tag) -> None:
        rows = node.find_all("tr")
        if not rows:
            return
        cols = max(len(r.find_all(["td", "th"], recursive=False)) for r in rows) or 1
        table = self.doc.add_table(rows=len(rows), cols=cols)
        table.style = "Table Grid"
        # table.cell() rebuilds the whole grid on every call, which turns a few hundred rows into minutes
        for row, docx_row in zip(rows, table.rows, strict=True):
            for cell, docx_cell in zip(row.find_all(["td", "th"], recursive=False), docx_row.cells):
                self.run_inline(docx_cell.paragraphs[0], cell, {"b": cell.name == "th"})


def html_to_docx(html: str, out: Path) -> None:
    soup = BeautifulSoup(html, "html.parser")
    for tag in soup(["script", "style", "head", "title"]):
        tag.decompose()
    writer = _Writer()
    writer.block(soup.body or soup)
    writer.doc.save(str(out))
