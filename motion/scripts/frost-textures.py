#!/usr/bin/env python3
"""
Generates the textures behind the card's freeze animation (see
src/presentation/components/cards/card-3d/card-frost-material.ts).

AssetSeeker found no ice or frost surface texture that is free for commercial use and has the
data the shader needs (Poly Haven has snow and winter HDRIs only; Openverse offers Flickr photos
under BY/BY-SA/BY-ND, none seamless). Its generation brief asked for a channel-packed atlas plus
particle sprites, which this script draws procedurally, so the result is ours and reproducible:

assets/models/card/card-frost.png  (RGB, 1536 x 994, the card face's aspect)
  R  frost crystals: fern-like dendrites that branch at 60 degrees (ice is hexagonal), grown in
     from the card's edges, over a fine rime of tiny six-armed crystals
  G  arrival time: when the frost reaches each point (0 at the edges, ~0.9 at the last spot), so
     the shader can grow the ice along the ferns and fill in between them
  B  crack lines: fractures radiating from CRACK_ORIGINS, with a soft halo for the refraction

assets/models/card/card-frost-particles.png  (RGB, 256 x 256)
  R  a cold-mist puff,  G  a four-point glint,  B  a small six-armed ice crystal

RGB, not RGBA: browsers drop the colour of fully transparent pixels when decoding, which would
erase data channels. The shader reads every channel as a mask.

Run: python3 motion/scripts/frost-textures.py [--preview]
Needs numpy, scipy and Pillow. Deterministic (fixed seed).
"""
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "assets/models/card"
PREVIEW_DIR = ROOT / "motion/frost/lookdev"
# RGBA overlays for the 2D design storyboard (motion/card-freeze, PROJECTS['card-freeze']).
DESIGN_DIR = ROOT / "motion/frost/source"
DESIGN_SIZE = (684, 442)  # the app's 342 x 221 dp card at 2x

W, H = 1536, 994          # card face: 1.903 x 1.232 model units (card-layout.ts)
SS = 2                    # supersampling for anti-aliased strokes
CORNER = 57               # corner radius in pixels (ID-1 card: 3.18 mm of 85.6 mm)
# Where the ice breaks first, as fractions of the face (x right, y down). Mirrored in
# card-frost-material.ts (CRACK_ORIGINS): the shader spreads the cracks out from these points.
CRACK_ORIGINS = [(0.64, 0.40), (0.27, 0.70)]

rng = np.random.default_rng(20261212)


# ─── helpers ────────────────────────────────────────────────────────────────────────────────

def rounded_rect_distance(w, h, r):
    """Distance (px) from each pixel to the outline of a rounded rectangle, inside positive."""
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    qx = np.abs(x - (w - 1) / 2) - ((w - 1) / 2 - r)
    qy = np.abs(y - (h - 1) / 2) - ((h - 1) / 2 - r)
    outside = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0))
    inside = np.minimum(np.maximum(qx, qy), 0)
    return -(outside + inside - r)


def value_noise(w, h, cell, seed):
    """Smooth value noise in [0, 1]: random lattice, bicubic upscaling."""
    g = np.random.default_rng(seed)
    gw, gh = int(math.ceil(w / cell)) + 3, int(math.ceil(h / cell)) + 3
    grid = g.random((gh, gw)).astype(np.float32)
    img = Image.fromarray((grid * 255).astype(np.uint8), "L").resize((gw * cell, gh * cell), Image.BICUBIC)
    return np.asarray(img, np.float32)[cell:cell + h, cell:cell + w] / 255.0


def fbm(w, h, cell, octaves, seed, gain=0.5):
    total, amp, norm = np.zeros((h, w), np.float32), 1.0, 0.0
    for o in range(octaves):
        total += amp * value_noise(w, h, max(2, cell >> o), seed + o * 17)
        norm += amp
        amp *= gain
    return total / norm


def normalize(a):
    lo, hi = float(a.min()), float(a.max())
    return (a - lo) / (hi - lo + 1e-9)


def to_u8(a):
    return (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)


# ─── frost ferns (R) and their arrival time (G) ───────────────────────────────────────────

class Strokes:
    """Line segments with a width and the time the frost reaches them."""

    def __init__(self):
        self.items = []  # (x0, y0, x1, y1, width, time)

    def add(self, x0, y0, x1, y1, width, t):
        self.items.append((x0, y0, x1, y1, width, t))


