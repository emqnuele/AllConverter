from __future__ import annotations

import json
import time
from pathlib import Path
from urllib.parse import quote

import pytest


def run_job(client, path: Path, target: str = "", operation: str = "convert", options: dict | None = None) -> tuple[dict, bytes | None]:
    resp = client.post(
        "/api/jobs",
        content=path.read_bytes(),
        headers={
            "X-File-Name": quote(path.name),
            "X-Target": target,
            "X-Operation": operation,
            "X-Job-Options": quote(json.dumps(options or {})),
        },
    )
    assert resp.status_code == 202, resp.text
    job = resp.json()
    deadline = time.time() + 90
    while time.time() < deadline:
        state = client.get(f"/api/jobs/{job['id']}", params={"token": job["token"]}).json()
        if state["status"] in ("done", "error"):
            break
        time.sleep(0.1)
    if state["status"] != "done":
        return state, None
    body = client.get(f"/api/jobs/{job['id']}/result", params={"token": job["token"]}).content
    return state, body


CASES = [
    ("png", "jpg", {}, b"\xff\xd8"),
    ("png", "webp", {"quality": 70}, b"RIFF"),
    ("png", "avif", {}, None),
    ("png", "ico", {}, None),
    ("png", "pdf", {}, b"%PDF"),
    ("pdf", "txt", {}, b"Page 1 heading"),
    ("pdf", "md", {}, b"Page"),
    ("pdf", "html", {}, b"<!doctype html>"),
    ("pdf", "docx", {}, b"PK"),
    ("pdf", "png", {"pages": "2"}, b"\x89PNG"),
    ("pdf", "jpg", {}, b"PK"),
    ("docx", "pdf", {}, b"%PDF"),
    ("docx", "md", {}, b"Quarterly report"),
    ("docx", "html", {}, b"<strong>42%</strong>"),
    ("docx", "txt", {}, b"Revenue grew"),
    ("md", "docx", {}, b"PK"),
    ("md", "pdf", {}, b"%PDF"),
    ("md", "html", {}, b"<strong>bold</strong>"),
    ("csv", "xlsx", {}, b"PK"),
    ("csv", "json", {}, b'"age": 36'),
    ("json", "csv", {}, b"a,b.c"),
    ("json", "xml", {}, b"<?xml"),
    ("wav", "mp3", {}, None),
    ("wav", "opus", {"normalize": True}, b"OggS"),
    ("mp4", "mkv", {}, None),
    ("mp4", "webm", {"height": 144}, None),
    ("mp4", "gif", {}, b"GIF8"),
    ("mp4", "m4a", {}, None),
]


@pytest.mark.parametrize(("src", "dst", "opts", "magic"), CASES, ids=[f"{s}-{d}" for s, d, *_ in CASES])
def test_conversion(client, samples, src, dst, opts, magic):
    state, body = run_job(client, samples[src], dst, options=opts)
    assert state["status"] == "done", state
    assert body
    if magic is not None:
        assert magic in body[:200_000], body[:200]


def test_remux_is_fast(client, samples):
    start = time.time()
    state, _ = run_job(client, samples["mp4"], "mov")
    assert state["status"] == "done"
    assert time.time() - start < 5


@pytest.mark.parametrize("op", ["compress", "protect", "unlock", "repair"])
def test_pdf_operations(client, samples, op):
    state, body = run_job(client, samples["pdf"], operation=op, options={"new_password": "s3cret"})
    assert state["status"] == "done", state
    assert body.startswith(b"%PDF")


def test_protect_restrictions(client, samples):
    import pymupdf

    opts = {"new_password": "s3cret", "allow_print": True, "allow_copy": False, "allow_modify": False}
    state, body = run_job(client, samples["pdf"], operation="protect", options=opts)
    assert state["status"] == "done", state
    doc = pymupdf.open(stream=body, filetype="pdf")
    assert doc.needs_pass and doc.authenticate("s3cret")
    assert doc.permissions & pymupdf.PDF_PERM_PRINT
    assert not doc.permissions & pymupdf.PDF_PERM_COPY
    assert not doc.permissions & pymupdf.PDF_PERM_MODIFY


def test_rejects_unsupported(client, samples):
    resp = client.post("/api/jobs", content=b"x", headers={"X-File-Name": "a.png", "X-Target": "mp3"})
    assert resp.status_code == 422


def test_requires_token(client, samples):
    resp = client.post("/api/jobs", content=samples["png"].read_bytes(), headers={"X-File-Name": "a.png", "X-Target": "jpg"})
    job = resp.json()
    assert client.get(f"/api/jobs/{job['id']}", params={"token": "nope"}).status_code == 403


def test_bad_options(client, samples):
    resp = client.post("/api/jobs", content=b"x", headers={
        "X-File-Name": "a.png", "X-Target": "jpg", "X-Job-Options": quote('{"max_side": 999999}'),
    })
    assert resp.status_code == 422


def test_capabilities(client):
    caps = client.get("/api/capabilities").json()
    assert "pdf" in caps["routes"]["docx"]
    assert "compress" in caps["operations"]["pdf"]


def test_event_stream_reports_progress(client, samples):
    resp = client.post("/api/jobs", content=samples["mp4"].read_bytes(), headers={
        "X-File-Name": "clip.mp4", "X-Target": "webm", "X-Job-Options": quote('{"height": 240}'),
    })
    job = resp.json()
    events = []
    with client.stream("GET", f"/api/jobs/{job['id']}/events", params={"token": job["token"]}) as stream:
        for line in stream.iter_lines():
            if line.startswith("data: "):
                events.append(json.loads(line[6:]))
    assert events[-1]["status"] == "done"
    assert events[-1]["size"] > 0


def test_docx_to_pdf_keeps_content(client, samples):
    import pymupdf

    state, body = run_job(client, samples["docx"], "pdf")
    text = pymupdf.open(stream=body, filetype="pdf")[0].get_text()
    assert "Quarterly report" in text and "42%" in text


def test_md_to_docx_structure(client, samples, tmp_path):
    from docx import Document

    state, body = run_job(client, samples["md"], "docx")
    path = tmp_path / "out.docx"
    path.write_bytes(body)
    doc = Document(str(path))
    styles = [p.style.name for p in doc.paragraphs]
    # pandoc numbers tight lists per paragraph, the fallback uses a list style
    bullets = [
        p for p in doc.paragraphs
        if (p._p.pPr is not None and p._p.pPr.numPr is not None) or p.style.name.startswith("List Bullet")
    ]
    assert "Heading 1" in styles
    assert len(bullets) == 2
    assert len(doc.tables) == 1
