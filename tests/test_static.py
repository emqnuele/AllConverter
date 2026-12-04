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


def test_api_requires_header(site: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    from app.config import settings

    monkeypatch.setattr(settings, "REQUIRE_INTERNAL_HEADER", True)
    assert site.get("/api/capabilities").status_code == 403
    # a spoofed forwarding header must not unlock the api
    assert site.get("/api/capabilities", headers={"X-Forwarded-For": "127.0.0.1"}).status_code == 403
    ok = site.get("/api/capabilities", headers={"X-Requested-With": settings.INTERNAL_HEADER_VALUE})
    assert ok.status_code == 200
