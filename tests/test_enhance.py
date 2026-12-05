from __future__ import annotations

import subprocess
from pathlib import Path

import numpy as np
import pytest

from tests.test_jobs import run_job


def _pcm(data: bytes, tmp: Path, name: str) -> np.ndarray:
    """Decodes any container ffmpeg reads into mono 48 kHz floats."""
    src = tmp / name
    src.write_bytes(data)
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(src), "-f", "f32le", "-ac", "1", "-ar", "48000", "-"],
        check=True, capture_output=True,
    ).stdout
    return np.frombuffer(raw, dtype=np.float32)


@pytest.fixture(scope="module")
def noisy(tmp_path_factory: pytest.TempPathFactory) -> dict[str, Path]:
    """A tone that stops halfway, under steady hiss: the second half is pure noise."""
    d = tmp_path_factory.mktemp("noisy")
    out: dict[str, Path] = {}
    graph = "[0][1]amix=inputs=2:duration=first:normalize=0"
    tone = "sine=frequency=300:duration=2,apad=pad_dur=2"
    hiss = "anoisesrc=color=white:amplitude=0.05:duration=4:seed=7"
    for ext, codec in (("wav", ["-c:a", "pcm_s16le"]), ("wma", ["-c:a", "wmav2", "-b:a", "128k"])):
        out[ext] = d / f"voice.{ext}"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", tone, "-f", "lavfi", "-i", hiss,
                        "-filter_complex", graph, "-ar", "48000", *codec, str(out[ext])], check=True)
    out["mp4"] = d / "talk.mp4"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=160x120:rate=25:duration=4",
                    "-f", "lavfi", "-i", tone, "-f", "lavfi", "-i", hiss, "-filter_complex", "[1][2]amix=inputs=2:duration=first:normalize=0",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", str(out["mp4"])], check=True)
    return out


def _lag(ref: np.ndarray, out: np.ndarray, max_lag: int = 3000) -> int:
    n = min(ref.size, out.size) - 2 * max_lag
    a = ref[max_lag: max_lag + n]
    scores = [float(np.dot(a, out[max_lag + d: max_lag + d + n])) for d in range(-max_lag, max_lag + 1, 4)]
    return range(-max_lag, max_lag + 1, 4)[int(np.argmax(scores))]


def _noise_floor(pcm: np.ndarray) -> float:
    tail = pcm[int(48000 * 2.5): int(48000 * 3.8)]
    return float(20 * np.log10(np.sqrt(np.mean(tail ** 2)) + 1e-9))


@pytest.mark.parametrize("ext", ["wav", "wma"])
def test_denoise_lowers_the_noise_floor(client, noisy, tmp_path, ext):
    before = _noise_floor(_pcm(noisy[ext].read_bytes(), tmp_path, f"in.{ext}"))
    state, body = run_job(client, noisy[ext], operation="denoise", options={"level": "strong"})
    assert state["status"] == "done", state
    # wma has no browser-friendly encoder, so the result comes back as mp3
    assert state["out_name"].endswith(".wav" if ext == "wav" else ".mp3")
    source = _pcm(noisy[ext].read_bytes(), tmp_path, f"src.{ext}")
    cleaned = _pcm(body, tmp_path, state["out_name"])
    after = _noise_floor(cleaned)
    assert after < before - 10, (before, after)
    # the denoiser's own latency is trimmed off, so the sound keeps its place against the picture
    assert abs(_lag(source[: 48000 * 2], cleaned[: 48000 * 2])) <= 96


def test_denoise_keeps_video_untouched(client, noisy, tmp_path):
    state, body = run_job(client, noisy["mp4"], operation="denoise")
    assert state["status"] == "done", state
    out = tmp_path / "out.mp4"
    out.write_bytes(body)
    streams = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,codec_name", "-of", "csv=p=0", str(out)],
                             check=True, capture_output=True, text=True).stdout.split()
    assert "h264,video" in streams and "aac,audio" in streams


def test_denoise_rejects_documents(client, samples):
    from urllib.parse import quote

    resp = client.post("/api/jobs", content=b"%PDF-1.4", headers={"X-File-Name": quote("a.pdf"), "X-Operation": "denoise"})
    assert resp.status_code == 422


def test_capabilities_list_media_operations(client):
    caps = client.get("/api/capabilities").json()
    assert caps["operations"]["media"] == ["denoise"]
    assert "wma" in caps["denoise_inputs"]
