"""Generate the Astartes II app icons (512, 192, 180 px) with Pillow."""

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "icons"
OUT.mkdir(parents=True, exist_ok=True)

SIZE = 512
GOLD = (176, 138, 72, 255)
GOLD_LIGHT = (214, 178, 112, 255)
GOLD_DARK = (92, 70, 36, 255)
BONE = (222, 208, 180, 255)
DARK = (8, 9, 12, 255)

FONT_BOLD = "/System/Library/Fonts/Supplemental/Georgia Bold.ttf"
FONT_SERIF = "/System/Library/Fonts/Supplemental/Georgia.ttf"


def radial_background(size: int) -> Image.Image:
    yy, xx = np.mgrid[0:size, 0:size]
    cx = cy = size / 2
    r = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / (size * 0.72)
    r = np.clip(r, 0, 1)
    inner = np.array([18, 21, 27], dtype=np.float32)
    outer = np.array([4, 5, 7], dtype=np.float32)
    rgb = inner[None, None, :] * (1 - r[..., None]) + outer[None, None, :] * r[..., None]
    # Subtle warm glow behind the skull.
    glow = np.exp(-(((xx - cx) ** 2 + (yy - cy * 0.82) ** 2) / (size * 0.26) ** 2))
    rgb += glow[..., None] * np.array([34, 22, 10], dtype=np.float32)
    rgb = np.clip(rgb, 0, 255).astype(np.uint8)
    alpha = np.full((size, size), 255, dtype=np.uint8)
    return Image.fromarray(np.dstack([rgb, alpha]), "RGBA")


def wing(draw: ImageDraw.ImageDraw, side: int) -> None:
    cx, cy = 256, 214
    # Three layered feathers, from the shoulder outward.
    feathers = [
        ((cx + side * 6, cy - 4), (cx + side * 94, cy - 54), (cx + side * 118, cy - 10), (cx + side * 46, cy + 16)),
        ((cx + side * 4, cy + 10), (cx + side * 86, cy - 18), (cx + side * 108, cy + 28), (cx + side * 38, cy + 38)),
        ((cx + side * 0, cy + 24), (cx + side * 70, cy + 20), (cx + side * 86, cy + 56), (cx + side * 28, cy + 54)),
    ]
    for i, pts in enumerate(feathers):
        draw.polygon(pts, fill=GOLD_LIGHT if i == 0 else GOLD, outline=GOLD_DARK)
    # Feather separations.
    draw.line([(cx + side * 26, cy - 2), (cx + side * 88, cy - 36)], fill=GOLD_DARK, width=3)
    draw.line([(cx + side * 22, cy + 18), (cx + side * 80, cy - 2)], fill=GOLD_DARK, width=3)
    draw.line([(cx + side * 16, cy + 34), (cx + side * 64, cy + 34)], fill=GOLD_DARK, width=3)


def skull(draw: ImageDraw.ImageDraw) -> None:
    # Cranium.
    draw.ellipse([204, 146, 308, 262], fill=BONE, outline=GOLD_DARK, width=3)
    # Cheekbones / jaw.
    draw.rounded_rectangle([226, 236, 286, 302], radius=14, fill=BONE, outline=GOLD_DARK, width=3)
    # Eye sockets.
    draw.ellipse([224, 194, 250, 226], fill=DARK)
    draw.ellipse([262, 194, 288, 226], fill=DARK)
    # Nasal cavity.
    draw.polygon([(256, 222), (244, 252), (268, 252)], fill=DARK)
    # Mouth and teeth.
    draw.rectangle([238, 268, 274, 280], fill=DARK)
    for x in range(242, 274, 8):
        draw.line([(x, 268), (x, 282)], fill=BONE, width=2)
    # Brow ridge.
    draw.line([(220, 188), (292, 188)], fill=GOLD_DARK, width=4)
    # Forehead laurel / crown.
    draw.arc([214, 132, 298, 186], 200, 340, fill=GOLD, width=5)
    for angle_x, angle_y in [(230, 140), (256, 132), (282, 140)]:
        draw.polygon([(angle_x, angle_y), (angle_x - 5, angle_y - 14), (angle_x + 5, angle_y - 14)], fill=GOLD)


def make_icon(size: int) -> Image.Image:
    base = radial_background(SIZE)
    draw = ImageDraw.Draw(base)

    # Double gold frame.
    draw.rounded_rectangle([26, 26, 486, 486], radius=58, outline=GOLD, width=7)
    draw.rounded_rectangle([44, 44, 468, 468], radius=42, outline=GOLD_DARK, width=2)

    wing(draw, -1)
    wing(draw, 1)
    skull(draw)

    # Title.
    title_font = ImageFont.truetype(FONT_BOLD, 46)
    subtitle_font = ImageFont.truetype(FONT_SERIF, 19)
    title = "ASTARTES II"
    sub = "RETRIBUTORS"
    tw = draw.textlength(title, font=title_font)
    draw.text(((SIZE - tw) / 2, 372), title, font=title_font, fill=BONE, stroke_width=1, stroke_fill=GOLD_DARK)
    sw = draw.textlength(sub, font=subtitle_font)
    draw.text(((SIZE - sw) / 2, 432), sub, font=subtitle_font, fill=GOLD_LIGHT)

    return base.resize((size, size), Image.LANCZOS)


for px in (512, 192, 180):
    icon = make_icon(px)
    path = OUT / f"icon-{px}.png"
    icon.save(path, "PNG")
    print(f"Wrote {path} ({px}x{px})")
