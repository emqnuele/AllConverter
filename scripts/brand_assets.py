"""Renders the icons and the social preview image into frontend/public.

Run with: uv run python scripts/brand_assets.py
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "frontend" / "public"
FONT = ROOT / "frontend" / "node_modules" / "@fontsource-variable" / "outfit" / "files" / "outfit-latin-wght-normal.woff2"

CANVAS = (247, 248, 250)
SURFACE = (255, 255, 255)
SUNKEN = (241, 243, 246)
LINE = (228, 231, 236)
INK = (18, 22, 32)
MUTE = (107, 114, 128)
ACCENT = (14, 124, 143)
ACCENT_SOFT = (227, 243, 246)

SS = 3  # supersampling factor; pillow shapes are not antialiased


def font(size: float, weight: int) -> ImageFont.FreeTypeFont:
    f = ImageFont.truetype(str(FONT), round(size * SS))
    f.set_variation_by_axes([weight])
    return f


def s(v: float) -> int:
    return round(v * SS)


def logo(draw: ImageDraw.ImageDraw, x: float, y: float, size: float) -> None:
    u = size / 26
    draw.rounded_rectangle(
        (s(x + 1.5 * u), s(y + 1.5 * u), s(x + 14.5 * u), s(y + 14.5 * u)),
        radius=s(3.5 * u),
        outline=ACCENT,
        width=max(1, s(1.5 * u)),
    )
    draw.rounded_rectangle((s(x + 11.5 * u), s(y + 11.5 * u), s(x + 24.5 * u), s(y + 24.5 * u)), radius=s(3.5 * u), fill=ACCENT)


def finish(img: Image.Image, w: int, h: int, path: Path) -> None:
    img.resize((w, h), Image.LANCZOS).save(path, optimize=True)
    print("wrote", path.relative_to(ROOT))


def icon(px: int, path: Path, *, inset: float) -> None:
    img = Image.new("RGB", (s(px), s(px)), SURFACE)
    d = ImageDraw.Draw(img)
    size = px * (1 - 2 * inset)
    logo(d, px * inset, px * inset, size)
    finish(img, px, px, path)


def text(d: ImageDraw.ImageDraw, xy: tuple[float, float], value: str, f: ImageFont.FreeTypeFont, fill, tracking: float = 0) -> float:
    """Draws with manual tracking, since pillow has no letter-spacing; returns the end x."""
    x, y = xy
    for ch in value:
        d.text((s(x), s(y)), ch, font=f, fill=fill)
        x += f.getlength(ch) / SS + tracking
    return x


def og() -> None:
    W, H = 1200, 630
    img = Image.new("RGB", (s(W), s(H)), CANVAS)
    d = ImageDraw.Draw(img)

    logo(d, 80, 72, 44)
    text(d, (138, 76), "allconverter", font(28, 600), INK, -0.3)

    title = font(92, 600)
    text(d, (76, 196), "Convert anything", title, INK, -3.2)
    sub = font(30, 400)
    text(d, (80, 330), "Images, video, audio, PDF and Word files,", sub, MUTE)
    text(d, (80, 372), "converted right in your browser.", sub, MUTE)

    # the product itself: one file row, mid-conversion, as it appears in the app
    cx, cy, cw, ch = 80, 462, 1040, 100
    d.rounded_rectangle((s(cx), s(cy + 6), s(cx + cw), s(cy + ch + 6)), radius=s(26), fill=(236, 238, 242))
    d.rounded_rectangle((s(cx), s(cy), s(cx + cw), s(cy + ch)), radius=s(26), fill=SURFACE, outline=LINE, width=s(1.5))
    d.rounded_rectangle((s(cx + 10), s(cy + 10), s(cx + 10 + 640), s(cy + ch - 10)), radius=s(18), fill=ACCENT_SOFT)
    d.rounded_rectangle((s(cx + 24), s(cy + 24), s(cx + 76), s(cy + 76)), radius=s(12), fill=SUNKEN, outline=LINE, width=s(1))
    for i, w in enumerate((26, 20, 24)):
        d.rounded_rectangle((s(cx + 37), s(cy + 38 + i * 9), s(cx + 37 + w), s(cy + 42 + i * 9)), radius=s(2), fill=(200, 205, 213))
    text(d, (cx + 96, cy + 22), "holiday.heic", font(26, 500), INK)
    text(d, (cx + 96, cy + 56), "64%  encoding", font(20, 500), ACCENT)
    tag_x = cx + 260
    d.rounded_rectangle((s(tag_x), s(cy + 56), s(tag_x + 112), s(cy + 82)), radius=s(7), fill=SURFACE)
    text(d, (tag_x + 12, cy + 58), "On device", font(18, 500), ACCENT)
    bx = cx + cw - 152
    d.rounded_rectangle((s(bx), s(cy + 30), s(bx + 120), s(cy + 72)), radius=s(10), fill=SURFACE, outline=LINE, width=s(1.5))
    text(d, (bx + 18, cy + 36), ".jpg", font(24, 600), INK)

    finish(img, W, H, PUBLIC / "og-image.png")


def main() -> None:
    icon(180, PUBLIC / "apple-touch-icon.png", inset=0.2)
    icon(192, PUBLIC / "icon-192.png", inset=0.16)
    icon(512, PUBLIC / "icon-512.png", inset=0.16)
    # maskable icons are cropped to a circle by some launchers, so the mark stays inside the safe zone
    icon(512, PUBLIC / "icon-maskable-512.png", inset=0.26)
    og()


if __name__ == "__main__":
    main()
