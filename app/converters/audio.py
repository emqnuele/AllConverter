from __future__ import annotations

from pathlib import Path
from typing import Any, Mapping

from app.config import settings

from . import _ffmpeg as ff
from .base import BaseConverter, ConversionError, ProgressFn, _noop

AUDIO_IN = frozenset({
    "mp3", "wav", "ogg", "oga", "flac", "aac", "m4a", "wma", "aiff", "aif",
    "alac", "opus", "ac3", "amr", "caf", "mka", "weba",
})
AUDIO_OUT = frozenset({"mp3", "wav", "ogg", "flac", "aac", "m4a", "opus", "aiff"})


def audio_args(ext: str, opts: dict[str, Any], src_codec: str | None) -> list[str]:
    """Encoder arguments for the audio stream, preferring a bit-exact stream copy."""
    filters: list[str] = []
    if opts.get("volume_db"):
        filters.append(f"volume={opts['volume_db']}dB")
    if opts.get("normalize"):
        filters.append("loudnorm=I=-16:TP=-1.5:LRA=11")
    if opts.get("fade_in"):
        filters.append(f"afade=t=in:d={opts['fade_in']}")

    transforms = filters or opts.get("bitrate") or opts.get("sample_rate") or opts.get("channels")
    if not transforms and src_codec and src_codec in ff.AUDIO_COPY_OK.get(ext, frozenset()):
        return ["-c:a", "copy"]

    args = ["-c:a", ff.AUDIO_ENCODER.get(ext, "aac")]
    lossless = ext in ("flac", "wav", "aiff")
    if not lossless:
        args += ["-b:a", opts.get("bitrate") or ("128k" if ext == "opus" else "192k")]
    if ext == "opus":
        # libopus rejects 44.1khz, the most common source rate
        args += ["-ar", str(opts.get("sample_rate") or 48000)]
    elif opts.get("sample_rate"):
        args += ["-ar", str(opts["sample_rate"])]
    if opts.get("channels"):
        args += ["-ac", str(opts["channels"])]
    if filters:
        args += ["-af", ",".join(filters)]
    return args


def trim_args(opts: dict[str, Any]) -> list[str]:
    args: list[str] = []
    if opts.get("trim_start") is not None:
        args += ["-ss", f"{opts['trim_start']:.3f}"]
    if opts.get("trim_end") is not None:
        args += ["-to", f"{opts['trim_end']:.3f}"]
    return args


def effective_duration(total: float, opts: dict[str, Any]) -> float:
    start = opts.get("trim_start") or 0.0
    end = opts.get("trim_end") or total
    return max(0.001, min(end, total) - start) if total else 0.0


class AudioConverter(BaseConverter):
    category = "audio"

    def routes(self) -> Mapping[str, frozenset[str]]:
        return {src: AUDIO_OUT for src in AUDIO_IN}

    def convert(
        self,
        input_path: Path,
        output_path: Path,
        options: dict[str, Any],
        progress: ProgressFn = _noop,
    ) -> Path:
        info = ff.probe(input_path)
        if info.audio is None:
            raise ConversionError("This file has no audio track.")
        ext = self.ext(output_path)
        cmd = [
            "ffmpeg", "-y", *trim_args(options), "-i", str(input_path),
            "-map", "0:a:0", "-vn", "-map_metadata", "0",
            *audio_args(ext, options, info.audio.codec),
            str(output_path),
        ]
        ff.run(cmd, effective_duration(info.duration, options), progress,
               "encoding audio", settings.FFMPEG_TIMEOUT_SECONDS)
        return output_path