def grow_branch(strokes, x, y, angle, length, width, t0, depth, speed):
    """
    A dendrite: a slightly wandering stem with side branches at +-60 degrees, alternating, whose
    length shrinks towards the tip. `t0` is when the frost reaches the stem's root; it advances
    with distance at `speed` (time units per pixel), slower for thinner branches.
    """
    step = 3.0
    travelled = 0.0
    side = 1 if rng.random() < 0.5 else -1
    next_side = rng.uniform(5, 11)
    wobble = 0.0
    while travelled < length:
        wobble = 0.82 * wobble + rng.normal(0, 0.05)
        angle += wobble * 0.35
        nx, ny = x + math.cos(angle) * step, y + math.sin(angle) * step
        if not (-4 <= nx <= W + 4 and -4 <= ny <= H + 4):
            break
        frac = travelled / length
        w = width * (1 - 0.65 * frac)
        strokes.add(x, y, nx, ny, w, t0 + travelled * speed)
        x, y = nx, ny
        travelled += step
        if depth < 2 and travelled >= next_side:
            remaining = length - travelled
            side_len = remaining * rng.uniform(0.28, 0.46) * (0.75 if depth else 1.0)
            if side_len > 6:
                grow_branch(
                    strokes, x, y, angle + side * math.radians(60 + rng.normal(0, 4)),
                    side_len, w * 0.62, t0 + travelled * speed, depth + 1, speed * 1.25,
                )
            side = -side
            next_side = travelled + rng.uniform(4, 9) * (1 + depth)
    return strokes


def edge_seeds(count):
    """Points around the card's outline, each with the inward direction."""
    seeds = []
    perimeter = 2 * (W + H)
    for i in range(count):
        p = (i + rng.uniform(0.2, 0.8)) / count * perimeter
        if p < W:
            x, y, a = p, 0.0, math.pi / 2
        elif p < W + H:
            x, y, a = float(W), p - W, math.pi
        elif p < 2 * W + H:
            x, y, a = 2 * W + H - p, float(H), -math.pi / 2
        else:
            x, y, a = 0.0, perimeter - p, 0.0
        seeds.append((x, y, a + rng.normal(0, 0.45)))
    return seeds


def draw_strokes(strokes, value_of):
    """Rasterizes strokes at SS x into a float image; later strokes overwrite earlier ones."""
    img = Image.new("F", (W * SS, H * SS), 0.0)
    d = ImageDraw.Draw(img)
    for x0, y0, x1, y1, w, t in strokes:
        d.line((x0 * SS, y0 * SS, x1 * SS, y1 * SS), fill=float(value_of(t, w)), width=max(1, int(round(w * SS))))
    return np.asarray(img, np.float32)


def downsample(a):
    return a.reshape(H, SS, W, SS).mean(axis=(1, 3))


def build_frost():
    strokes = Strokes()
    # Long ferns from the edges, a second ring of shorter ones staggered in time, and a few that
    # nucleate on the face itself (late, like frost forming on a speck).
    for x, y, a in edge_seeds(46):
        grow_branch(strokes, x, y, a, rng.uniform(170, 430), rng.uniform(1.6, 2.4), rng.uniform(0, 0.06), 0, 0.0016)
    for x, y, a in edge_seeds(70):
        grow_branch(strokes, x, y, a, rng.uniform(60, 190), rng.uniform(1.0, 1.6), rng.uniform(0.04, 0.16), 0, 0.0019)
    for _ in range(14):
        x, y = rng.uniform(0.15, 0.85) * W, rng.uniform(0.2, 0.8) * H
        for k in range(6):  # a six-armed nucleus
            grow_branch(strokes, x, y, k * math.pi / 3 + rng.normal(0, 0.08), rng.uniform(30, 80), 1.0, rng.uniform(0.45, 0.6), 1, 0.002)

    items = strokes.items
    # Ferns: brighter where thicker. Arrival: draw latest first so the earliest time wins.
    ferns = downsample(draw_strokes(items, lambda t, w: min(1.0, 0.45 + 0.3 * w)))
    by_time = sorted(items, key=lambda s: -s[5])
    times_ss = draw_strokes(by_time, lambda t, w: t + 1e-3)  # 0 = no stroke
    has = times_ss > 0
    # Fill between strokes: the frost reaches a point from the nearest stroke, a little later.
    dist, (iy, ix) = ndimage.distance_transform_edt(~has, return_indices=True)
    from_strokes = times_ss[iy, ix] + dist / SS * 0.0024
    from_strokes = downsample(from_strokes)

    edge = rounded_rect_distance(W, H, CORNER)
    jitter = fbm(W, H, 192, 4, 7)
    from_edges = (np.clip(edge, 0, None) / (H / 2)) ** 0.85 * 0.95 + (jitter - 0.5) * 0.34
    arrival = np.minimum(from_strokes, from_edges)
    # Soften the seams where fronts from different strokes meet (they would show as hard
    # polygons), but keep a little of the sharp field so the ice still runs along the ferns.
    arrival = 0.55 * ndimage.gaussian_filter(arrival, 9) + 0.45 * ndimage.gaussian_filter(arrival, 1.5)
    arrival = np.clip(arrival, 0, None)
    arrival = arrival / np.percentile(arrival, 99.8) * 0.9  # the last spot freezes at ~0.9

    # Rime: tiny six-armed crystals and a fine grain, denser towards the edges.
    rime_img = Image.new("L", (W * SS, H * SS), 0)
    d = ImageDraw.Draw(rime_img)
    for _ in range(2600):
        x, y = rng.uniform(0, W), rng.uniform(0, H)
        ed = edge[int(min(y, H - 1)), int(min(x, W - 1))]
        if rng.random() > 0.25 + 0.75 * math.exp(-ed / 160):
            continue
        r = rng.uniform(2.5, 7.5)
        a0 = rng.uniform(0, math.pi / 3)
        level = int(rng.uniform(110, 230))
        for k in range(3):
            a = a0 + k * math.pi / 3
            dx, dy = math.cos(a) * r, math.sin(a) * r
            d.line(((x - dx) * SS, (y - dy) * SS, (x + dx) * SS, (y + dy) * SS), fill=level, width=SS)
    rime = downsample(np.asarray(rime_img, np.float32) / 255.0)
    grain = fbm(W, H, 6, 3, 11)
    grain = np.clip((grain - 0.45) * 2.2, 0, 1) ** 1.6
    edge_weight = np.exp(-np.clip(edge, 0, None) / 220)
    crystals = np.clip(ferns * 0.95 + rime * 0.75 + grain * (0.18 + 0.35 * edge_weight), 0, 1)
    # A soft bloom around the ferns: real frost is a haze with sharper crystals in it.
    bloom = ndimage.gaussian_filter(ferns, 3.0)
    crystals = np.clip(crystals + bloom * 0.45, 0, 1)
    return crystals, arrival


