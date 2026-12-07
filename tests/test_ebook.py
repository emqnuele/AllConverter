from __future__ import annotations

import zipfile
from pathlib import Path

import shutil

import pytest

from tests.test_jobs import run_job

# the app reads its settings when first imported, after the client fixture has set them, so converters load inside tests
pytestmark = pytest.mark.skipif(shutil.which("ebook-convert") is None, reason="calibre is not installed")


def make_epub(path: Path) -> Path:
    """The smallest EPUB 3 that readers and calibre accept."""
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr(zipfile.ZipInfo("mimetype"), "application/epub+zip", compress_type=zipfile.ZIP_STORED)
        zf.writestr(
            "META-INF/container.xml",
            '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">'
            '<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
        )
        zf.writestr(
            "OEBPS/content.opf",
            '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">'
            '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:uuid:1</dc:identifier>'
            "<dc:title>Test book</dc:title><dc:language>en</dc:language>"
            '<meta property="dcterms:modified">2026-01-01T00:00:00Z</meta></metadata>'
            '<manifest><item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/>'
            '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/></manifest>'
            '<spine><itemref idref="c1"/></spine></package>',
        )
        zf.writestr(
            "OEBPS/nav.xhtml",
            '<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body>'
            '<nav epub:type="toc"><ol><li><a href="c1.xhtml">Chapter one</a></li></ol></nav></body></html>',
        )
        zf.writestr(
            "OEBPS/c1.xhtml",
            '<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>One</title></head>'
            "<body><h1>Chapter one</h1><p>It was a bright cold day in April.</p></body></html>",
        )
    return path


@pytest.fixture(scope="module")
def epub(tmp_path_factory: pytest.TempPathFactory) -> Path:
    return make_epub(tmp_path_factory.mktemp("books") / "book.epub")


def test_routes_cover_both_directions(client) -> None:
    from app.converters.ebook import EbookConverter

    routes = EbookConverter().routes()
    assert {"pdf", "mobi", "azw3"} <= routes["epub"]
    assert "epub" in routes["mobi"] and "epub" in routes["azw3"] and "epub" in routes["pdf"]


@pytest.mark.parametrize(("target", "magic"), [("mobi", None), ("azw3", None), ("pdf", b"%PDF")])
def test_epub_converts(client, epub: Path, target: str, magic: bytes | None) -> None:
    state, body = run_job(client, epub, target)
    assert state["status"] == "done", state
    assert body
    if magic:
        assert body.startswith(magic)
    else:
        assert body[60:68] == b"BOOKMOBI"


def test_kindle_back_to_epub(client, epub: Path, tmp_path: Path) -> None:
    _, mobi = run_job(client, epub, "azw3")
    src = tmp_path / "book.azw3"
    src.write_bytes(mobi or b"")
    state, body = run_job(client, src, "epub")
    assert state["status"] == "done", state
    assert body and body.startswith(b"PK")
    with zipfile.ZipFile(__import__("io").BytesIO(body)) as zf:
        assert any("bright cold day" in zf.read(n).decode("utf-8", "ignore") for n in zf.namelist() if n.endswith(("html", "htm")))


def test_mislabelled_file_is_refused(client, tmp_path: Path) -> None:
    from app.converters import ConversionError
    from app.converters.ebook import EbookConverter

    fake = tmp_path / "fake.mobi"
    fake.write_bytes(b"<html>not a book</html>" * 10)
    with pytest.raises(ConversionError):
        EbookConverter().convert(fake, tmp_path / "out.epub", {})
