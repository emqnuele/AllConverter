from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Bitrate = Annotated[str, StringConstraints(pattern=r"^\d{2,4}k$")]


class JobOptions(BaseModel):
    """Every option any converter understands; unknown keys are dropped."""

    model_config = ConfigDict(extra="ignore")

    # image
    quality: int | Literal["high", "balanced", "small"] | None = None
    max_side: Annotated[int, Field(ge=16, le=16384)] | None = None
    rotate: Literal[0, 90, 180, 270] | None = None
    flip: Literal["horizontal", "vertical"] | None = None
    grayscale: bool = False
    strip_metadata: bool = True
    dpi: Annotated[int, Field(ge=36, le=600)] | None = None
    transparent: bool = False

    # audio / video
    bitrate: Bitrate | None = None
    audio_bitrate: Bitrate | None = None
    sample_rate: Literal[8000, 16000, 22050, 32000, 44100, 48000, 96000] | None = None
    channels: Literal[1, 2] | None = None
    volume_db: Annotated[float, Field(ge=-30, le=30)] | None = None
    normalize: bool = False
    fade_in: Annotated[float, Field(gt=0, le=30)] | None = None
    trim_start: Annotated[float, Field(ge=0)] | None = None
    trim_end: Annotated[float, Field(gt=0)] | None = None
    height: Literal[144, 240, 360, 480, 720, 1080, 1440, 2160] | None = None
    fps: Annotated[int, Field(ge=1, le=120)] | None = None
    codec: Literal["h264", "hevc", "vp9", "av1"] | None = None
    preset: Literal["ultrafast", "superfast", "veryfast", "faster", "fast", "medium", "slow"] | None = None
    mute: bool = False

    # documents
    paper_size: Literal["a4", "a3", "a5", "letter", "legal"] = "a4"
    landscape: bool = False
    margin_mm: Annotated[int, Field(ge=0, le=60)] = 18
    font_size: Annotated[int, Field(ge=6, le=36)] | None = None
    toc: bool = False
    pages: Annotated[str, StringConstraints(pattern=r"^[\d\-, ]{1,200}$")] | None = None
    password: Annotated[str, StringConstraints(max_length=128)] | None = None
    new_password: Annotated[str, StringConstraints(min_length=1, max_length=128)] | None = None
    allow_print: bool = True
    allow_copy: bool = True
    allow_modify: bool = True
    sheet: Annotated[int, Field(ge=0, le=1000)] | None = None
    delimiter: Literal[",", ";", "\t", "|"] | None = None
    level: Literal["light", "balanced", "strong"] = "balanced"
    lang: Annotated[str, StringConstraints(pattern=r"^[a-z_+]{3,40}$")] | None = None

    def for_converter(self) -> dict[str, object]:
        return self.model_dump(exclude_none=True)
