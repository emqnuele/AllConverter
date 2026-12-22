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
    ("png", "qoi", {}, b"qoif"),
    ("png", "jp2", {}, b"\x00\x00\x00\x0cjP"),
    ("png", "tga", {}, None),
    ("png", "heic", {}, None),
    ("gif", "mp4", {}, None),
    ("gif", "webm", {}, b"\x1aE\xdf\xa3"),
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
    # the ocr language picker reads this list; it is empty where tesseract is missing
    assert isinstance(caps["ocr_languages"], list)
    assert all(lang.replace("_", "").isalpha() for lang in caps["ocr_languages"])
    assert "osd" not in caps["ocr_languages"]


def test_ocr_rejects_bad_language(client):
    resp = client.post("/api/jobs", content=b"%PDF-1.4", headers={
        "X-File-Name": "a.pdf", "X-Target": "pdf", "X-Operation": "ocr", "X-Job-Options": quote('{"lang": "../etc"}'),
    })
    assert resp.status_code == 422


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


def test_html_table_to_docx_without_pandoc(client, tmp_path, monkeypatch):
    from docx import Document
    from docx.table import Table

    from app.converters.document.html_docx import html_to_docx

    def rebuilt(self):
        raise AssertionError("the whole grid was rebuilt to reach one cell")

    # reaching cells through the grid takes time with the square of the table's size
    monkeypatch.setattr(Table, "_cells", property(rebuilt))
    html = "<table><tr><th>a</th><th>b</th><th>c</th></tr><tr><td>1</td></tr><tr><td>2</td><td>3</td><td>4</td></tr></table>"
    html_to_docx(html, tmp_path / "out.docx")
    table = Document(str(tmp_path / "out.docx")).tables[0]
    assert [[c.text for c in row.cells] for row in table.rows] == [["a", "b", "c"], ["1", "", ""], ["2", "3", "4"]]
    assert table.rows[0].cells[0].paragraphs[0].runs[0].bold
    assert not table.rows[1].cells[0].paragraphs[0].runs[0].bold


def start_chunked(client, name: str, size: int, target: str) -> dict:
    resp = client.post("/api/jobs/chunked", headers={"X-File-Name": name, "X-Target": target, "X-Upload-Length": str(size)})
    assert resp.status_code == 201, resp.text
    return resp.json()


def put_piece(client, job: dict, offset: int, data: bytes):
    return client.patch(
        f"/api/jobs/{job['id']}/content", params={"token": job["token"]}, content=data, headers={"X-Upload-Offset": str(offset)},
    )


def wait_done(client, job: dict) -> dict:
    deadline = time.time() + 90
    while time.time() < deadline:
        state = client.get(f"/api/jobs/{job['id']}", params={"token": job["token"]}).json()
        if state["status"] in ("done", "error"):
            return state
        time.sleep(0.1)
    raise AssertionError(state)


def test_chunked_upload(client, samples):
    data = samples["mp4"].read_bytes()
    job = start_chunked(client, "clip.mp4", len(data), "mkv")
    assert client.get(f"/api/jobs/{job['id']}", params={"token": job["token"]}).json()["status"] == "uploading"

    pieces = [data[i:i + 10_000] for i in range(0, len(data), 10_000)]
    offset = 0
    for piece in pieces:
        resp = put_piece(client, job, offset, piece)
        assert resp.status_code == 200, resp.text
        offset = resp.json()["received"]
    assert offset == len(data)
    assert wait_done(client, job)["status"] == "done"
    result = client.get(f"/api/jobs/{job['id']}/result", params={"token": job["token"]})
    assert result.content
    # the cdn in front of the site must never keep a copy of a result
    assert result.headers["cache-control"] == "no-store, private"


def test_chunked_upload_reports_offset_on_mismatch(client, samples):
    data = samples["png"].read_bytes()
    job = start_chunked(client, "a.png", len(data), "jpg")
    assert put_piece(client, job, 0, data[:100]).status_code == 200
    # a retry of a piece the server already holds
    resp = put_piece(client, job, 0, data[:100])
    assert resp.status_code == 409
    assert resp.headers["X-Upload-Offset"] == "100"
    assert put_piece(client, job, 100, data[100:]).status_code == 200
    assert wait_done(client, job)["status"] == "done"


def test_chunked_upload_rejects_extra_bytes(client, samples):
    data = samples["png"].read_bytes()
    job = start_chunked(client, "a.png", len(data), "jpg")
    assert put_piece(client, job, 0, data + b"extra").status_code == 413
    # the rejected piece leaves nothing behind, so the same offset works again
    assert put_piece(client, job, 0, data).status_code == 200
    assert wait_done(client, job)["status"] == "done"
    assert put_piece(client, job, len(data), b"").status_code == 409