# ─── cracks (B) ─────────────────────────────────────────────────────────────────────────────

def build_cracks():
    strokes = []  # (x0, y0, x1, y1, width)

    def crack(x, y, angle, length, width, depth):
        # Ice breaks in nearly straight runs with sharp kinks, and forks rarely.
        travelled = 0.0
        heading = angle
        while travelled < length and 0 <= x <= W and 0 <= y <= H:
            seg = rng.uniform(14, 46)
            heading = angle + rng.normal(0, 0.22)
            nx, ny = x + math.cos(heading) * seg, y + math.sin(heading) * seg
            strokes.append((x, y, nx, ny, width * (1 - 0.55 * travelled / length)))
            x, y = nx, ny
            travelled += seg
            if depth < 1 and rng.random() < 0.16:
                fork = angle + rng.choice([-1, 1]) * rng.uniform(0.45, 0.8)
                crack(x, y, fork, (length - travelled) * rng.uniform(0.3, 0.55), width * 0.7, depth + 1)

    for i, (fx, fy) in enumerate(CRACK_ORIGINS):
        ox, oy = fx * W, fy * H
        arms = 7 if i == 0 else 5
        for k in range(arms):
            a = k * 2 * math.pi / arms + rng.normal(0, 0.25)
            crack(ox, oy, a, rng.uniform(220, 620) * (1 if i == 0 else 0.65), rng.uniform(1.3, 1.9), 0)
        # Concentric breaks between the arms, like a stone through window ice.
        for ring in (rng.uniform(34, 52), rng.uniform(90, 130)):
            a = rng.uniform(0, 2 * math.pi)
            end = a + 2 * math.pi
            while a < end:
                span = rng.uniform(0.3, 0.7)
                # Straight chords between the arms, not arcs: the ring is a polygon of breaks.
                p = (ox + math.cos(a) * ring * rng.uniform(0.9, 1.1), oy + math.sin(a) * ring * rng.uniform(0.9, 1.1))
                q = (ox + math.cos(a + span) * ring * rng.uniform(0.9, 1.1), oy + math.sin(a + span) * ring * rng.uniform(0.9, 1.1))
                strokes.append((p[0], p[1], q[0], q[1], 1.0))
                a += span + rng.uniform(0.25, 0.8)

    img = Image.new("L", (W * SS, H * SS), 0)
    d = ImageDraw.Draw(img)
    for x0, y0, x1, y1, w in strokes:
        d.line((x0 * SS, y0 * SS, x1 * SS, y1 * SS), fill=255, width=max(1, int(round(w * SS))))
    lines = downsample(np.asarray(img, np.float32) / 255.0)
    halo = ndimage.gaussian_filter(lines, 2.2)
    return np.clip(lines + halo * 0.5, 0, 1)


# ─── particle sprites ───────────────────────────────────────────────────────────────────────

