#!/usr/bin/env python3
"""
Builds the README's hero banner (assets/demo/banner.png, 1600x720): the title, tagline, three
chips and the stack line on the app's navy-to-teal gradient, with three phones on the right.

  home.png   Home at rest                          left phone
  grip.png   the hand gripping the dashboard       centre phone, in front
  cards.png  the Cards tab with the 3D card        right phone

The screens are full-size iOS Simulator frames (iPhone 17 Pro, 1206x2622) in
assets/demo/banner-frames/. To change one, replace its file with a frame of the same size, either
`xcrun simctl io booted screenshot` or a frame cut from `xcrun simctl io booted recordVideo` with
ffmpeg, and rerun. grip.png is the firm-grip pose (motion/hand-pull/preview/07-firm-grip-f15.png),
where the sleeve, cuff, fist and the folds in the dashboard all show.

Run from anywhere:  python3 motion/scripts/readme-banner.py [OUT]
OUT defaults to assets/demo/banner.png. Needs Pillow and macOS (Helvetica Neue, a system font).
"""
from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
FRAMES = ROOT / "assets/demo/banner-frames"
OUT = ROOT / "assets/demo/banner.png"
FONT = "/System/Library/Fonts/HelveticaNeue.ttc"  # index 0 regular, 1 bold

W, H = 1600, 720
NAVY, TEAL = (0x14, 0x2E, 0x6E), (0x08, 0x91, 0xB2)  # the app's header gradient

TITLE = "Banking Mobile"
TAGLINE = ["A React Native banking app with a", "real 3D card and a dashboard", "pulled into place by hand."]
CHIPS = ["3D card · three.js", "Motion made in Blender", "Clean Architecture"]
STACK = "Expo SDK 54  ·  React Native 0.81  ·  iOS · Android · Web"


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def background() -> Image.Image:
    """Diagonal navy-to-teal gradient with two soft light blobs."""
    bg = Image.new("RGB", (W, H))
    px = bg.load()
    for y in range(H):
        for x in range(W):
            t = min(1, max(0, (x * 0.55 + y * 0.9) / (W * 0.55 + H * 0.9)))
            px[x, y] = lerp(NAVY, TEAL, t)
    bg = bg.convert("RGBA")
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    g = ImageDraw.Draw(glow)
    g.ellipse((900, -260, 1700, 520), fill=(255, 255, 255, 38))
    g.ellipse((-300, 420, 500, 1100), fill=(255, 255, 255, 22))
    return Image.alpha_composite(bg, glow.filter(ImageFilter.GaussianBlur(120)))


def phone(name: str, h: int) -> Image.Image:
    """A screen scaled to height h, with rounded corners and a 10 px dark bezel."""
    im = Image.open(FRAMES / f"{name}.png").convert("RGB")
    w = int(h * im.width / im.height)
    im = im.resize((w, h), Image.LANCZOS)
    r = int(w * 0.13)
    bez = 10
    out = Image.new("RGBA", (w + 2 * bez, h + 2 * bez), (0, 0, 0, 0))
    ImageDraw.Draw(out).rounded_rectangle((0, 0, w + 2 * bez - 1, h + 2 * bez - 1), radius=r + bez, fill=(12, 18, 32, 255))
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), radius=r, fill=255)
    out.paste(im, (bez, bez), mask)
    return out


def place(bg: Image.Image, ph: Image.Image, x: int, y: int) -> Image.Image:
    """Composite a phone at (x, y) over a soft drop shadow."""
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    alpha = ph.split()[3].point(lambda v: int(v * 0.45))
    blk = Image.new("RGBA", ph.size, (0, 10, 30, 255))
    blk.putalpha(alpha)
    shadow.paste(blk, (x + 14, y + 30), blk)
    bg = Image.alpha_composite(bg, shadow.filter(ImageFilter.GaussianBlur(26)))
    bg.alpha_composite(ph, (x, y))
    return bg


def main() -> None:
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else OUT
    if not Path(FONT).exists():
        sys.exit(f"{FONT} not found: the banner uses Helvetica Neue, which ships with macOS.")

    bg = background()
    # Side phones first, the centre phone last so it sits in front of both.
    bg = place(bg, phone("home", 540), 792, 120)
    bg = place(bg, phone("cards", 540), 1322, 120)
    bg = place(bg, phone("grip", 620), 1042, 50)

    title = ImageFont.truetype(FONT, 84, index=1)
    sub = ImageFont.truetype(FONT, 32, index=0)
    chip = ImageFont.truetype(FONT, 21, index=1)
    small = ImageFont.truetype(FONT, 24, index=0)
    x = 90
    d = ImageDraw.Draw(bg)
    d.text((x, 150), TITLE, font=title, fill="white")
    for i, line in enumerate(TAGLINE):
        d.text((x, 270 + i * 44), line, font=sub, fill=(225, 238, 255))

    # Chips go on their own layer so the translucent fill blends instead of replacing.
    cy = 440
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    for label in CHIPS:
        tw = d.textlength(label, font=chip)
        od.rounded_rectangle((x, cy, x + tw + 40, cy + 46), radius=23, fill=(255, 255, 255, 34), outline=(255, 255, 255, 120), width=2)
        od.text((x + 20, cy + 11), label, font=chip, fill=(255, 255, 255, 255))
        cy += 60
    bg = Image.alpha_composite(bg, ov)

    ImageDraw.Draw(bg).text((x, H - 70), STACK, font=small, fill=(200, 222, 250))
    bg.convert("RGB").save(out, optimize=True)
    print(f"wrote {out.relative_to(ROOT) if out.is_relative_to(ROOT) else out}")


if __name__ == "__main__":
    main()
