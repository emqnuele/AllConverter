from __future__ import annotations

import json
import logging
import shutil
import subprocess
import threading
from collections import deque
from dataclasses import dataclass, field
from pathlib import Path
from typing import Sequence

from .base import ConversionError, ProgressFn

logger = logging.getLogger(__name__)
_lock = threading.Lock()
_ready = False


def ensure_ffmpeg() -> None:
    global _ready
    if _ready:
        return
    with _lock:
        if _ready:
            return
        from app.config import settings

        if settings.USE_STATIC_FFMPEG and shutil.which("ffmpeg") is None:
            try:
                import static_ffmpeg

                static_ffmpeg.add_paths(weak=True)
            except Exception as exc:  # pragma: no cover - depends on network
                logger.warning("static-ffmpeg bootstrap failed: %s", exc)
        _ready = True


@dataclass(slots=True)
class Stream:
    kind: str
    codec: str
    width: int = 0
    height: int = 0
    rotation: int = 0


@dataclass(slots=True)
class Probe:
    duration: float
    streams: list[Stream] = field(default_factory=list)

    @property
    def video(self) -> Stream | None:
        return next((s for s in self.streams if s.kind == "video"), None)

    @property
    def audio(self) -> Stream | None:
        return next((s for s in self.streams if s.kind == "audio"), None)


def probe(path: Path) -> Probe:
    ensure_ffmpeg()
    proc = subprocess.run(
        [
            "ffprobe", "-v", "error", "-print_format", "json",
            "-show_format", "-show_streams", str(path),
        ],
        capture_output=True, text=True, timeout=60,
    )
    if proc.returncode != 0:
        raise ConversionError("The file could not be read as audio or video.")
    data = json.loads(proc.stdout or "{}")
    streams: list[Stream] = []
    for s in data.get("streams", []):
        kind = s.get("codec_type", "")
        # cover art is reported as a video stream; it must not count as real video
        if kind == "video" and s.get("disposition", {}).get("attached_pic"):
            continue
        rotation = 0
        for side in s.get("side_data_list", []) or []:
            if "rotation" in side:
                rotation = int(side["rotation"])
        streams.append(Stream(
            kind=kind,
            codec=s.get("codec_name", ""),
            width=int(s.get("width") or 0),
            height=int(s.get("height") or 0),
            rotation=rotation,
        ))
    duration = float(data.get("format", {}).get("duration") or 0.0)
    return Probe(duration=duration, streams=streams)


def run(cmd: Sequence[str], duration: float, progress: ProgressFn, stage: str, timeout: int) -> None:
    """Run ffmpeg reporting real progress parsed from -progress output."""
    ensure_ffmpeg()
    full = [cmd[0], "-hide_banner", "-nostdin", "-progress", "pipe:1", "-nostats", *cmd[1:]]
    proc = subprocess.Popen(
        full, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, bufsize=1,
    )
    tail: deque[str] = deque(maxlen=40)
    # stderr must be drained concurrently or ffmpeg blocks once the pipe buffer fills
    drain = threading.Thread(target=lambda: tail.extend(proc.stderr), daemon=True)  # type: ignore[arg-type]
    drain.start()
    timer = threading.Timer(timeout, proc.kill)
    timer.start()
    try:
        assert proc.stdout is not None
        for line in proc.stdout:
            key, _, value = line.strip().partition("=")
            if key == "out_time_us" and duration > 0 and value.isdigit():
                progress(min(0.99, int(value) / 1e6 / duration), stage)
        proc.wait()
    finally:
        timer.cancel()
        # a cancelled job raises out of the progress callback while ffmpeg is still encoding
        if proc.poll() is None:
            proc.kill()
            proc.wait()
        drain.join(timeout=2)
    if proc.returncode != 0:
        logger.error("ffmpeg failed (%s):\n%s", proc.returncode, "".join(tail))
        raise ConversionError("The media encoder failed on this file.")


AUDIO_ENCODER: dict[str, str] = {
    "mp3": "libmp3lame",
    "ogg": "libvorbis",
    "opus": "libopus",
    "flac": "flac",
    "aac": "aac",
    "m4a": "aac",
    "wav": "pcm_s16le",
    "aiff": "pcm_s16be",
    "wma": "wmav2",
    "ac3": "ac3",
}

# audio codecs each container can hold without re-encoding
AUDIO_COPY_OK: dict[str, frozenset[str]] = {
    "mp3": frozenset({"mp3"}),
    "aac": frozenset({"aac"}),
    "m4a": frozenset({"aac", "alac"}),
    "flac": frozenset({"flac"}),
    "ogg": frozenset({"vorbis", "opus", "flac"}),
    "opus": frozenset({"opus"}),
    "wav": frozenset({"pcm_s16le"}),
    "mp4": frozenset({"aac", "mp3", "alac", "ac3", "eac3", "opus"}),
    "mov": frozenset({"aac", "mp3", "alac", "ac3", "pcm_s16le"}),
    "mkv": frozenset({"aac", "mp3", "opus", "vorbis", "flac", "ac3", "eac3", "dts", "alac", "pcm_s16le"}),
    "webm": frozenset({"opus", "vorbis"}),
}

VIDEO_COPY_OK: dict[str, frozenset[str]] = {
    "mp4": frozenset({"h264", "hevc", "av1", "mpeg4", "vp9"}),
    "mov": frozenset({"h264", "hevc", "mpeg4", "prores", "mjpeg"}),
    "mkv": frozenset({"h264", "hevc", "av1", "vp8", "vp9", "mpeg4", "mpeg2video", "theora", "prores", "mjpeg"}),
    "webm": frozenset({"vp8", "vp9", "av1"}),
}
