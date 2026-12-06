from __future__ import annotations

import shutil
from pathlib import Path

import pymupdf
import pytest

LINE = "Invoice number 4821 for garden supplies delivered in March"


def _mixed(path: Path) -> None:
    """A page of real text, then a picture of it upright and turned a quarter."""
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((72, 100), LINE, fontsize=14)
    picture = page.get_pixmap(dpi=200).tobytes("png")
    for rotation in (0, 90):
        scan = doc.new_page()
        scan.insert_image(scan.rect, stream=picture)
        scan.set_rotation(rotation)
    doc.save(path, deflate=True)


# the app reads its settings on first import, which the client fixture must get to first
def test_only_pictures_of_text_need_ocr(tmp_path: Path):
    from app.converters.document import pdf

    _mixed(tmp_path / "in.pdf")
    with pymupdf.open(tmp_path / "in.pdf") as doc:
        assert [pdf._needs_ocr(p) for p in doc] == [False, True, True]


@pytest.mark.skipif(shutil.which("tesseract") is None, reason="tesseract is not installed")
def test_ocr_adds_text_and_leaves_pages_as_they_were(tmp_path: Path):
    from app.converters.base import ConversionError
    from app.converters.document import pdf

    _mixed(tmp_path / "in.pdf")
    pdf.ocr(tmp_path / "in.pdf", tmp_path / "out.pdf", {"lang": "eng"}, lambda *_: None)
    with pymupdf.open(tmp_path / "in.pdf") as before, pymupdf.open(tmp_path / "out.pdf") as after:
        assert after.page_count == 3
        assert after[0].get_text() == before[0].get_text()
        for i in range(3):
            assert after[i].get_pixmap(dpi=40).samples == before[i].get_pixmap(dpi=40).samples
        for i in (1, 2):
            assert "garden supplies" in " ".join(after[i].get_text().split())
    with pytest.raises(ConversionError, match="already has text"):
        pdf.ocr(tmp_path / "out.pdf", tmp_path / "again.pdf", {"lang": "eng"}, lambda *_: None)
