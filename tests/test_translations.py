from __future__ import annotations

import hashlib
import json
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

GOOD = b"zstd model bytes" * 100
LOCATION = "main-workspace/translations-models-v2/3869680e-cedc-4af2-9167-bee368caa4be.zst"
OTHER = "main-workspace/translations-models-v2/00000000-0000-0000-0000-000000000000.zst"


def _records(body: bytes) -> bytes:
    attachment = {"hash": hashlib.sha256(body).hexdigest(), "size": len(body), "location": LOCATION}
    record = {"name": "model.enit.intgemm.alphas.bin", "version": "3.0", "fileType": "model", "sourceLanguage": "en", "targetLanguage": "it"}
    old = {**record, "version": "2.0", "attachment": {**attachment, "location": OTHER, "hash": "0" * 64}}
    return json.dumps({"data": [{**record, "attachment": attachment}, old]}).encode()


@pytest.fixture()
def mirror(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    from app.config import settings
    from app.routes import translations
    from main import create_app

    calls: list[str] = []
    served = {"file": GOOD}

    def handler(req: httpx.Request) -> httpx.Response:
        calls.append(req.url.path)
        if req.url.path.endswith("/records"):
            return httpx.Response(200, content=_records(GOOD))
        return httpx.Response(200, content=served["file"])

    real = httpx.AsyncClient
    monkeypatch.setattr(translations.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler), **kw))
    monkeypatch.setattr(translations, "_records", None)
    monkeypatch.setattr(settings, "TRANSLATIONS_DIR", tmp_path / "translations")
    monkeypatch.setattr(settings, "REQUIRE_INTERNAL_HEADER", False)
    monkeypatch.setattr(settings, "JOBS_DIR", tmp_path / "jobs")
    return TestClient(create_app()), calls, served


def test_mirrors_a_listed_model_once(mirror) -> None:
    client, calls, _ = mirror
    for _ in range(2):
        res = client.get(f"/api/translations/files/{LOCATION}")
        assert res.status_code == 200
        assert res.content == GOOD
        assert "immutable" in res.headers["cache-control"]
    assert sum(1 for c in calls if c.endswith(".zst")) == 1


def test_refuses_files_nobody_uses(mirror) -> None:
    client, calls, _ = mirror
    assert client.get(f"/api/translations/files/{OTHER}").status_code == 404
    assert client.get("/api/translations/files/../../etc/passwd").status_code == 404
    assert not any(c.endswith(".zst") for c in calls)


def test_damaged_download_is_not_kept(mirror) -> None:
    client, _, served = mirror
    served["file"] = b"x" * len(GOOD)
    assert client.get(f"/api/translations/files/{LOCATION}").status_code == 502
    served["file"] = GOOD
    assert client.get(f"/api/translations/files/{LOCATION}").content == GOOD


def test_records_pass_through(mirror) -> None:
    client, _, _ = mirror
    res = client.get("/api/translations/records")
    assert res.status_code == 200
    assert res.json()["data"][0]["attachment"]["location"] == LOCATION
