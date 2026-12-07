from __future__ import annotations

import subprocess
from pathlib import Path

import pytest


@pytest.fixture(scope="session")
def client(tmp_path_factory: pytest.TempPathFactory):
    import os

    # worker processes are spawned fresh and read their settings from the environment
    os.environ["JOBS_DIR"] = str(tmp_path_factory.mktemp("jobs"))
    os.environ["REQUIRE_INTERNAL_HEADER"] = "false"
    os.environ["MAX_WORKERS"] = "2"
    os.environ["RATE_LIMIT_JOBS"] = "10000/minute"
    # chunked upload tests leave half-sent jobs behind on purpose
    os.environ["MAX_ACTIVE_JOBS_PER_IP"] = "1000"
    from fastapi.testclient import TestClient

    from main import create_app

    with TestClient(create_app()) as c:
        yield c


@pytest.fixture(scope="session")
def samples(tmp_path_factory: pytest.TempPathFactory) -> dict[str, Path]:
    import pymupdf
    from docx import Document
    from PIL import Image

    d = tmp_path_factory.mktemp("samples")
    out: dict[str, Path] = {}

    img = Image.new("RGBA", (640, 480), (30, 120, 200, 255))
    out["png"] = d / "photo.png"
    img.save(out["png"])
    # odd sides on purpose: video encoders need even ones
    frames = [Image.new("RGB", (101, 77), (i * 20, 90, 200)) for i in range(8)]
    out["gif"] = d / "loop.gif"
    frames[0].save(out["gif"], save_all=True, append_images=frames[1:], duration=100, loop=0)

    doc = pymupdf.open()
    for i in range(3):
        page = doc.new_page()
        page.insert_text((72, 72), f"Page {i + 1} heading", fontsize=20)
        page.insert_text((72, 110), "Lorem ipsum dolor sit amet, consectetur adipiscing elit.")
    out["pdf"] = d / "report.pdf"
    doc.save(out["pdf"])

    wd = Document()
    wd.add_heading("Quarterly report", 1)
    wd.add_paragraph("Revenue grew by ").add_run("42%").bold = True
    t = wd.add_table(rows=2, cols=2)
    t.cell(0, 0).text, t.cell(0, 1).text, t.cell(1, 0).text, t.cell(1, 1).text = "a", "b", "1", "2"
    out["docx"] = d / "report.docx"
    wd.save(out["docx"])

    out["md"] = d / "notes.md"
    out["md"].write_text("# Title\n\nSome **bold** text.\n\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n")
    out["csv"] = d / "data.csv"
    out["csv"].write_text("name;age\nada;36\nlinus;28\n")
    out["json"] = d / "data.json"
    out["json"].write_text('{"items": [{"a": 1, "b": {"c": 2}}, {"a": 3}]}')

    out["wav"] = d / "tone.wav"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", str(out["wav"])], check=True)
    out["mp4"] = d / "clip.mp4"
    subprocess.run([
        "ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=320x240:rate=25:duration=2",
        "-f", "lavfi", "-i", "sine=duration=2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac",
        "-shortest", str(out["mp4"]),
    ], check=True)
    return out


@pytest.fixture(autouse=True)
def _fresh_admission():
    # the client is shared by the whole session, so uploads left open by one test would count against the next
    from app.jobs import admission

    with admission._lock:
        admission._by_ip.clear()
    yield