def test_chunked_upload_validates_up_front(client):
    headers = {"X-File-Name": "a.png", "X-Target": "jpg"}
    assert client.post("/api/jobs/chunked", headers={**headers, "X-Upload-Length": "0"}).status_code == 400
    assert client.post("/api/jobs/chunked", headers={**headers, "X-Upload-Length": str(2 ** 40)}).status_code == 413
    assert client.post("/api/jobs/chunked", headers={**headers, "X-Target": "mp3", "X-Upload-Length": "10"}).status_code == 422


def test_chunked_upload_requires_token(client):
    job = start_chunked(client, "a.png", 10, "jpg")
    resp = client.patch(f"/api/jobs/{job['id']}/content", params={"token": "nope"}, content=b"x", headers={"X-Upload-Offset": "0"})
    assert resp.status_code == 403


def test_chunked_upload_has_a_deadline(client):
    from app.config import settings
    from app.jobs import store

    job = start_chunked(client, "a.png", 10, "jpg")
    state = store.read_state(job["id"])
    state.created -= settings.JOB_TTL_HOURS * 3600 + 1
    store.write_state(state)
    assert put_piece(client, job, 0, b"").status_code == 410
    assert client.get(f"/api/jobs/{job['id']}", params={"token": job["token"]}).status_code == 404


def test_file_name_stays_out_of_the_job_folder(client, samples, tmp_path):
    from app.config import settings

    named = tmp_path / "Holiday Rome 2026.png"
    named.write_bytes(samples["png"].read_bytes())
    state, body = run_job(client, named, "jpg")
    assert state["status"] == "done" and body
    assert state["out_name"] == "Holiday Rome 2026.jpg"
    on_disk = [p.name for p in (settings.JOBS_DIR / state["id"]).iterdir()]
    assert not any("Holiday" in n for n in on_disk), on_disk


def test_kill_children_stops_engines_below_the_worker():
    import subprocess

    from app.jobs import cancel

    # a shell stands in for the worker; its sleep is the engine, the shell returns once the sleep dies
    worker = subprocess.Popen(["sh", "-c", "sleep 30 & wait"])
    time.sleep(0.3)
    started = time.time()
    cancel.kill_children(worker.pid)
    worker.wait(timeout=5)
    assert time.time() - started < 5


def _engine_running(job_id: str) -> bool:
    import subprocess

    # ffprobe reads the file first and is gone in a moment, so only the encoder counts
    return bool(subprocess.run(["pgrep", "-f", f"ffmpeg .*{job_id}"], capture_output=True, text=True).stdout.strip())


def test_deleting_a_running_job_stops_its_encoder(client, tmp_path):
    import subprocess

    # long and large enough that a vp9 encode is still running when the delete arrives
    src = tmp_path / "long.mp4"
    subprocess.run([
        "ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30:duration=40",
        "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", str(src),
    ], check=True)
    resp = client.post("/api/jobs", content=src.read_bytes(), headers={"X-File-Name": "long.mp4", "X-Target": "webm"})
    job = resp.json()
    deadline = time.time() + 30
    while time.time() < deadline and not _engine_running(job["id"]):
        time.sleep(0.1)
    assert _engine_running(job["id"]), "the encoder never started"
    assert client.delete(f"/api/jobs/{job['id']}", params={"token": job["token"]}).status_code == 204
    deadline = time.time() + 5
    while time.time() < deadline and _engine_running(job["id"]):
        time.sleep(0.1)
    assert not _engine_running(job["id"])


def test_turns_away_a_visitor_with_too_many_jobs(client, samples, monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "MAX_ACTIVE_JOBS_PER_IP", 1)
    first = start_chunked(client, "a.png", 10, "jpg")
    resp = client.post("/api/jobs/chunked", headers={"X-File-Name": "b.png", "X-Target": "jpg", "X-Upload-Length": "10"})
    assert resp.status_code == 429 and resp.headers["retry-after"]
    client.delete(f"/api/jobs/{first['id']}", params={"token": first["token"]})
    assert start_chunked(client, "c.png", 10, "jpg")


def test_turns_jobs_away_when_the_disk_is_nearly_full(client, samples, monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "MIN_FREE_DISK_BYTES", 1 << 60)
    resp = client.post("/api/jobs", content=samples["png"].read_bytes(), headers={"X-File-Name": "photo.png", "X-Target": "jpg"})
    assert resp.status_code == 503 and resp.headers["retry-after"]
    assert "space" in resp.json()["detail"]
