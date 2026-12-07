from __future__ import annotations

import io
import re
from pathlib import Path
from typing import Any, Mapping

from PIL import Image, ImageOps

from .base import BaseConverter, ConversionError, ProgressFn, _noop

try:
    from pillow_heif import register_heif_opener

    register_heif_opener()
    _HEIF = True
except ImportError:  # pragma: no cover
    _HEIF = False

try:
    import pymupdf

    _PYMUPDF = True
except ImportError:  # pragma: no cover
    _PYMUPDF = False

Image.MAX_IMAGE_PIXELS = 180_000_000
_FRAME_PIXEL_BUDGET = 600_000_000

IMAGE_IN = frozenset({
    "jpg", "jpeg", "jfif", "png", "apng", "gif", "bmp", "tiff", "tif", "webp", "ico",
    "ppm", "pgm", "pbm", "pnm", "avif", "tga", "psd", "dds", "jp2", "qoi",
    *(("heic", "heif") if _HEIF else ()),
    *(("svg",) if _PYMUPDF else ()),
})
IMAGE_OUT = frozenset({
    "jpg", "png", "webp", "avif", "gif", "bmp", "tiff", "ico", "pdf", "ppm", "jp2", "tga", "qoi",
    *(("heic",) if _HEIF else ()),
})

_PIL_FORMAT = {"jpg": "JPEG", "jpeg": "JPEG", "tif": "TIFF", "tiff": "TIFF", "pnm": "PPM", "heic": "HEIF", "jp2": "JPEG2000"}
_NO_ALPHA = frozenset({"jpg", "jpeg", "bmp", "ppm", "pdf"})

_SVG_DANGEROUS = re.compile(
    r"<script[\s\S]*?</script\s*>|\s+on\w+\s*=\s*([\"']).*?\1|(?:xlink:)?href\s*=\s*([\"'])\s*javascript:[^\"']*\2",
    re.IGNORECASE,
)


def _open(path: Path, max_side: int | None) -> Image.Image:
    if path.suffix.lower() == ".svg":
        if not _PYMUPDF:
            raise ConversionError("SVG rendering is not available on this server.")
        svg = _SVG_DANGEROUS.sub("", path.read_text(encoding="utf-8", errors="replace"))
        with pymupdf.open(stream=svg.encode(), filetype="svg") as doc:
            page = doc[0]
            longest = max(page.rect.width, page.rect.height) or 1
            zoom = (max_side or 2048) / longest
            pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=True)
            return Image.open(io.BytesIO(pix.tobytes("png")))
    img = Image.open(path)
    if max_side and img.format == "JPEG":
        # jpeg dct scaling decodes straight to a smaller size, far cheaper than a full decode
        img.draft("RGB", (max_side, max_side))
    return img


class ImageConverter(BaseConverter):
    category = "image"

    def routes(self) -> Mapping[str, frozenset[str]]:
        return {src: IMAGE_OUT for src in IMAGE_IN}

    def convert(
        self,
        input_path: Path,
        output_path: Path,
        options: dict[str, Any],
        progress: ProgressFn = _noop,
    ) -> Path:
        ext = self.ext(output_path)
        max_side = options.get("max_side")
        progress(0.1, "decoding")
        try:
            img = _open(input_path, max_side)
        except ConversionError:
            raise
        except Exception as exc:
            raise ConversionError("This image could not be decoded.") from exc

        frames = self._frames(img, ext)
        progress(0.4, "processing")
        frames = [self._transform(f, options, ext) for f in frames]
        progress(0.7, "encoding")
        self._save(frames, output_path, ext, options)
        return output_path

    @staticmethod
    def _frames(img: Image.Image, ext: str) -> list[Image.Image]:
        n = getattr(img, "n_frames", 1)
        # multi-page tiffs map naturally to multi-page pdfs; everything else keeps the first frame
        if n > 1 and ext in ("pdf", "tiff", "gif", "webp"):
            out: list[Image.Image] = []
            budget = _FRAME_PIXEL_BUDGET
            # frames may differ in size, so the budget is charged per decoded frame
            for i in range(min(n, 300)):
                img.seek(i)
                area = img.width * img.height
                if area > Image.MAX_IMAGE_PIXELS:
                    raise ConversionError("This image is too large to process.")
                budget -= area
                if budget < 0:
                    break
                out.append(img.copy())
            if not out:
                raise ConversionError("This image is too large to process.")
            return out
        return [img]

    @staticmethod
    def _transform(img: Image.Image, opts: dict[str, Any], ext: str) -> Image.Image:
        img = ImageOps.exif_transpose(img) or img
        max_side = opts.get("max_side")
        if max_side and max(img.size) > max_side:
            img.thumbnail((max_side, max_side), Image.Resampling.LANCZOS, reducing_gap=3.0)
        if opts.get("rotate"):
            img = img.rotate(-int(opts["rotate"]), expand=True)
        if opts.get("flip") == "horizontal":
            img = ImageOps.mirror(img)
        elif opts.get("flip") == "vertical":
            img = ImageOps.flip(img)
        if opts.get("grayscale"):
            img = ImageOps.grayscale(img)

        if ext in _NO_ALPHA:
            if img.mode in ("RGBA", "LA", "PA", "P"):
                rgba = img.convert("RGBA")
                bg = Image.new("RGB", rgba.size, (255, 255, 255))
                bg.paste(rgba, mask=rgba.getchannel("A"))
                return bg
            if img.mode not in ("RGB", "L"):
                return img.convert("RGB")
        elif img.mode in ("P", "CMYK", "I;16", "I", "F", "YCbCr"):
            return img.convert("RGBA" if "transparency" in img.info or img.mode == "P" else "RGB")
        return img

    @staticmethod
    def _save(frames: list[Image.Image], out: Path, ext: str, opts: dict[str, Any]) -> None:
        fmt = _PIL_FORMAT.get(ext, ext.upper())
        raw_quality = opts.get("quality") or 85
        quality = {"high": 92, "balanced": 82, "small": 65}.get(raw_quality, raw_quality) if isinstance(raw_quality, str) else int(raw_quality)
        kw: dict[str, Any] = {}
        if not opts.get("strip_metadata", True):
            exif = frames[0].info.get("exif")
            if exif:
                kw["exif"] = exif
        match fmt:
            case "JPEG":
                kw |= {"quality": quality, "optimize": True, "progressive": True, "subsampling": "4:2:0" if quality < 90 else "4:4:4"}
            case "WEBP":
                kw |= {"quality": quality, "method": 4, "lossless": quality >= 100}
            case "AVIF":
                kw |= {"quality": quality, "speed": 7}
            case "HEIF":
                kw |= {"quality": quality}
            case "JPEG2000":
                # quality maps to a compression ratio; 100 means lossless
                kw |= {"irreversible": quality < 100, "quality_mode": "rates", "quality_layers": [max(1, round((100 - quality) / 2))]}
            case "PNG":
                kw |= {"optimize": quality < 100, "compress_level": 6}
            case "TIFF":
                kw |= {"compression": "tiff_adobe_deflate"}
            case "GIF":
                kw |= {"optimize": True, "loop": 0}
            case "ICO":
                kw |= {"sizes": [(s, s) for s in (16, 32, 48, 64, 128, 256) if s <= max(frames[0].size)] or [(16, 16)]}
            case "PDF":
                kw |= {"resolution": float(opts.get("dpi") or 150)}
        if len(frames) > 1 and fmt in ("PDF", "TIFF", "GIF", "WEBP"):
            kw |= {"save_all": True, "append_images": frames[1:]}
        frames[0].save(out, format=fmt, **kw)