def build_particles(size=256):
    y, x = (np.mgrid[0:size, 0:size].astype(np.float32) + 0.5) / size * 2 - 1
    r = np.hypot(x, y)

    # Mist: a soft, lumpy puff that fades to nothing well inside the square.
    lumps = fbm(size, size, 64, 4, 31)
    mist = np.clip(1 - r / 0.95, 0, 1) ** 1.8 * (0.55 + 0.75 * lumps)
    mist = normalize(ndimage.gaussian_filter(mist, 3)) * np.clip(1 - r, 0, 1) ** 0.6

    # Glint: a four-point star with a bright core.
    core = np.exp(-(r / 0.09) ** 2)
    rays = np.exp(-(np.abs(y) / 0.018) ** 2) * np.exp(-np.abs(x) / 0.38) + np.exp(-(np.abs(x) / 0.018) ** 2) * np.exp(-np.abs(y) / 0.38)
    xd, yd = (x + y) / math.sqrt(2), (x - y) / math.sqrt(2)
    diag = np.exp(-(np.abs(yd) / 0.014) ** 2) * np.exp(-np.abs(xd) / 0.16) + np.exp(-(np.abs(xd) / 0.014) ** 2) * np.exp(-np.abs(yd) / 0.16)
    glint = np.clip(core + rays * 0.9 + diag * 0.35 + np.exp(-(r / 0.3) ** 2) * 0.12, 0, 1)

    # Crystal: six arms with side barbs.
    img = Image.new("L", (size * 2, size * 2), 0)
    d = ImageDraw.Draw(img)
    c = size
    for k in range(6):
        a = k * math.pi / 3 + math.pi / 6
        ex, ey = c + math.cos(a) * size * 0.8, c + math.sin(a) * size * 0.8
        d.line((c, c, ex, ey), fill=255, width=10)
        for t in (0.35, 0.55, 0.72):
            bx, by = c + math.cos(a) * size * 0.8 * t, c + math.sin(a) * size * 0.8 * t
            for s in (-1, 1):
                ba = a + s * math.pi / 3
                ln = size * 0.22 * (1 - t * 0.7)
                d.line((bx, by, bx + math.cos(ba) * ln, by + math.sin(ba) * ln), fill=230, width=7)
    flake = np.asarray(img.resize((size, size), Image.LANCZOS), np.float32) / 255.0
    flake = np.clip(flake + ndimage.gaussian_filter(flake, 4) * 0.5, 0, 1)

    return np.dstack([to_u8(mist), to_u8(glint), to_u8(flake)])


# ─── main ───────────────────────────────────────────────────────────────────────────────────

def main():
    crystals, arrival = build_frost()
    cracks = build_cracks()
    atlas = np.dstack([to_u8(crystals), to_u8(arrival), to_u8(cracks)])
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    Image.fromarray(atlas, "RGB").save(OUT_DIR / "card-frost.png", optimize=True)
    Image.fromarray(build_particles(), "RGB").save(OUT_DIR / "card-frost-particles.png", optimize=True)
    print("wrote", OUT_DIR / "card-frost.png", OUT_DIR / "card-frost-particles.png")

    # Design overlays: the frozen look (ice film + crystals, as the shader composes it at full
    # coverage) and the crack lines, white-blue on transparent.
    DESIGN_DIR.mkdir(parents=True, exist_ok=True)
    edge = rounded_rect_distance(W, H, CORNER)
    rim = np.exp(-np.clip(edge, 0, None) / (0.16 / 1.232 * H))
    alpha = np.clip(0.15 + 0.22 * rim + crystals * (0.3 + 0.5 * rim), 0, 0.9) * (edge > 0)
    ice = np.dstack([to_u8(np.full_like(alpha, 0.86)), to_u8(np.full_like(alpha, 0.93)), np.full(alpha.shape, 255, np.uint8), to_u8(alpha)])
    Image.fromarray(ice, "RGBA").resize(DESIGN_SIZE, Image.LANCZOS).save(DESIGN_DIR / "frost-overlay.png")
    white = np.full(cracks.shape, 255, np.uint8)
    Image.fromarray(np.dstack([white, white, white, to_u8(cracks * 0.9)]), "RGBA").resize(DESIGN_SIZE, Image.LANCZOS).save(DESIGN_DIR / "cracks-overlay.png")
    print("design overlays in", DESIGN_DIR)

    if "--preview" in sys.argv:
        PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
        for i, name in enumerate(("crystals", "arrival", "cracks")):
            Image.fromarray(atlas[..., i], "L").save(PREVIEW_DIR / f"atlas-{name}.png")
        # The freeze front at a few moments, as the shader computes it.
        frames = []
        for f in (0.15, 0.35, 0.6, 1.0):
            cover = np.clip((f * 1.08 - arrival) / 0.06 + 1, 0, 1)
            frames.append(to_u8(cover * (0.25 + 0.75 * crystals)))
        Image.fromarray(np.vstack(frames), "L").save(PREVIEW_DIR / "freeze-steps.png")
        print("previews in", PREVIEW_DIR)


if __name__ == "__main__":
    main()
