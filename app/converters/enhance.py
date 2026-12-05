"""Operations that clean up a recording while keeping its format: the server side of the AI tools."""
from __future__ import annotations

import subprocess
from pathlib import Path
from typing import Any

import numpy as np

from app.config import settings

from . import _ffmpeg as ff
from .audio import AUDIO_IN, AUDIO_OUT
from .base import ConversionError, ProgressFn, _noop
from .video import VIDEO_IN

# containers that keep their own extension; anything else is rewritten into a common one
_KEEP = AUDIO_OUT | frozenset({"mp4", "mov", "mkv", "webm"})
_REWRITE = {"wma": "mp3", "amr": "mp3", "aif": "aiff", "caf": "m4a", "weba": "ogg", "oga": "ogg", "alac": "m4a",
            "ac3": "m4a", "mka": "mkv", "avi": "mp4", "wmv": "mp4", "flv": "mp4", "m4v": "mp4", "3gp": "mp4"}

DENOISE_IN = AUDIO_IN | (VIDEO_IN & (_KEEP | frozenset(_REWRITE)))

# afftdn takes this many dB away from everything near the noise floor
_NOISE_REDUCTION = {"light": 12, "balanced": 20, "strong": 30}
# afftdn measures the floor over the full band, so the analysis must hear the full band too
_ANALYSIS_RATE = 48000


def denoise_target(src: str) -> str | None:
    if src not in DENOISE_IN:
        return None
    return src if src in _KEEP else _REWRITE.get(src, "mp3")


def noise_floor(path: Path, seconds: float = 180) -> float:
    """The level of the quietest moments in dBFS: the pauses, where only the noise is left."""
    ff.ensure_ffmpeg()
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-nostdin", "-t", str(seconds), "-i", str(path), "-map", "0:a:0",
         "-ac", "1", "-ar", str(_ANALYSIS_RATE), "-f", "f32le", "-"],
        capture_output=True, timeout=settings.FFMPEG_TIMEOUT_SECONDS,
    ).stdout
    pcm = np.frombuffer(raw[: len(raw) // 4 * 4], dtype=np.float32)
    window = _ANALYSIS_RATE // 50
    if pcm.size < window * 10:
        return -50.0
    frames = pcm[: pcm.size // window * window].reshape(-1, window)
    rms = np.sqrt(np.mean(frames.astype(np.float64) ** 2, axis=1))
    level = 20 * np.log10(np.percentile(rms, 10) + 1e-9)
    return float(np.clip(level, -78, -22))


# afftdn hands its output back 25 ms late; at a fixed rate that is a fixed number of samples to cut off the front
_FILTER_RATE = 48000
_FILTER_DELAY = _FILTER_RATE * 25 // 1000


def _audio_filter(level: str, floor: float) -> str:
    nr = _NOISE_REDUCTION.get(level, _NOISE_REDUCTION["balanced"])
    # afftdn's own noise tracking misses steady hiss, so it is told where the floor is, a little above the measured pauses.
    # padding the end by the delay and trimming it off the front keeps the sound in sync with the picture and its length
    return (
        f"aresample={_FILTER_RATE},highpass=f=70,apad=pad_len={_FILTER_DELAY},"
        f"afftdn=nr={nr}:nf={min(-20.0, floor + 3):.1f},"
        f"atrim=start_sample={_FILTER_DELAY},asetpts=N/SR/TB"
    )


def denoise(input_path: Path, output_path: Path, options: dict[str, Any], progress: ProgressFn = _noop) -> Path:
    info = ff.probe(input_path)
    if info.audio is None:
        raise ConversionError("This file has no sound to clean up.")
    ext = output_path.suffix.lstrip(".").lower()
    audio = ["-af", _audio_filter(str(options.get("level") or "balanced"), noise_floor(input_path))]
    if ext in ("opus", "ogg", "webm"):
        audio += ["-c:a", "libopus", "-b:a", "128k", "-ar", "48000"]
    elif ext in ("flac", "wav", "aiff"):
        audio += ["-c:a", ff.AUDIO_ENCODER[ext]]
    else:
        audio += ["-c:a", ff.AUDIO_ENCODER.get(ext, "aac"), "-b:a", "192k"]
    if info.video is not None and ext in ("mp4", "mov", "mkv", "webm"):
        # only the sound changes; the picture is copied when the container can hold it
        copyable = ext != "webm" or info.video.codec in ("vp8", "vp9", "av1")
        video = ["-map", "0:v:0", "-c:v", "copy"] if copyable else ["-map", "0:v:0", "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "33", "-row-mt", "1"]
        cmd = ["ffmpeg", "-y", "-i", str(input_path), *video, "-map", "0:a:0", *audio, "-map_metadata", "0", str(output_path)]
    else:
        cmd = ["ffmpeg", "-y", "-i", str(input_path), "-map", "0:a:0", "-vn", *audio, "-map_metadata", "0", str(output_path)]
    ff.run(cmd, info.duration, progress, "removing noise", settings.FFMPEG_TIMEOUT_SECONDS)
    return output_path


MEDIA_OPERATIONS = {"denoise": denoise}
