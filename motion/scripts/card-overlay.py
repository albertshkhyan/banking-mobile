#!/usr/bin/env python3
"""
Keys the chip, labels, magnetic strip, signature panel and CVV box out of the card's baked base
colour (assets/models/card/card-base-color.jpg) into two RGBA overlays, so the card body can be
tinted per finish (src/presentation/components/cards/card-finishes.ts) while the printed parts
stay in place:

  card-overlay.png         chip, strip, signature panel, CVV box: their own colours
  card-overlay-labels.png  "CARD HOLDER", "EXPIRES", "AUTHORIZED SIGNATURE", "Security code":
                           white, alpha = coverage, tinted by the material's colour

The base colour's background is a vertical gradient with no noise, the same on the front (top
half) and the back (bottom half), so the background of each row is the median of that row over
columns that hold nothing but gradient. A pixel's alpha follows its distance from that
background, and its colour is un-blended from it so light finishes get no blue fringe.

Run from the repo root:  python3 motion/scripts/card-overlay.py
Needs Pillow and numpy.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "assets/models/card/card-base-color.jpg"
OVERLAY = ROOT / "assets/models/card/card-overlay.png"
LABELS = ROOT / "assets/models/card/card-overlay-labels.png"

SIZE = 2048
HALF = SIZE // 2
# Front-face columns that hold only the gradient on every row (measured).
PLAIN_COLS = slice(544, 1678)
# Distance from the background (sum of |dr| + |dg| + |db|) below which a pixel is background and
# above which it is fully part of a feature; between the two the alpha ramps for soft edges.
KEY_LOW = 8
KEY_HIGH = 40
# Bands of each printed feature as (top row, bottom row, first column, last column) in texture
# pixels; front = rows 0-1023, back = 1024-2047.
OVERLAY_BANDS = [
    (93, 224, 0, SIZE),  # chip
    (1024, 1171, 0, SIZE),  # magnetic strip
    (1420, 1519, 0, SIZE),  # signature panel
    (1766, 1905, 480, SIZE),  # CVV box
]
LABEL_BANDS = [
    (752, 781, 0, SIZE),  # CARD HOLDER / EXPIRES
    (1351, 1374, 0, SIZE),  # AUTHORIZED SIGNATURE
    (1568, 1585, 0, SIZE),  # Not valid unless signed
    (1766, 1905, 0, 480),  # Security code, left of the CVV box
]
BAND_PAD = 6
# Files above this are downscaled to 1024² (the labels stay legible at 13 px).
MAX_BYTES = 250_000


def band_mask(bands: list[tuple[int, int, int, int]]) -> np.ndarray:
    mask = np.zeros((SIZE, SIZE), dtype=bool)
    for top, bottom, left, right in bands:
        mask[max(0, top - BAND_PAD) : min(SIZE, bottom + BAND_PAD + 1), left:right] = True
    return mask


def key(rgb: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Alpha (SIZE×SIZE, 0..1) and un-blended foreground colour (SIZE×SIZE×3, 0..255)."""
    front = rgb[:HALF]
    bg = np.median(front[:, PLAIN_COLS], axis=1)  # HALF×3
    bg = np.concatenate([bg, bg])[:, None, :]  # SIZE×1×3, the back shares the gradient
    distance = np.abs(rgb - bg).sum(axis=2)
    alpha = np.clip((distance - KEY_LOW) / (KEY_HIGH - KEY_LOW), 0.0, 1.0)
    alpha[SIZE - 1] = 0.0  # one-row edge artefact
    safe = np.maximum(alpha, 1e-6)[..., None]
    foreground = np.clip((rgb - (1.0 - alpha)[..., None] * bg) / safe, 0, 255)
    foreground[alpha == 0] = 0
    return alpha, foreground


def save(path: Path, rgba: np.ndarray) -> None:
    image = Image.fromarray(rgba.astype(np.uint8), "RGBA")
    image.save(path, optimize=True)
    if path.stat().st_size > MAX_BYTES:
        image.resize((SIZE // 2, SIZE // 2), Image.LANCZOS).save(path, optimize=True)
    covered = int((rgba[..., 3] > 0).sum())
    print(f"{path.relative_to(ROOT)}: {Image.open(path).size[0]}², {path.stat().st_size:,} bytes, {covered:,} px covered")


def main() -> int:
    if not SOURCE.exists():
        print(f"missing {SOURCE}", file=sys.stderr)
        return 1
    rgb = np.asarray(Image.open(SOURCE).convert("RGB"), dtype=np.float64)
    if rgb.shape[:2] != (SIZE, SIZE):
        print(f"expected a {SIZE}² texture, got {rgb.shape[1]}×{rgb.shape[0]}", file=sys.stderr)
        return 1
    alpha, foreground = key(rgb)

    overlay = np.zeros((SIZE, SIZE, 4))
    in_band = band_mask(OVERLAY_BANDS)
    overlay[..., :3] = foreground
    overlay[..., 3] = alpha * 255 * in_band
    save(OVERLAY, overlay)

    labels = np.zeros((SIZE, SIZE, 4))
    in_band = band_mask(LABEL_BANDS)
    labels[..., :3] = 255
    labels[..., 3] = alpha * 255 * in_band
    save(LABELS, labels)
    return 0


if __name__ == "__main__":
    sys.exit(main())
