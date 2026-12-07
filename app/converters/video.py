from __future__ import annotations

from pathlib import Path
from typing import Any, Mapping

from app.config import settings

from . import _ffmpeg as ff
from .audio import AUDIO_OUT, audio_args, effective_duration, trim_args
from .base import BaseConverter, ConversionError, ProgressFn, _noop

VIDEO_IN = frozenset({
    "mp4", "avi", "mov", "wmv", "flv", "mkv", "webm", "m4v", "mpeg", "mpg",
    "3gp", "vob", "ogv", "mts", "m2ts", "ts", "asf", "f4v", "divx",
})
VIDEO_CONTAINERS = frozenset({"mp4", "mov", "mkv", "webm", "avi", "gif"})
VIDEO_OUT = VIDEO_CONTAINERS | AUDIO_OUT
# animated pictures the image converter owns for still formats; only the video targets come here
ANIMATED_IN = frozenset({"gif", "apng"})
ANIMATED_OUT = frozenset({"mp4", "mov", "mkv", "webm"})

_CRF_BY_QUALITY = {"high": 19, "balanced": 23, "small": 28}
_VP9_CRF_BY_QUALITY = {"high": 28, "balanced": 33, "small": 40}


def _scale_filter(opts: dict[str, Any]) -> str | None:
    height = opts.get("height")
    if height:
        # -2 keeps aspect ratio while forcing the even dimensions encoders need
        return f"scale=-2:{int(height)}:flags=lanczos"
    return None


def _video_encoder_args(ext: str, opts: dict[str, Any]) -> list[str]:
    quality = opts.get("quality") if opts.get("quality") in _CRF_BY_QUALITY else "balanced"
    codec = opts.get("codec")
    if ext == "webm" or codec in ("vp9", "av1"):
        if codec == "av1":
            # svt-av1 preset 8 is the realtime-ish sweet spot for server encodes
            return ["-c:v", "libsvtav1", "-preset", "8", "-crf", str(_VP9_CRF_BY_QUALITY[quality] - 2)]
        # libvpx defaults are single-threaded and extremely slow; row-mt + cpu-used fixes that
        return [
            "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", str(_VP9_CRF_BY_QUALITY[quality]),
            "-deadline", "good", "-cpu-used", "5", "-row-mt", "1", "-tile-columns", "2",
        ]
    if ext == "avi":
        return ["-c:v", "mpeg4", "-vtag", "xvid", "-q:v", "4"]
    if codec == "hevc":
        return ["-c:v", "libx265", "-preset", "fast", "-crf", str(_CRF_BY_QUALITY[quality] + 4), "-tag:v", "hvc1"]
    return [
        "-c:v", "libx264", "-preset", opts.get("preset") or "veryfast",
        "-crf", str(_CRF_BY_QUALITY[quality]), "-pix_fmt", "yuv420p",
    ]


class VideoConverter(BaseConverter):
    category = "video"

    def routes(self) -> Mapping[str, frozenset[str]]:
        return {src: VIDEO_OUT for src in VIDEO_IN} | {src: ANIMATED_OUT for src in ANIMATED_IN}

    def convert(
        self,
        input_path: Path,
        output_path: Path,
        options: dict[str, Any],
        progress: ProgressFn = _noop,
    ) -> Path:
        ext = self.ext(output_path)
        info = ff.probe(input_path)
        duration = effective_duration(info.duration, options)

        if ext in AUDIO_OUT:
            if info.audio is None:
                raise ConversionError("This video has no audio track to extract.")
            cmd = [
                "ffmpeg", "-y", *trim_args(options), "-i", str(input_path),
                "-map", "0:a:0", "-vn", *audio_args(ext, options, info.audio.codec), str(output_path),
            ]
            ff.run(cmd, duration, progress, "extracting audio", settings.FFMPEG_TIMEOUT_SECONDS)
            return output_path

        if info.video is None:
            raise ConversionError("This file has no video track.")

        if ext == "gif":
            return self._gif(input_path, output_path, options, duration, progress)

        filters = [f for f in (_scale_filter(options), self._rotate_filter(options)) if f]
        if self.ext(input_path) in ANIMATED_IN:
            # gifs often have odd sizes and transparency; h264 needs even sides and an opaque picture
            filters.insert(0, "pad=ceil(iw/2)*2:ceil(ih/2)*2:color=white,format=yuv420p")
        if options.get("fps"):
            filters.append(f"fps={options['fps']}")

        wants_reencode = bool(filters) or bool(options.get("codec")) or options.get("quality") in ("high", "small")
        can_copy_video = info.video.codec in ff.VIDEO_COPY_OK.get(ext, frozenset())

        cmd = ["ffmpeg", "-y", *trim_args(options), "-i", str(input_path), "-map", "0:v:0"]
        if not options.get("mute") and info.audio is not None:
            cmd += ["-map", "0:a:0?"]

        if can_copy_video and not wants_reencode:
            # remux: no decode/encode at all, typically 50-200x faster than transcoding
            cmd += ["-c:v", "copy"]
            stage = "remuxing"
        else:
            if filters:
                cmd += ["-vf", ",".join(filters)]
            cmd += _video_encoder_args(ext, options)
            stage = "encoding video"

        if options.get("mute") or info.audio is None:
            cmd += ["-an"]
        else:
            container_audio = {"mp4": "aac", "mov": "aac", "mkv": "aac", "webm": "opus", "avi": "mp3"}[ext]
            if info.audio.codec in ff.AUDIO_COPY_OK.get(ext, frozenset()) and not options.get("audio_bitrate"):
                cmd += ["-c:a", "copy"]
            else:
                cmd += audio_args(container_audio, {"bitrate": options.get("audio_bitrate")}, None)

        if ext in ("mp4", "mov"):
            cmd += ["-movflags", "+faststart"]
        cmd += ["-threads", "0", str(output_path)]
        ff.run(cmd, duration, progress, stage, settings.FFMPEG_TIMEOUT_SECONDS)
        return output_path

    @staticmethod
    def _rotate_filter(opts: dict[str, Any]) -> str | None:
        return {90: "transpose=1", 180: "transpose=1,transpose=1", 270: "transpose=2"}.get(
            opts.get("rotate") or 0
        )

    @staticmethod
    def _gif(
        src: Path, dst: Path, opts: dict[str, Any], duration: float, progress: ProgressFn
    ) -> Path:
        fps = opts.get("fps") or 12
        height = opts.get("height") or 360
        # a single decode feeding both palettegen and paletteuse halves the work of the two-pass recipe
        graph = (
            f"fps={fps},scale=-2:{height}:flags=lanczos,split[a][b];"
            "[a]palettegen=stats_mode=diff:max_colors=256[p];"
            "[b][p]paletteuse=dither=sierra2_4a:diff_mode=rectangle"
        )
        cmd = ["ffmpeg", "-y", *trim_args(opts), "-i", str(src), "-filter_complex", graph, "-loop", "0", str(dst)]
        ff.run(cmd, duration, progress, "rendering gif", settings.FFMPEG_TIMEOUT_SECONDS)
        return dst
