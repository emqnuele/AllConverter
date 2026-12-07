from __future__ import annotations

import gzip
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def site(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    from app.config import settings
    from main import create_app

    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "pdf").mkdir()
    (dist / "index.html").write_text("<!doctype html><title>home</title>")
    (dist / "pdf" / "index.html").write_text("<!doctype html><title>pdf</title>")
    (dist / "404.html").write_text("<!doctype html><title>missing</title>")
    (dist / "index.md").write_text("# Convert anything\n")
    (dist / "pdf.md").write_text("# PDF tools\n")
    js = b"console.log('hello');" * 200
    (dist / "assets" / "app-1234.js").write_bytes(js)
    (dist / "assets" / "app-1234.js.gz").write_bytes(gzip.compress(js))
    (dist / "assets" / "codec.wasm").write_bytes(b"\0asm" + bytes(64))
    monkeypatch.setattr(settings, "FRONTEND_DIST", dist)
    monkeypatch.setattr(settings, "JOBS_DIR", tmp_path / "jobs")
    return TestClient(create_app())


def test_serves_precompressed_sibling(site: TestClient) -> None:
    resp = site.get("/assets/app-1234.js", headers={"Accept-Encoding": "gzip"})
    assert resp.status_code == 200
    assert resp.headers["content-encoding"] == "gzip"
    assert resp.headers["content-type"].startswith("text/javascript")
    assert "Accept-Encoding" in resp.headers["vary"]
    assert "immutable" in resp.headers["cache-control"]
    assert resp.content.startswith(b"console.log")


def test_falls_back_to_identity(site: TestClient) -> None:
    resp = site.get("/assets/app-1234.js", headers={"Accept-Encoding": "identity"})
    assert "content-encoding" not in resp.headers
    assert "Accept-Encoding" in resp.headers["vary"]


def test_wasm_type(site: TestClient) -> None:
    assert site.get("/assets/codec.wasm").headers["content-type"] == "application/wasm"


def test_pages_and_redirects(site: TestClient) -> None:
    assert "pdf" in site.get("/pdf").text
    redirect = site.get("/pdf/", follow_redirects=False)
    assert redirect.status_code == 301 and redirect.headers["location"] == "/pdf"
    missing = site.get("/nope")
    assert missing.status_code == 404 and "missing" in missing.text
    assert site.get("/../main.py").status_code == 404


def test_pages_forbid_proxy_transforms(site: TestClient) -> None:
    for path in ("/", "/pdf", "/nope"):
        assert "no-transform" in site.get(path).headers["cache-control"]
    assert "no-transform" not in site.get("/assets/app-1234.js").headers["cache-control"]


def test_api_requires_header(site: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    from app.config import settings

    monkeypatch.setattr(settings, "REQUIRE_INTERNAL_HEADER", True)
    assert site.get("/api/capabilities").status_code == 403
    # a spoofed forwarding header must not unlock the api
    assert site.get("/api/capabilities", headers={"X-Forwarded-For": "127.0.0.1"}).status_code == 403
    ok = site.get("/api/capabilities", headers={"X-Requested-With": settings.INTERNAL_HEADER_VALUE})
    assert ok.status_code == 200


def test_api_refuses_other_sites_even_with_the_header(site: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    from app.config import settings

    monkeypatch.setattr(settings, "REQUIRE_INTERNAL_HEADER", True)
    header = {"X-Requested-With": settings.INTERNAL_HEADER_VALUE}
    assert site.get("/api/capabilities", headers=header | {"Sec-Fetch-Site": "same-origin"}).status_code == 200
    cross = header | {"Sec-Fetch-Site": "cross-site", "Origin": "https://evil.example"}
    assert site.get("/api/capabilities", headers=cross).status_code == 403
    assert site.get("/api/capabilities", headers=header | {"Origin": "https://evil.example"}).status_code == 403
    assert site.get("/api/capabilities", headers=header | {"Origin": settings.PUBLIC_URL}).status_code == 200
    monkeypatch.setattr(settings, "CORS_ORIGINS", "https://friend.example")
    friend = header | {"Sec-Fetch-Site": "cross-site", "Origin": "https://friend.example"}
    assert site.get("/api/capabilities", headers=friend).status_code == 200


def test_markdown_copy_by_address(site: TestClient) -> None:
    resp = site.get("/pdf.md")
    assert resp.status_code == 200
    assert resp.headers["content-type"] == "text/markdown; charset=utf-8"
    assert resp.headers["x-robots-tag"] == "noindex"
    assert resp.headers["link"] == '<https://allconverter.emqnuele.dev/pdf>; rel="canonical"'
    assert resp.text.startswith("# PDF tools")
    assert "allconverter.emqnuele.dev/>" in site.get("/index.md").headers["link"]


@pytest.mark.parametrize(
    ("accept", "markdown"),
    [
        ("text/markdown", True),
        ("text/markdown, text/html;q=0.9", True),
        ("text/html, text/markdown", False),
        ("text/html;q=0.5, text/markdown;q=0.8", True),
        ("text/markdown;q=0", False),
        ("text/html,application/xhtml+xml,*/*;q=0.8", False),
        ("", False),
    ],
)
def test_markdown_by_negotiation(site: TestClient, accept: str, markdown: bool) -> None:
    resp = site.get("/pdf", headers={"Accept": accept})
    assert resp.status_code == 200
    assert "Accept" in resp.headers["vary"]
    if markdown:
        assert resp.headers["content-type"].startswith("text/markdown")
        assert resp.text.startswith("# PDF tools")
    else:
        assert resp.headers["content-type"].startswith("text/html")
        assert resp.headers["link"] == '</pdf.md>; rel="alternate"; type="text/markdown"'


def test_home_negotiates_too(site: TestClient) -> None:
    assert site.get("/", headers={"Accept": "text/markdown"}).text.startswith("# Convert anything")


def test_camera_and_microphone_allowed_on_own_origin(site: TestClient) -> None:
    policy = site.get("/").headers["permissions-policy"]
    assert "camera=(self)" in policy and "microphone=(self)" in policy


def test_health_names_engines_and_build(site: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    from app.config import settings

    monkeypatch.setattr(settings, "GIT_COMMIT", "abc123")
    monkeypatch.setattr(settings, "BUILD_TIME", "2026-12-07T10:00:00Z")
    body = site.get("/health").json()
    assert body["commit"] == "abc123" and body["built"] == "2026-12-07T10:00:00Z"
    assert set(body["engines"]) == {"ffmpeg", "libreoffice", "pandoc", "tesseract"}
    assert body["status"] in ("ok", "degraded")
