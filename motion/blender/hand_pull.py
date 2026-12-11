"""Hand-pull entrance for the Home dashboard, built, simulated and rendered in Blender.

A stylized hand comes out of the top opening (the Dynamic Island, or the top of the app's content),
grips the dashboard's surface, pulls it up and lets go. The surface is a cloth patch pinned at its
edges and at an elliptical patch under the fingers. A hook carries that patch with the hand: it is
squeezed towards the palm as the fingers close (so the fabric bunches into the fist) and rises with
the pull, so the folds start at the fingers and stretch towards the opening. At release the hook's
strength eases to zero, the patch springs back to rest and the folds relax.

Everything is reproducible from this file. Run headless, with factory settings so the user's own
Blender setup is never touched:

  B=/Applications/Blender.app/Contents/MacOS/Blender
  $B --background --factory-startup --python-exit-code 1 --python motion/blender/hand_pull.py -- build
  ... -- preview     the 11 key poses, beauty only, quick (motion/hand-pull/preview/)
  ... -- lookdev     the comparison tiles before a full render: three looks, three views, close-ups
  ... -- sheet SCREENSHOT [V1_RENDERS]
                     the six comparison sheets in motion/hand-pull/lookdev/, composited over a
                     screenshot of Home at rest (and v1's renders, for the before/after sheet)
  ... -- render      the three passes for every frame (motion/hand-pull/renders/)
  ... -- render 9,15,22   the same, for a few frames only
  ... -- pack        runtime atlases (assets/motion/hand-pull/*.webp) and the app's timing data
  ... -- all         build, preview, render, pack

`build` writes the editable scene, motion/hand-pull/hand-pull.blend, with timeline markers for the
five beats and the eleven poses. The cloth re-simulates when the file is played from frame 0.

Units: 1 Blender unit = 100 dp. The opening is at the world origin; +Y is up the screen, +Z towards
the viewer. The camera is fixed, orthographic, looking straight down at the surface, and frames a
400 x 360 dp window whose top-centre sits 30 dp above the opening.

The hand (v2). A sculpted, realistic right hand (motion/hand-pull/source/hand.glb, made with Meshy
AI; no rig, UVs or materials), imported, turned into rig space, normalised to 1 BU from wrist to
middle fingertip, given a forearm and decimated. It is skinned to one armature fitted to the sculpt:
the palm, a wrist joint under a forearm bone, three bones per finger and three for the thumb, placed
on joint positions measured from the mesh (JOINTS). Weights are computed per finger chain, so
neighbouring fingers never share weights and can curl independently, and a corrective smooth relaxes
the skin that folds inside bent joints. Every pose is a continuous skeletal animation of that one
model, with angles taken relative to the sculpt's own slightly cupped rest pose. The hand's root is
solved per frame from where its knuckle line has to be, so the fist, the cloth hook and the app's
content offset all follow one curve. Three looks share the model (STYLE): A navy sleeve with a white
shirt cuff, B a black sleeve that continues the Dynamic Island, C a bare forearm.

Passes (all 800 x 720, 2 px per dp, same camera and frames):
  hand    the hand on transparency; the surface is a holdout, so folds that rise over the fingers
          hide them.
  shadow  the hand's soft contact shadow on the surface, as dark alpha: render with the hand
          casting shadows but invisible, divided by the same render without the hand.
  folds   the surface's shading relative to the flat patch, as black (darker) or white (lighter)
          alpha. Flat surface is fully transparent, so the edges blend into whatever is under it;
          the colour comes from the app's own background underneath.

Why not blender-mcp for the build: its tools edit a live scene but cannot render, bake or run a
script like this without its Allow Python switch, and a production bake should be reproducible from
a file anyway. The lookdev step leaves the scene's viewport framed on the hand, so a blender-mcp
viewport screenshot of the saved file shows the topology and the rig.
"""

from __future__ import annotations

import json
import math
import shutil
import subprocess
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector

REPO = Path(__file__).resolve().parents[2]
OUT = REPO / "motion" / "hand-pull"
BLEND = OUT / "hand-pull.blend"
PREVIEW_DIR = OUT / "preview"
LOOKDEV_DIR = OUT / "lookdev"
RENDER_DIR = OUT / "renders"
RAW_DIR = OUT / ".raw"  # float renders the passes are derived from; not committed
ASSET_DIR = REPO / "assets" / "motion" / "hand-pull"
DATA_TS = REPO / "src" / "presentation" / "components" / "home" / "hand-pull" / "hand-pull-data.ts"

# ---------------------------------------------------------------------------------------------
# Timeline. The app's beats, in ms (the content offset and the app's clock depend on these);
# frames are 30 fps.
FPS = 30
MARKERS_MS = {"reach": 0, "grip": 320, "pull": 500, "release": 950, "settle": 1250}
LAST_FRAME = 38  # 1267 ms: one frame past settle, so the last frame is the flat surface
FRAMES = range(0, LAST_FRAME + 1)

# The eleven key poses of the one rigged hand, in ms. They are timeline markers in the .blend and
# the frames `preview` renders.
POSES_MS = {
    "hidden": 0,
    "emerging": 90,
    "reaching": 190,
    "open-palm": 270,
    "contact": 330,
    "closing": 400,
    "firm-grip": 500,
    "pulling": 700,
    "max-stretch": 920,
    "release": 990,
    "retracting": 1130,
}

# Frame window, in dp. The opening sits at (OPEN_X, OPEN_Y) inside it.
FRAME_W, FRAME_H = 400, 360
OPEN_X, OPEN_Y = 200, 30
PX_PER_DP = 2

# The look. A: navy sleeve, white cuff. B: black sleeve. C: bare forearm.
STYLE = "A"
STYLES = ("A", "B", "C")
HAND_SCALE = 0.97  # the rig's scale: the fist is about 60 dp across, 80% of v1's (76 dp)
ROLL_DEG = 16.0  # thumb side up, so the fist reads from the side (knuckles and the thumb's pinch)

# Where the knuckle line comes to rest on the surface (BU below the opening), and the pull.
ANCHOR_Y = -1.22
PULL_DP = 110  # the dashboard content starts this far down and is pulled up to rest
OVERPULL_DP = 6  # pulled a little past rest at release, then settles back
LIFT = 0.30  # how far the grip rises towards the viewer during the pull (BU)
ANTICIPATION = 0.012  # the fist pushes this far down the screen (BU) just before it pulls

# Surface
PATCH_X = (-2.3, 2.3)
PATCH_Y = (-3.7, 0.6)
CELL = 0.025
BORDER = 0.06
PIN_SOFT = 0.35  # the grip ellipse is fully pinned inside 1 - PIN_SOFT of its radius
RELEASE_MS = 240  # the hook lets go over this long, easing out
FEED_INNER, FEED_OUTER = 0.3, 0.8  # half-width of the top edge drawn into the opening (BU)
FEED_SHARE = 0.55  # how much of the pull the opening takes in; the rest stretches the surface
GATHER_X, GATHER_Y = 0.90, 0.50  # the gripped patch's scale once the fist has closed

# App colours (src/shared/config/theme.ts): the dashboard's header gradient.
GRADIENT_START = "#1A3C8B"
GRADIENT_END = "#0891B2"
# Folds' white alpha is solved against a background of about this sRGB level.
FOLD_BASE_LEVEL = 0.32
FOLD_GAIN = 3.2
SHADOW_RGB = (0.03, 0.06, 0.16)
EDGE_FEATHER_DP = 24


def ms(frame: float) -> float:
    return frame * 1000.0 / FPS


def frame_of(t_ms: float) -> int:
    return int(round(t_ms * FPS / 1000.0))


def clamp01(x: float) -> float:
    return 0.0 if x < 0 else 1.0 if x > 1 else x


def ease_out_cubic(x: float) -> float:
    x = clamp01(x)
    return 1 - (1 - x) ** 3


def ease_in_cubic(x: float) -> float:
    x = clamp01(x)
    return x ** 3


def ease_in_out_cubic(x: float) -> float:
    x = clamp01(x)
    return 4 * x ** 3 if x < 0.5 else 1 - (-2 * x + 2) ** 3 / 2


def ease_in_out_sine(x: float) -> float:
    x = clamp01(x)
    return -(math.cos(math.pi * x) - 1) / 2


EASES = {
    "lin": clamp01,
    "o": ease_out_cubic,
    "i": ease_in_cubic,
    "io": ease_in_out_cubic,
    "sine": ease_in_out_sine,
}


def span(t: float, a: float, b: float) -> float:
    return clamp01((t - a) / (b - a))


def curve(keys, t: float) -> float:
    """An animation channel: keys (ms, value[, ease into this key]), held before and after."""
    if t <= keys[0][0]:
        return keys[0][1]
    for prev, key in zip(keys, keys[1:]):
        if t <= key[0]:
            ease = EASES[key[2] if len(key) > 2 else "io"]
            return prev[1] + (key[1] - prev[1]) * ease(span(t, prev[0], key[0]))
    return keys[-1][1]


def srgb_to_linear(hex_colour: str) -> tuple[float, float, float]:
    h = hex_colour.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i : i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


# ---------------------------------------------------------------------------------------------
# Motion curves, shared by the rig, the cloth and the app (exported per frame).

M = MARKERS_MS
TRAVEL = (PULL_DP + OVERPULL_DP) / 100.0


def pull_progress(t: float) -> float:
    """0 → 1 over the pull beat. The grip, and the dashboard content, follow this."""
    return ease_in_out_sine(span(t, M["pull"], M["release"]))


def anticipation(t: float) -> float:
    """A small push down the screen before the pull (BU, negative = down)."""
    if t < 455 or t > 540:
        return 0.0
    if t < 495:
        return -ANTICIPATION * ease_in_out_cubic(span(t, 455, 495))
    return -ANTICIPATION * (1 - ease_in_out_cubic(span(t, 495, 540)))


def grip_dy(t: float) -> float:
    """How far the gripped surface has moved up the screen (BU) while it is held."""
    return anticipation(t) + TRAVEL * pull_progress(t)


def content_offset_dp(t: float) -> float:
    """Dashboard content translateY: held low through reach and grip, moved with the grip (a nudge
    down before the pull, then up a little past rest), then settles back to rest as the released
    surface relaxes."""
    if t <= M["release"]:
        return PULL_DP - 100.0 * grip_dy(t)
    return -OVERPULL_DP * (1 - ease_out_cubic(span(t, M["release"], M["settle"])))


def relax(t: float) -> float:
    """Fold strength after release: the surface springs back on its own, and this brings what is
    left of the folds to nothing by the settle beat, so the timeline ends on the resting layout."""
    return 1 - ease_in_out_cubic(span(t, M["release"] + 100, M["settle"]))


def hold(t: float) -> float:
    """The hook's strength: full while the fingers hold, easing out at release."""
    return 1 - ease_out_cubic(span(t, M["release"], M["release"] + RELEASE_MS))


# Animation channels. Times in ms; values in degrees unless noted. The forearm (the rig object)
# leads the pull: it lifts before the fist moves, and the wrist flexes to keep the fist on the
# fabric, which reads as the surface resisting.
CH_PITCH = [(0, 30), (300, 20), (340, 18, "o"), (480, 24), (560, 31), (800, 28), (950, 27, "lin"),
            (1020, 16, "o"), (1200, 8)]
CH_WRIST = [(0, -8), (240, -14), (310, -4), (340, 0, "o"), (480, 6), (560, 13), (800, 9),
            (950, 8, "lin"), (1010, -16, "o"), (1120, -6), (1250, -4)]
CH_ROLL = [(0, ROLL_DEG * 0.5), (300, ROLL_DEG), (500, ROLL_DEG + 2), (950, ROLL_DEG + 2, "lin"),
           (1100, ROLL_DEG * 0.6), (1250, ROLL_DEG * 0.4)]
CH_YAW = [(0, -6), (320, 0), (700, 3), (950, 3, "lin"), (1250, 0)]
# Squash on contact, a small stretch as the fingers let go. Palm scale across / through the hand.
CH_SQUASH = [(0, 1.0), (322, 1.0), (348, 0.93, "o"), (430, 1.0), (950, 1.0, "lin"), (975, 1.035, "o"),
             (1060, 1.0)]
CH_SPLAY = [(0, 0.3), (200, 0.5), (285, 1.0), (340, 0.7, "o"), (450, 0.0), (955, 0.0, "lin"),
            (1015, 0.9, "o"), (1150, 0.4)]
# Finger curl: 0 straight, 1 fist. Each finger runs this curve later by its stagger, and each
# joint a little later than the one before it.
CH_CURL = [(0, 0.30), (200, 0.15), (280, -0.06), (325, 0.02, "o"), (440, 1.08), (500, 1.0),
           (930, 1.0, "lin"), (960, 1.04), (1030, -0.08, "o"), (1130, 0.25), (1250, 0.30)]
STAGGER_MS = {"pinky": 0.0, "ring": 20.0, "middle": 40.0, "index": 60.0}
JOINT_LAG_MS = (0.0, 10.0, 20.0)
# Thumb: -1 spread wide, 0 relaxed, 1 pinching the side of the index finger.
CH_THUMB = [(0, 0.0), (280, -1.0), (340, -0.8, "o"), (390, -0.8, "lin"), (510, 1.0), (960, 1.0, "lin"),
            (1030, -0.7, "o"), (1250, 0.0)]
# The knuckle line's path before contact and after release (BU, relative to where it is held).
CH_REACH_DY = [(0, 2.05), (300, 0.025, "o"), (335, 0.0)]
CH_REACH_DZ = [(0, 0.10), (150, 0.30), (290, 0.05), (330, 0.0), (360, -0.012, "o"), (440, 0.0)]
CH_AWAY_DY = [(950, 0.0), (985, -0.012, "o"), (1190, 1.95, "i")]
CH_AWAY_DZ = [(950, 0.0), (1000, 0.09, "o"), (1190, 0.22)]


def finger_curl(name: str, joint: int, t: float) -> float:
    """Closing runs pinky to index; letting go runs the other way, index first, and tighter."""
    stagger = STAGGER_MS.get(name, 0.0)
    if t >= M["release"] - 15:
        stagger = (max(STAGGER_MS.values()) - stagger) * 0.5
    return curve(CH_CURL, t - stagger - JOINT_LAG_MS[joint])


def closure(t: float) -> float:
    """How closed the fist is, 0..1, from the fingers' own curl."""
    return clamp01(sum(finger_curl(f, 0, t) for f in STAGGER_MS) / 4.0)


# ---------------------------------------------------------------------------------------------
# Scene


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.frame_start = FRAMES.start
    scene.frame_end = FRAMES.stop - 1
    scene.unit_settings.system = "NONE"
    for name, ms_ in MARKERS_MS.items():
        scene.timeline_markers.new(name, frame=frame_of(ms_))
    for name, ms_ in POSES_MS.items():
        scene.timeline_markers.new(f"pose: {name}", frame=frame_of(ms_))
    scene["hand_style"] = STYLE
    return scene


def setup_render(scene):
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        scene.cycles.device = "GPU"
    except Exception:  # noqa: BLE001 - any failure means CPU
        scene.cycles.device = "CPU"
    scene.render.resolution_x = FRAME_W * PX_PER_DP
    scene.render.resolution_y = FRAME_H * PX_PER_DP
    scene.render.resolution_percentage = 100
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.seed = 7
    scene.cycles.max_bounces = 6
    scene.render.use_persistent_data = True


def make_camera(scene):
    cam_data = bpy.data.cameras.new("Camera")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = FRAME_W / 100.0
    cam = bpy.data.objects.new("Camera", cam_data)
    scene.collection.objects.link(cam)
    centre_y = (OPEN_Y - FRAME_H / 2) / 100.0  # frame top is OPEN_Y dp above the opening
    cam.location = (0.0, centre_y, 10.0)
    cam.rotation_euler = (0.0, 0.0, 0.0)
    scene.camera = cam
    return cam


def make_lights(scene, hand_collection):
    world = bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.74, 0.80, 0.93, 1.0)  # cool ambient
    bg.inputs["Strength"].default_value = 0.35

    def area(name, loc, target, size, energy, colour):
        data = bpy.data.lights.new(name, "AREA")
        data.shape = "DISK"
        data.size = size
        data.energy = energy
        data.color = colour
        obj = bpy.data.objects.new(name, data)
        scene.collection.objects.link(obj)
        obj.location = loc
        direction = Vector(target) - Vector(loc)
        obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        return obj

    # Key light from above the top of the screen, like the app's own shadows (they fall down).
    # Large and soft, a neutral cool white.
    area("Key", (-0.8, 2.6, 4.2), (0.0, -1.3, 0.0), 3.6, 300.0, (0.97, 0.98, 1.0))
    # Soft fill from the bottom, so folds facing away from the key stay readable.
    area("Fill", (0.6, -6.0, 3.5), (0.0, -1.2, 0.0), 5.0, 90.0, (0.88, 0.92, 1.0))
    # Cyan bounce from the dashboard (#0891B2), low and from below the hand. Linked to the hand
    # only, so the surface's passes (folds, shadow) are exactly what they were.
    bounce = area("Cyan bounce", (0.9, -3.2, 0.35), (0.0, -1.0, 0.25), 2.5, 40.0,
                  srgb_to_linear(GRADIENT_END))
    bounce.light_linking.receiver_collection = hand_collection


def surface_material():
    mat = bpy.data.materials.new("Dashboard surface")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    # The app's header gradient, top to bottom, across the patch. The folds pass is a ratio,
    # so it does not depend on this colour; the preview and the .blend do.
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (*srgb_to_linear(GRADIENT_START), 1.0)
    ramp.color_ramp.elements[1].color = (*srgb_to_linear(GRADIENT_END), 1.0)
    coord = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    mapr = nt.nodes.new("ShaderNodeMapRange")
    mapr.inputs["From Min"].default_value = 0.3
    mapr.inputs["From Max"].default_value = -3.3
    nt.links.new(coord.outputs["Object"], sep.inputs[0])
    nt.links.new(sep.outputs["Y"], mapr.inputs["Value"])
    nt.links.new(mapr.outputs["Result"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.55
    bsdf.inputs["Specular IOR Level"].default_value = 0.35
    bsdf.inputs["Sheen Weight"].default_value = 0.5
    bsdf.inputs["Sheen Roughness"].default_value = 0.4
    return mat


# Skin: slightly desaturated, matte, a little subsurface (not wax), darker and warmer in creases.
SKIN_SRGB = (0.85, 0.70, 0.62)
SKIN_CREASE_SRGB = (0.62, 0.40, 0.34)


def lin(c):
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def skin_material():
    mat = bpy.data.materials.new("Skin")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.inputs["Distance"].default_value = 0.05
    ao.samples = 8
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = (*lin(SKIN_CREASE_SRGB), 1.0)
    mix.inputs["B"].default_value = (*lin(SKIN_SRGB), 1.0)
    ramp = nt.nodes.new("ShaderNodeMapRange")
    ramp.inputs["From Min"].default_value = 0.35
    ramp.inputs["From Max"].default_value = 1.0
    ramp.inputs["To Min"].default_value = 0.55
    nt.links.new(ao.outputs["AO"], ramp.inputs["Value"])
    nt.links.new(ramp.outputs["Result"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.58
    bsdf.inputs["Specular IOR Level"].default_value = 0.32
    bsdf.inputs["Subsurface Weight"].default_value = 0.12
    bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.35, 0.2)
    bsdf.inputs["Subsurface Scale"].default_value = 0.012
    bsdf.inputs["Coat Weight"].default_value = 0.0
    return mat


def nail_material():
    mat = bpy.data.materials.new("Nail")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*lin((0.93, 0.80, 0.76)), 1.0)
    bsdf.inputs["Roughness"].default_value = 0.45
    bsdf.inputs["Specular IOR Level"].default_value = 0.35
    return mat


def fabric_material(name, srgb, roughness, sheen, sheen_tint, weave):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*lin(srgb), 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Specular IOR Level"].default_value = 0.25
    bsdf.inputs["Sheen Weight"].default_value = sheen
    bsdf.inputs["Sheen Roughness"].default_value = 0.45
    bsdf.inputs["Sheen Tint"].default_value = (*sheen_tint, 1.0)
    # A fine weave, only as a bump: it breaks up the highlight without reading as texture.
    tex = nt.nodes.new("ShaderNodeTexWave")
    tex.inputs["Scale"].default_value = weave
    tex.inputs["Distortion"].default_value = 2.0
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.08
    bump.inputs["Distance"].default_value = 0.002
    nt.links.new(tex.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


# ---------------------------------------------------------------------------------------------
# Surface: a cloth patch, pinned at its edges and, while the fingers hold it, at the grip.


def make_surface(scene, grip_hook, feed_hook, grip):
    nx = int(round((PATCH_X[1] - PATCH_X[0]) / CELL)) + 1
    ny = int(round((PATCH_Y[1] - PATCH_Y[0]) / CELL)) + 1
    xs = np.linspace(PATCH_X[0], PATCH_X[1], nx)
    ys = np.linspace(PATCH_Y[0], PATCH_Y[1], ny)
    gx, gy = np.meshgrid(xs, ys)
    verts = np.stack([gx.ravel(), gy.ravel(), np.zeros(gx.size)], axis=1)
    idx = np.arange(nx * ny).reshape(ny, nx)
    a = idx[:-1, :-1].ravel()
    b = idx[:-1, 1:].ravel()
    c = idx[1:, 1:].ravel()
    d = idx[1:, :-1].ravel()
    faces = np.stack([a, b, c, d], axis=1)

    mesh = bpy.data.meshes.new("Surface")
    mesh.from_pydata(verts.tolist(), [], faces.tolist())
    mesh.update()
    mesh.shade_smooth()
    obj = bpy.data.objects.new("Surface", mesh)
    scene.collection.objects.link(obj)
    obj.data.materials.append(surface_material())

    edge = np.minimum.reduce(
        [verts[:, 0] - PATCH_X[0], PATCH_X[1] - verts[:, 0], verts[:, 1] - PATCH_Y[0], PATCH_Y[1] - verts[:, 1]]
    )
    # The patch under the fingers: an ellipse from the fingertips' landing line to the fist's
    # lowest point, as wide as the four fingers. Fully pinned inside, soft at its rim.
    cx, cy, rx, ry = grip["ellipse"]
    e = np.hypot((verts[:, 0] - cx) / rx, (verts[:, 1] - cy) / ry)
    disc = np.clip((1.0 - e) / PIN_SOFT, 0, 1)
    disc = disc * disc * (3 - 2 * disc)
    weight = np.maximum((edge < BORDER).astype(float), disc)
    pin = obj.vertex_groups.new(name="pin")
    for value in np.unique(weight[weight > 0]):
        pin.add(np.nonzero(weight == value)[0].tolist(), float(value), "REPLACE")
    hook_group = obj.vertex_groups.new(name="hook")
    hook_group.add(np.nonzero(e < 1.15)[0].tolist(), 1.0, "REPLACE")
    # The opening draws the surface in: the middle of the top edge (behind the opening) feeds
    # upwards with the pull, so the folds converge on the opening from the sides instead of
    # bunching up between the grip and a fixed edge.
    top = (PATCH_Y[1] - verts[:, 1]) < BORDER
    feed_w = np.clip((FEED_OUTER - np.abs(verts[:, 0])) / (FEED_OUTER - FEED_INNER), 0, 1)
    feed_w = np.where(top, feed_w * feed_w * (3 - 2 * feed_w), 0)
    feed_group = obj.vertex_groups.new(name="feed")
    for value in np.unique(feed_w[feed_w > 0]):
        feed_group.add(np.nonzero(feed_w == value)[0].tolist(), float(value), "REPLACE")

    # The gripped patch follows the hand: squeezed towards the palm as the fingers close, carried
    # with the knuckles through the pull, and let go as the hook's strength eases off at release.
    hook = obj.modifiers.new("Fist", "HOOK")
    hook.object = grip_hook
    hook.vertex_group = "hook"
    hook.falloff_type = "NONE"
    hook.matrix_inverse = grip_hook.matrix_world.inverted()
    feed = obj.modifiers.new("Opening", "HOOK")
    feed.object = feed_hook
    feed.vertex_group = "feed"
    feed.falloff_type = "NONE"
    feed.matrix_inverse = feed_hook.matrix_world.inverted()
    cloth = obj.modifiers.new("Cloth", "CLOTH")
    s = cloth.settings
    s.quality = 12
    s.mass = 0.2
    s.air_damping = 1.5
    s.tension_stiffness = 20.0
    s.compression_stiffness = 20.0
    s.shear_stiffness = 6.0
    s.bending_stiffness = 0.10
    s.tension_damping = 15.0
    s.compression_damping = 15.0
    s.shear_damping = 5.0
    s.bending_damping = 0.5
    s.vertex_group_mass = "pin"
    s.pin_stiffness = 1.0
    s.effector_weights.gravity = 0.0
    cloth.collision_settings.use_collision = False
    cloth.collision_settings.use_self_collision = False
    cloth.point_cache.frame_start = FRAMES.start
    cloth.point_cache.frame_end = FRAMES.stop - 1
    sub = obj.modifiers.new("Smooth", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    return obj


def make_grip_controls(scene, grip):
    hook = bpy.data.objects.new("Grip", None)
    hook.empty_display_type = "SPHERE"
    hook.empty_display_size = 0.1
    hook.location = grip["origin"]
    scene.collection.objects.link(hook)
    feed = bpy.data.objects.new("Opening feed", None)
    feed.empty_display_type = "SINGLE_ARROW"
    feed.empty_display_size = 0.3
    feed.location = (0.0, PATCH_Y[1], 0.0)
    scene.collection.objects.link(feed)
    bpy.context.view_layer.update()
    return hook, feed


# ---------------------------------------------------------------------------------------------
# Hand geometry. Rig space: the wrist joint at the origin, a right hand palm down with the fingers
# pointing down the screen (-Y), the back of the hand towards the viewer (+Z), the thumb on +X.
# Sizes are for a hand 1 BU long (wrist to middle fingertip); the rig object is scaled by HAND_SCALE.
#
# The hand is a sculpted mesh (motion/hand-pull/source/hand.glb, made with Meshy AI): a realistic
# right hand, relaxed and slightly cupped, with no rig, UVs or materials. `import_hand_mesh` turns it
# into rig space; the skeleton below was measured on it (finger centrelines, the bends at the joints
# and the dorsal creases) and checked against orthographic renders of the mesh.

HAND_GLB = OUT / "source" / "hand.glb"
# The source file's axes, after Blender's glTF import: fingers +Z, back of the hand -Y, thumb -X.
GLB_TO_RIG = Matrix(((-1, 0, 0), (0, 0, -1), (0, -1, 0)))
GLB_WRIST = 0.52  # where the wrist joint sits along the rotated mesh's long axis (its narrowest section)
HAND_DECIMATE = 0.5  # about 49k vertices: the sculpt's detail survives at 2 px per dp

FINGER_NAMES = ("index", "middle", "ring", "pinky")
JOINTS = {
    # knuckle (MCP), PIP, DIP, tip; the sculpt's rest pose, cupped a little towards the palm
    "index": ((0.135, -0.500, 0.013), (0.133, -0.730, -0.050), (0.128, -0.855, -0.125), (0.121, -0.955, -0.180)),
    "middle": ((0.017, -0.500, 0.029), (0.024, -0.750, -0.035), (0.022, -0.875, -0.095), (0.013, -0.985, -0.175)),
    "ring": ((-0.088, -0.460, 0.022), (-0.082, -0.700, -0.012), (-0.094, -0.820, -0.090), (-0.098, -0.930, -0.165)),
    "pinky": ((-0.179, -0.420, 0.004), (-0.188, -0.610, -0.025), (-0.205, -0.720, -0.075), (-0.210, -0.800, -0.115)),
    # carpometacarpal, MCP, IP, tip
    "thumb": ((0.150, -0.070, -0.090), (0.265, -0.280, -0.225), (0.270, -0.460, -0.285), (0.270, -0.600, -0.330)),
}
RADII = {  # each bone's radius, measured from the mesh (median distance of the skin to the bone)
    "index": (0.050, 0.044, 0.034),
    "middle": (0.050, 0.045, 0.034),
    "ring": (0.046, 0.042, 0.030),
    "pinky": (0.040, 0.034, 0.025),
    "thumb": (0.080, 0.056, 0.038),
}
FOREARM_LEN = 1.7
SPLAY_DEG = {"index": 4.5, "middle": 1.0, "ring": -3.0, "pinky": -6.5}
# Finger joint angles (deg), per joint (knuckle, PIP, DIP). Open: relative to the sculpt's own cupped
# rest pose, so the reaching hand is the sculpt opened a little. Fist: absolute (0 = straight, the
# knuckle measured from the wrist-to-knuckle line); the rest pose's own bend is subtracted.
CURL_OPEN = (-6.0, -5.0, -3.0)
CURL_FIST = (72.0, 88.0, 48.0)  # a loose fist with fabric bunched inside it; tighter pushes the
# sculpt's fingertips through its thick palm pad


def forearm_radii(y: float) -> tuple[float, float]:
    """Half-width and half-depth that clear the wrist and forearm at y (y >= 0 up the arm), fitted to
    the sculpt's sections, which end at y = 0.29; above that the forearm keeps widening slowly."""
    k = min(y, 0.30)
    return 0.180 + 0.13 * k + 0.03 * max(y - 0.30, 0.0), 0.136 + 0.14 * k + 0.03 * max(y - 0.30, 0.0)


def finger_joints(name):
    """Rest joint positions (knuckle, PIP, DIP, tip) of a finger, or of the thumb."""
    return [Vector(p) for p in JOINTS[name]]


def thumb_joints():
    return finger_joints("thumb")


def rest_curl(name):
    """The sculpt's own bend at each joint (deg, towards the palm): the knuckle against the line from
    the wrist to the knuckle, then each joint against the bone before it."""
    pts = finger_joints(name)
    prev = pts[0].normalized()
    out = []
    for i in range(3):
        d = (pts[i + 1] - pts[i]).normalized()
        axis = flex_axis(Vector(), prev)
        out.append(math.degrees(math.atan2(prev.cross(d).dot(axis), prev.dot(d))))
        prev = d
    return out


def extend_forearm(mesh, step=0.05):
    """The sculpt stops a little above the wrist with a flat cap. Replace the cap with a forearm up to
    FOREARM_LEN: its edge loop extruded up the arm, widening as forearm_radii does, then closed."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.normal_update()
    top = max(v.co.y for v in bm.verts)
    cap = [f for f in bm.faces if f.normal.y > 0.9 and all(v.co.y > top - 0.01 for v in f.verts)]
    bmesh.ops.delete(bm, geom=cap, context="FACES")
    ring = [e for e in bm.edges if e.is_boundary]
    y = top
    while y < FOREARM_LEN - 1e-6:
        y_new = min(y + step, FOREARM_LEN)
        ret = bmesh.ops.extrude_edge_only(bm, edges=ring)
        verts = [g for g in ret["geom"] if isinstance(g, bmesh.types.BMVert)]
        cx = sum(v.co.x for v in verts) / len(verts)
        cz = sum(v.co.z for v in verts) / len(verts)
        (rx0, rz0), (rx1, rz1) = forearm_radii(y), forearm_radii(y_new)
        for v in verts:
            v.co.x = cx + (v.co.x - cx) * rx1 / rx0
            v.co.z = cz + (v.co.z - cz) * rz1 / rz0
            v.co.y = y_new
        ring = [g for g in ret["geom"] if isinstance(g, bmesh.types.BMEdge) and g.is_boundary]
        y = y_new
    bmesh.ops.holes_fill(bm, edges=ring)
    bm.to_mesh(mesh)
    bm.free()


def import_hand_mesh(col):
    """The sculpt, in rig space: rotated, its wrist joint moved to the origin and scaled so the wrist
    to the middle fingertip is 1 BU, then decimated."""
    for o in list(bpy.data.objects):
        o.select_set(False)
    bpy.ops.import_scene.gltf(filepath=str(HAND_GLB))
    meshes = [o for o in bpy.context.selected_objects if o.type == "MESH"]
    assert len(meshes) == 1, f"expected one mesh in {HAND_GLB.name}, found {len(meshes)}"
    obj = meshes[0]
    for o in bpy.context.selected_objects:
        for c in list(o.users_collection):
            c.objects.unlink(o)
        if o is not obj:
            bpy.data.objects.remove(o)
    col.objects.link(obj)
    obj.name = "Hand"
    obj.data.name = "Hand"
    obj.matrix_world = Matrix.Identity(4)
    co = np.empty(len(obj.data.vertices) * 3)
    obj.data.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3) @ np.array(GLB_TO_RIG).T
    sec = co[np.abs(co[:, 1] - GLB_WRIST) < 0.006]
    centre = Vector(((sec[:, 0].min() + sec[:, 0].max()) / 2, GLB_WRIST, (sec[:, 2].min() + sec[:, 2].max()) / 2))
    scale = 1.0 / (GLB_WRIST - co[:, 1].min())
    obj.data.transform(Matrix.Diagonal((scale,) * 3 + (1,)) @ Matrix.Translation(-centre) @ GLB_TO_RIG.to_4x4())
    extend_forearm(obj.data)
    dec = obj.modifiers.new("Decimate", "DECIMATE")
    dec.ratio = HAND_DECIMATE
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(dg))
    old = obj.data
    obj.modifiers.clear()
    obj.data = mesh
    mesh.name = "Hand"
    bpy.data.meshes.remove(old)
    obj.data.shade_smooth()
    print(f"hand mesh: centre {tuple(round(c, 4) for c in centre)}, scale {scale:.5f}, "
          f"{len(mesh.vertices)} vertices")
    return obj


def lathe(name, profile, folds, col, mat):
    """A sleeve-like shell: profile points (radius scale, y) around the forearm's elliptical
    section, with soft fabric folds on the way up."""
    seg = 64
    verts, faces = [], []
    for s, y in profile:
        rx, rz = forearm_radii(max(y, 0.0))
        for i in range(seg):
            a = 2 * math.pi * i / seg
            f = 1.0
            if folds:
                ramp = clamp01((y - 0.05) / 0.25)
                f += folds * ramp * math.sin(2 * math.pi * y / 0.19 + 1.7 * math.cos(a) + 0.8 * math.sin(2 * a))
                f += folds * 0.6 * ramp * math.sin(3 * a + 5.0 * y)
            verts.append((rx * s * f * math.cos(a), y, rz * s * f * math.sin(a)))
    n = len(profile)
    for j in range(n - 1):
        for i in range(seg):
            a0 = j * seg + i
            a1 = j * seg + (i + 1) % seg
            faces.append((a0, a1, a1 + seg, a0 + seg))
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    data.shade_smooth()
    data.materials.append(mat)
    obj = bpy.data.objects.new(name, data)
    col.objects.link(obj)
    sub = obj.modifiers.new("Smooth", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 2
    return obj


def rolled_edge(s_in, s_out, y_end, y_top, lip):
    """Profile of a hem: inner wall down to y_end, a rounded edge, outer wall back up to y_top."""
    pts = [(s_in, y_top)]
    pts += [(s_in, y) for y in np.linspace(y_top, y_end + lip, 10)[1:]]
    sc, r = (s_in + s_out) / 2, (s_out - s_in) / 2
    for k in range(1, 8):
        a = math.pi * k / 8
        pts.append((sc - r * math.cos(a), y_end + lip - lip * math.sin(a)))
    pts += [(s_out, y) for y in np.linspace(y_end + lip, y_top, 14)]
    return [(float(s), float(y)) for s, y in pts]


def build_sleeves(col, rig):
    """A: navy jacket sleeve over a white shirt cuff. B: a black sleeve. Both rigid on the forearm."""
    out = []
    navy = fabric_material("Sleeve navy", (0x1A / 255, 0x3C / 255, 0x8B / 255), 0.88, 0.8, (0.65, 0.75, 1.0), 900)
    white = fabric_material("Cuff white", (0.95, 0.96, 0.98), 0.72, 0.35, (1.0, 1.0, 1.0), 1200)
    black = fabric_material("Sleeve black", (0.018, 0.019, 0.024), 0.70, 0.55, (0.55, 0.62, 0.75), 900)
    top = FOREARM_LEN
    for name, profile, folds, mat, styles in (
        ("Shirt cuff", rolled_edge(1.12, 1.24, 0.10, 0.62, 0.018), 0.0, white, "A"),
        ("Jacket sleeve", rolled_edge(1.32, 1.46, 0.31, top, 0.022), 0.035, navy, "A"),
        ("Black sleeve", rolled_edge(1.16, 1.30, 0.13, top, 0.020), 0.035, black, "B"),
    ):
        obj = lathe(name, profile, folds, col, mat)
        obj.parent = rig
        obj.parent_type = "BONE"
        obj.parent_bone = "forearm"
        bpy.context.view_layer.update()
        obj.matrix_world = rig.matrix_world.copy()
        obj["styles"] = styles
        out.append(obj)
    return out


# ---------------------------------------------------------------------------------------------
# Rig and skinning


def build_rig(col):
    arm_data = bpy.data.armatures.new("Hand rig")
    rig = bpy.data.objects.new("Hand rig", arm_data)
    col.objects.link(rig)
    rig.rotation_mode = "YXZ"  # roll about the arm first, then pitch, then yaw
    rig.scale = (HAND_SCALE,) * 3
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones
    forearm = eb.new("forearm")
    forearm.head = (0.0, 0.0, 0.0)
    forearm.tail = (0.0, FOREARM_LEN, 0.0)
    palm = eb.new("palm")
    palm.head = (0.0, 0.0, 0.0)
    palm.tail = sum((finger_joints(n)[0] for n in FINGER_NAMES), Vector()) / len(FINGER_NAMES)  # knuckle line
    palm.parent = forearm
    chains = {}
    for name in FINGER_NAMES:
        pts = finger_joints(name)
        parent, chain = palm, []
        for i in range(3):
            b = eb.new(f"{name}.{i + 1}")
            b.head, b.tail = pts[i], pts[i + 1]
            b.parent = parent
            b.use_connect = i > 0
            if i == 0:
                b.inherit_scale = "NONE"  # the palm's squash moves the knuckles, not the fingers' size
            chain.append(b.name)
            parent = b
        chains[name] = chain
    pts = thumb_joints()
    parent, chain = palm, []
    for i in range(3):
        b = eb.new(f"thumb.{i + 1}")
        b.head, b.tail = pts[i], pts[i + 1]
        b.parent = parent
        b.use_connect = i > 0
        if i == 0:
            b.inherit_scale = "NONE"
        chain.append(b.name)
        parent = b
    chains["thumb"] = chain
    bpy.ops.object.mode_set(mode="OBJECT")
    for p in rig.pose.bones:
        p.rotation_mode = "QUATERNION"
    arm_data.display_type = "STICK"
    rig.show_in_front = True
    return rig, chains


def skin_weights(hand, rig, chains):
    """Weights from the distance to each bone, blended only along a chain (forearm → palm → one
    finger), so a finger never drags its neighbour."""
    verts = np.array([v.co[:] for v in hand.data.vertices])
    segs = []  # (bone, p0, p1, radius)
    segs.append(("forearm", (0, 0.03, 0), (0, FOREARM_LEN, 0), 0.18))
    knuckles = {n: finger_joints(n)[0] for n in FINGER_NAMES}
    segs.append(("palm", (0, -0.02, 0.0), (0, -0.40, 0.0), 0.10))
    px = knuckles["pinky"].x
    segs.append(("palm", (px * 0.75, -0.10, -0.03), (px * 0.85, -0.36, -0.03), 0.07))  # hypothenar
    segs.append(("palm", (0.09, -0.10, -0.05), (0.12, -0.28, -0.06), 0.07))  # thenar's inner side
    for name in FINGER_NAMES:
        k = knuckles[name]
        segs.append(("palm", (k.x * 0.45, -0.09, 0.0), (k.x, k.y + 0.01, k.z), RADII[name][0]))
        pts = finger_joints(name)
        for i in range(3):
            segs.append((f"{name}.{i + 1}", pts[i][:], pts[i + 1][:], RADII[name][i]))
    pts = thumb_joints()
    for i in range(3):
        # The thumb's metacarpal moves the thenar pad but not the wrist: its weights start half way
        # along it.
        p0 = pts[i] + (pts[i + 1] - pts[i]) * (0.5 if i == 0 else 0.0)
        segs.append((f"thumb.{i + 1}", p0[:], pts[i + 1][:], RADII["thumb"][i]))

    bones = [b.name for b in rig.data.bones]
    dist = {b: np.full(len(verts), np.inf) for b in bones}
    sd = {b: np.full(len(verts), np.inf) for b in bones}
    for bone, p0, p1, r in segs:
        p0, p1 = np.array(p0, float), np.array(p1, float)
        ab = p1 - p0
        t = np.clip(((verts - p0) @ ab) / (ab @ ab), 0, 1)
        d = np.linalg.norm(verts - (p0 + t[:, None] * ab), axis=1)
        dist[bone] = np.minimum(dist[bone], d)
        sd[bone] = np.minimum(sd[bone], d - r)
    family = {}
    for b in rig.data.bones:
        fam = {b.name}
        if b.parent:
            fam.add(b.parent.name)
        fam.update(c.name for c in b.children)
        family[b.name] = fam
    sd_stack = np.stack([sd[b] for b in bones], axis=1)
    primary = np.argmin(sd_stack, axis=1)
    groups = {b: hand.vertex_groups.new(name=b) for b in bones}
    sigma = {"forearm": 0.06, "palm": 0.03, "thumb.1": 0.06}
    for i, v in enumerate(verts):
        p = bones[primary[i]]
        fam = family[p] - {"forearm"}
        if p == "forearm":
            fam = {"palm"}
        d0 = min(dist[b][i] for b in fam)
        ws = {}
        for b in fam:
            s = sigma.get(b, sigma.get(p, 0.016))
            ws[b] = math.exp(-max(dist[b][i] - d0, 0.0) / s)
        # The wrist: an even band along the arm, from all forearm to all hand, so bending the wrist
        # folds the skin smoothly all the way round.
        k = clamp01((0.06 - v[1]) / 0.17)
        hand_share = k * k * (3 - 2 * k)
        total = sum(ws.values())
        ws = {b: w / total * hand_share for b, w in ws.items()}
        ws["forearm"] = 1.0 - hand_share
        for b, w in ws.items():
            if w > 0.01:
                groups[b].add([i], w, "REPLACE")
    mod = hand.modifiers.new("Armature", "ARMATURE")
    mod.object = rig
    mod.use_deform_preserve_volume = True
    # Relax only what the bones deformed, towards the rest pose's local shape: the skin that folds
    # inside a bent joint no longer crosses itself (which shaded as dark specks at the knuckles).
    fix = hand.modifiers.new("Joint fix", "CORRECTIVE_SMOOTH")
    fix.rest_source = "ORCO"
    fix.smooth_type = "LENGTH_WEIGHTED"
    fix.factor = 0.5
    fix.iterations = 8
    fix.use_pin_boundary = False
    hand.parent = rig
    hand.matrix_world = rig.matrix_world.copy()


# --- Posing. Rotations are chosen in the rig's rest space (an axis and an angle) and converted to
# each bone's own frame, so no bone roll or axis sign has to be guessed.


def rest_quat(rig, bone, axis, angle_deg):
    m = rig.data.bones[bone].matrix_local.to_quaternion()
    q = Quaternion(Vector(axis).normalized(), math.radians(angle_deg))
    return m.inverted() @ q @ m


def flex_axis(p0, p1, towards=(0.0, 0.0, -1.0)):
    d = (Vector(p1) - Vector(p0)).normalized()
    return d.cross(Vector(towards)).normalized()


REST_CURL = {name: rest_curl(name) for name in FINGER_NAMES}


def fk(points, quats):
    """Chain positions after rest-space rotations about each joint."""
    out = [points[0].copy()]
    acc = Quaternion()
    for i, q in enumerate(quats):
        acc = acc @ q
        out.append(out[-1] + acc @ (points[i + 1] - points[i]))
    return out


def solve_thumb_poses(rig):
    """Rest-space rotations of the three thumb bones: spread, relaxed, and wrapped across the
    index and middle fingers in a fist. The fist pose is found by a small search against the
    curled fingers, so the thumb rests on them without passing through."""
    pts = thumb_joints()
    curled = {}
    for name in ("index", "middle"):
        fp = finger_joints(name)
        rest = rest_curl(name)
        qs = [Quaternion(flex_axis(fp[i], fp[i + 1]), math.radians(CURL_FIST[i] - rest[i])) for i in range(3)]
        curled[name] = fk(fp, qs)
    # The index finger's middle phalanx (PIP to DIP), on its outer face (away from the palm).
    mid = (curled["index"][1] + curled["index"][2]) / 2
    out_dir = Vector((0.0, -0.35, -1.0)).normalized()
    # The skin is fuller than the bone radii at the pads: aim the thumb well clear of the index.
    target = mid + out_dir * (RADII["index"][1] + RADII["thumb"][2]) * 1.5
    finger_segs = []
    for name, ch in curled.items():
        finger_segs += [(ch[i], ch[i + 1], RADII[name][i]) for i in range(3)]

    def seg_dist(p, a, b):
        ab = b - a
        t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
        return (p - (a + ab * t)).length

    flex2 = flex_axis(pts[1], pts[2], towards=(-1.0, 0.0, -0.5))
    flex3 = flex_axis(pts[2], pts[3], towards=(-1.0, 0.0, -0.5))

    def thumb_quats(a, b, c):
        q1 = Quaternion((0, 0, 1), math.radians(a)) @ Quaternion((0, 1, 0), math.radians(b))
        return [q1, Quaternion(flex2, math.radians(c)), Quaternion(flex3, math.radians(c * 0.8))]

    best = None
    for a in range(-60, 21, 5):
        for b in range(0, 81, 5):
            for c in range(-10, 91, 10):
                ch = fk(pts, thumb_quats(a, b, c))
                tip = ch[3]
                dirn = (ch[3] - ch[2]).normalized()
                cost = (tip - target).length + 0.05 * (1 - dirn.dot(Vector((-1, 0, 0))))
                # No passing through the curled fingers.
                for k in range(1, 4):
                    for s_ in (0.25, 0.5, 0.75, 1.0):
                        p = ch[k - 1] + (ch[k] - ch[k - 1]) * s_
                        for a_, b_, r_ in finger_segs:
                            gap = seg_dist(p, a_, b_) - (r_ + RADII["thumb"][k - 1]) * 1.4
                            if gap < 0:
                                cost += -gap * 3.0
                if best is None or cost < best[0]:
                    best = (cost, a, b, c)
    print(f"thumb fist: a={best[1]} b={best[2]} c={best[3]} cost={best[0]:.4f}")
    _cost, a, b, c = best
    return {
        # The sculpt's thumb rests tucked under the palm; reaching, it is lifted out of the way so the
        # fingertips meet the surface first (negative b turns it up, away from the palm).
        "spread": thumb_quats(4, -32, -8),
        "relaxed": thumb_quats(0, -22, -4),
        "pinch": thumb_quats(a, b, c),
    }


def blend_quats(qa, qb, f):
    return [x.slerp(y, f) for x, y in zip(qa, qb)]


def pose_hand(rig, chains, thumb, t):
    """The whole hand pose at time t (ms), except the rig object's transform."""
    pb = rig.pose.bones
    # Wrist: flexion about the rest X axis (fingers towards the palm side).
    pb["palm"].rotation_quaternion = rest_quat(rig, "palm", (1, 0, 0), curve(CH_WRIST, t))
    sq = curve(CH_SQUASH, t)
    pb["palm"].scale = (1.0 + (1.0 - sq) * 0.5, 1.0, sq) if sq < 1 else (1.0, sq, 1.0 / math.sqrt(sq))
    splay = curve(CH_SPLAY, t)
    for name in FINGER_NAMES:
        pts = finger_joints(name)
        rest = REST_CURL[name]
        for i, bone in enumerate(chains[name]):
            c = finger_curl(name, i, t)
            fist = CURL_FIST[i] - rest[i]
            angle = CURL_OPEN[i] + (fist - CURL_OPEN[i]) * c
            q = Quaternion(flex_axis(pts[i], pts[i + 1]), math.radians(angle))
            if i == 0:
                q = Quaternion((0, 0, 1), math.radians(SPLAY_DEG[name] * splay)) @ q
            m = rig.data.bones[bone].matrix_local.to_quaternion()
            pb[bone].rotation_quaternion = m.inverted() @ q @ m
    s = curve(CH_THUMB, t)
    qs = blend_quats(thumb["relaxed"], thumb["spread"], -s) if s < 0 else blend_quats(thumb["relaxed"], thumb["pinch"], s)
    for bone, q in zip(chains["thumb"], qs):
        m = rig.data.bones[bone].matrix_local.to_quaternion()
        pb[bone].rotation_quaternion = m.inverted() @ q @ m


def orient(rig, t):
    rig.rotation_euler = Euler(
        (math.radians(curve(CH_PITCH, t)), math.radians(-curve(CH_ROLL, t)), math.radians(curve(CH_YAW, t))), "YXZ"
    )


def anchor_world(rig):
    """The knuckle line's centre (the palm bone's tail), in world space."""
    return rig.matrix_world @ rig.pose.bones["palm"].tail


def hand_mesh_points(hand):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = hand.evaluated_get(dg)
    mesh = ev.to_mesh()
    co = np.empty(len(mesh.vertices) * 3, dtype=np.float64)
    mesh.vertices.foreach_get("co", co)
    ev.to_mesh_clear()
    co = co.reshape(-1, 3)
    mw = np.array(hand.matrix_world)
    return co @ mw[:3, :3].T + mw[:3, 3]


def contact_geometry(rig, hand, chains, thumb):
    """Where the hand meets the surface, measured on the skinned mesh: how high the knuckle line
    sits when the open fingertips touch and when the fist presses in, where the fingertips land,
    and the gripped ellipse between them."""
    out = {}
    for key, t in (("open", POSES_MS["contact"]), ("fist", POSES_MS["firm-grip"])):
        rig.location = (0, 0, 0)
        orient(rig, t)
        pose_hand(rig, chains, thumb, t)
        bpy.context.view_layer.update()
        a = anchor_world(rig)
        pts = hand_mesh_points(hand)
        # Only the hand, not the forearm: points ahead of the wrist.
        wrist = rig.matrix_world.translation
        ahead = pts[:, 1] < wrist.y - 0.05
        low = pts[ahead]
        lowest = low[np.argmin(low[:, 2])]
        near = low[low[:, 2] < lowest[2] + 0.02]
        out[key] = {
            "dz": float(a.z - lowest[2]),
            "low_y": float(near[:, 1].mean() - a.y),
            "min_y": float(low[:, 1].min() - a.y),
            "x": (float(near[:, 0].min() - a.x), float(near[:, 0].max() - a.x)),
        }
    o, f = out["open"], out["fist"]
    # Ellipse in the surface's frame: from the open fingertips' landing line to the fist's lowest
    # point, at the knuckle line's resting x.
    y_tips = ANCHOR_Y + o["low_y"]
    y_fist = ANCHOR_Y + f["low_y"]
    cy = (y_tips + y_fist) / 2
    ry = max(abs(y_fist - y_tips) / 2 + 0.05, 0.08)
    rx = max(abs(o["x"][0]), abs(o["x"][1]), abs(f["x"][0]), abs(f["x"][1])) + 0.02
    out["ellipse"] = (0.0, cy, rx, ry)
    out["origin"] = (0.0, y_fist, 0.0)  # squeezing towards the fist's line
    return out


def anchor_target(t, geo):
    """Where the knuckle line has to be at time t (world)."""
    c = closure(t)
    z_contact = geo["open"]["dz"] - 0.004
    z_fist = geo["fist"]["dz"] - 0.012
    z = z_contact + (z_fist - z_contact) * c
    y = ANCHOR_Y
    if t < M["grip"] + 15:
        return Vector((0.0, y + curve(CH_REACH_DY, t), z_contact + curve(CH_REACH_DZ, t)))
    if t <= M["release"]:
        dz = curve(CH_REACH_DZ, t) + LIFT * pull_progress(t)
        return Vector((0.0, y + grip_dy(t), z + dz))
    base = Vector((0.0, y + grip_dy(M["release"]), z + LIFT))
    return base + Vector((0.0, curve(CH_AWAY_DY, t), curve(CH_AWAY_DZ, t)))


def animate(scene, rig, hand, chains, thumb, geo, grip_hook, feed_hook, surface):
    hold_start = None
    for f in FRAMES:
        t = ms(f)
        rig.location = (0, 0, 0)
        orient(rig, t)
        pose_hand(rig, chains, thumb, t)
        bpy.context.view_layer.update()
        rig.location = anchor_target(t, geo) - anchor_world(rig)
        rig.keyframe_insert("location", frame=f)
        rig.keyframe_insert("rotation_euler", frame=f)
        for p in rig.pose.bones:
            p.keyframe_insert("rotation_quaternion", frame=f)
            p.keyframe_insert("scale", frame=f)
        c = closure(t) if t >= M["grip"] else 0.0
        held = t >= M["grip"] and t <= M["release"] + RELEASE_MS
        if held and hold_start is None:
            hold_start = anchor_target(t, geo)
        # The fabric goes where the knuckle line goes along the screen; in depth it takes only the
        # press and the lift, not the knuckles' height change as the fingers fold under.
        tt = min(t, M["release"])
        delta = anchor_target(tt, geo) - hold_start if held else Vector()
        if held:
            delta.z = curve(CH_REACH_DZ, tt) + LIFT * pull_progress(tt)
        # After release the hook keeps its place while it lets go, so the surface springs back.
        ox, oy, oz = geo["origin"]
        grip_hook.location = (ox + delta.x, oy + delta.y, oz + delta.z)
        grip_hook.scale = (1 - (1 - GATHER_X) * c, 1 - (1 - GATHER_Y) * c, 1.0)
        grip_hook.keyframe_insert("location", frame=f)
        grip_hook.keyframe_insert("scale", frame=f)
        feed_hook.location = (0.0, PATCH_Y[1] + FEED_SHARE * TRAVEL * pull_progress(t), 0.0)
        feed_hook.keyframe_insert("location", frame=f)
        for name in ("Fist", "Opening"):
            surface.modifiers[name].strength = hold(t)
            surface.keyframe_insert(f'modifiers["{name}"].strength', frame=f)
    for obj in (rig, grip_hook, feed_hook, surface):
        set_interpolation(obj, "LINEAR")


def set_interpolation(obj, mode):
    """Blender 5 keeps F-curves in action layers/channelbags; walk whatever this version has."""
    action = obj.animation_data.action if obj.animation_data else None
    if action is None:
        return
    curves = []
    if hasattr(action, "layers") and len(action.layers):
        for layer in action.layers:
            for strip in layer.strips:
                for bag in getattr(strip, "channelbags", []):
                    curves.extend(bag.fcurves)
    if not curves and hasattr(action, "fcurves"):
        curves = list(action.fcurves)
    for fc in curves:
        for k in fc.keyframe_points:
            k.interpolation = mode


def frame_viewports(scene, target, distance=1.6):
    """Leave the .blend's 3D views on the hand, solid shading with wireframe, so a viewport
    screenshot (blender-mcp) of the saved file shows the topology and the rig."""
    view = Euler((math.radians(55), 0, math.radians(35))).to_quaternion()
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type != "VIEW_3D":
                continue
            space = area.spaces.active
            r3d = space.region_3d
            if r3d is None:
                continue
            r3d.view_location = target
            r3d.view_distance = distance
            r3d.view_rotation = view
            r3d.view_perspective = "PERSP"
            space.shading.type = "SOLID"
            space.overlay.show_wireframes = True
            space.overlay.wireframe_threshold = 1.0


def build():
    scene = reset_scene()
    setup_render(scene)
    make_camera(scene)
    col = bpy.data.collections.new("Hand")
    scene.collection.children.link(col)
    make_lights(scene, col)
    rig, chains = build_rig(col)
    bpy.context.view_layer.update()
    hand = import_hand_mesh(col)
    hand.data.materials.append(skin_material())
    skin_weights(hand, rig, chains)
    build_sleeves(col, rig)
    thumb = solve_thumb_poses(rig)
    geo = contact_geometry(rig, hand, chains, thumb)
    grip_hook, feed_hook = make_grip_controls(scene, geo)
    surface = make_surface(scene, grip_hook, feed_hook, geo)
    animate(scene, rig, hand, chains, thumb, geo, grip_hook, feed_hook, surface)
    apply_style(STYLE)
    # Saved on the grip, with the 3D views framed on the hand (play from frame 0 to simulate).
    scene.frame_set(frame_of(POSES_MS["firm-grip"]))
    frame_viewports(scene, anchor_world(rig), distance=1.6 * HAND_SCALE)
    for o in scene.objects:  # nothing selected, so a viewport screenshot shows the plain wireframe
        o.select_set(False)
    OUT.mkdir(parents=True, exist_ok=True)
    cloth = surface.modifiers["Cloth"]
    cloth.point_cache.use_disk_cache = False
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND), compress=True)
    write_markers(geo)
    print(f"hand: {len(hand.data.vertices)} vertices, {len(hand.data.polygons)} faces; contact {json.dumps(geo)}")
    return scene


def apply_style(style):
    bpy.context.scene["hand_style"] = style
    for o in bpy.data.collections["Hand"].objects:
        styles = o.get("styles")
        o["style_hidden"] = bool(styles) and style not in styles
        o.hide_render = o["style_hidden"]
        o.hide_viewport = o["style_hidden"]


def simulate(scene):
    """Bake the cloth (in memory). A baked cache survives the visibility changes between passes;
    an unbaked one is thrown away by them, and the renderer would see an unsimulated surface."""
    surface = bpy.data.objects["Surface"]
    cache = surface.modifiers["Cloth"].point_cache
    if not cache.is_baked:
        scene.frame_set(FRAMES.start)
        with bpy.context.temp_override(scene=scene, object=surface, active_object=surface, point_cache=cache):
            bpy.ops.ptcache.bake(bake=True)
    assert cache.is_baked, "cloth bake failed"
    scene.frame_set(FRAMES.start)


def write_markers(geo=None):
    markers = {
        "fps": FPS,
        "frames": [FRAMES.start, FRAMES.stop - 1],
        "markers": {k: {"ms": v, "frame": round(v * FPS / 1000, 2)} for k, v in MARKERS_MS.items()},
        "poses": {k: {"ms": v, "frame": frame_of(v)} for k, v in POSES_MS.items()},
        "pullDp": PULL_DP,
        "overpullDp": OVERPULL_DP,
        "style": STYLE,
        "handScale": HAND_SCALE,
    }
    (OUT / "markers.json").write_text(json.dumps(markers, indent=2) + "\n")


# ---------------------------------------------------------------------------------------------
# Rendering


def hand_objects():
    return [o for o in bpy.data.collections["Hand"].objects]


def set_pass(scene, kind):
    """kind: beauty | surface (no hand) | shadow (hand casts, unseen) | hand (surface holdout)."""
    surface = bpy.data.objects["Surface"]
    surface.is_holdout = kind == "hand"
    for o in hand_objects():
        o.hide_render = kind == "surface" or bool(o.get("style_hidden"))
        o.visible_camera = kind in ("beauty", "hand")
    scene.render.film_transparent = kind == "hand"
    if kind in ("surface", "shadow"):
        scene.render.image_settings.file_format = "OPEN_EXR"
        scene.render.image_settings.color_depth = "32"
        scene.render.image_settings.color_mode = "RGB"
        scene.view_settings.view_transform = "Standard"
        scene.cycles.samples = 128
    else:
        scene.render.image_settings.file_format = "PNG"
        scene.render.image_settings.color_depth = "8"
        scene.render.image_settings.color_mode = "RGBA" if kind == "hand" else "RGB"
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Base Contrast"
        scene.cycles.samples = 64 if kind == "hand" else 48


def render_to(scene, path: Path):
    path.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def preview():
    """The eleven poses, beauty, half size."""
    scene = bpy.context.scene
    simulate(scene)
    set_pass(scene, "beauty")
    scene.render.resolution_percentage = 50
    scene.cycles.samples = 32
    if PREVIEW_DIR.exists():
        for old in PREVIEW_DIR.glob("*.png"):
            old.unlink()
    for i, (name, t) in enumerate(POSES_MS.items()):
        f = frame_of(t)
        scene.frame_set(f)
        render_to(scene, PREVIEW_DIR / f"{i + 1:02d}-{name}-f{f:02d}.png")
    scene.render.resolution_percentage = 100


def read_pixels(path: Path) -> np.ndarray:
    """Image as float array [rows top-down, cols, 4]. EXR stays linear; PNG bytes are read as
    stored (Non-Color, straight alpha)."""
    img = bpy.data.images.load(str(path), check_existing=False)
    if path.suffix.lower() == ".png":
        img.colorspace_settings.name = "Non-Color"
        img.alpha_mode = "STRAIGHT"
    w, h = img.size
    buf = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    bpy.data.images.remove(img)
    return buf.reshape(h, w, 4)[::-1].copy()


def write_png(path: Path, rgba: np.ndarray):
    """rgba: float [rows top-down, cols, 4], values written as-is (straight alpha)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    h, w = rgba.shape[:2]
    img = bpy.data.images.new(path.stem, w, h, alpha=True, float_buffer=False)
    img.colorspace_settings.name = "Non-Color"
    img.alpha_mode = "STRAIGHT"
    img.pixels.foreach_set(np.clip(rgba[::-1], 0, 1).astype(np.float32).ravel())
    img.filepath_raw = str(path)
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def edge_feather(h: int, w: int, px: float) -> np.ndarray:
    y = np.minimum(np.arange(h), np.arange(h)[::-1])[:, None]
    x = np.minimum(np.arange(w), np.arange(w)[::-1])[None, :]
    e = np.clip(np.minimum(x, y) / px, 0, 1)
    return e * e * (3 - 2 * e)


def ratio_overlay(num: np.ndarray, den: np.ndarray, gain: float, allow_light: bool) -> np.ndarray:
    """Shading ratio num/den (linear) → black or white alpha that reproduces it over the app."""
    n = num[..., :3].mean(axis=2)
    d = np.maximum(den[..., :3].mean(axis=2), 1e-6)
    r = np.clip(n / d, 0.0, 4.0)
    g = np.power(r, 1 / 2.2)  # the same change, as a multiplier on sRGB values
    g = 1 + (g - 1) * gain
    h, w = g.shape
    out = np.zeros((h, w, 4), dtype=np.float32)
    dark = g < 1
    out[..., 3] = np.where(dark, 1 - g, 0)
    if allow_light:
        c = FOLD_BASE_LEVEL
        light_a = np.clip((g - 1) * c / (1 - c), 0, 0.6)
        out[..., 3] = np.where(dark, out[..., 3], light_a)
        out[..., :3] = np.where(dark[..., None], 0.0, 1.0)
    else:
        out[..., :3] = SHADOW_RGB
    out[..., 3] = np.clip(out[..., 3], 0, 0.85)
    return out


def render_passes(only=None):
    """Every frame, or just `only` (a quick check of a few frames before the full sequence)."""
    scene = bpy.context.scene
    simulate(scene)
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    # The flat surface: the folds are measured against it.
    set_pass(scene, "surface")
    scene.frame_set(FRAMES.start)
    flat_path = RAW_DIR / "flat.exr"
    render_to(scene, flat_path)
    flat = read_pixels(flat_path)
    feather = edge_feather(flat.shape[0], flat.shape[1], EDGE_FEATHER_DP * PX_PER_DP)

    for f in FRAMES:
        if only is not None and f not in only:
            continue
        scene.frame_set(f)
        set_pass(scene, "surface")
        render_to(scene, RAW_DIR / f"surface_{f:04d}.exr")
        set_pass(scene, "shadow")
        render_to(scene, RAW_DIR / f"shadow_{f:04d}.exr")
        set_pass(scene, "hand")
        render_to(scene, RENDER_DIR / "hand" / f"hand_{f:04d}.png")

        surf = read_pixels(RAW_DIR / f"surface_{f:04d}.exr")
        shad = read_pixels(RAW_DIR / f"shadow_{f:04d}.exr")
        folds = ratio_overlay(surf, flat, FOLD_GAIN, allow_light=True)
        folds[..., 3] *= feather * relax(ms(f))
        write_png(RENDER_DIR / "folds" / f"folds_{f:04d}.png", folds)
        shadow = ratio_overlay(shad, surf, 1.0, allow_light=False)
        shadow[..., 3] *= feather
        write_png(RENDER_DIR / "shadow" / f"shadow_{f:04d}.png", shadow)
        print(f"rendered frame {f}", flush=True)


# ---------------------------------------------------------------------------------------------
# Lookdev: the comparison material, rendered before a full production render.


def lookdev(styles=STYLES):
    """Renders into motion/hand-pull/lookdev/: the three looks at the grip, front/side/three-quarter
    views, the grip and surface close-ups. `sheet.py`-style assembly happens in `sheet`."""
    scene = bpy.context.scene
    simulate(scene)
    out = LOOKDEV_DIR / "tiles"
    out.mkdir(parents=True, exist_ok=True)
    rig = bpy.data.objects["Hand rig"]
    cam = scene.camera
    grip_f = frame_of(POSES_MS["firm-grip"])
    pull_f = frame_of(POSES_MS["pulling"])
    reach_f = frame_of(POSES_MS["open-palm"])

    # 1. The three looks, through the app camera, at the grip and mid-pull.
    for style in styles:
        apply_style(style)
        set_pass(scene, "beauty")
        scene.cycles.samples = 48
        for f in (grip_f, pull_f):
            scene.frame_set(f)
            render_to(scene, out / f"look-{style}-f{f:02d}.png")
    apply_style(STYLE)

    # 2. Views of the hand alone: front (the app's camera), side and three-quarter, open and fist.
    surface = bpy.data.objects["Surface"]
    surface.hide_render = True
    look = bpy.data.objects.new("Lookdev camera", bpy.data.cameras.new("Lookdev camera"))
    scene.collection.objects.link(look)
    look.data.type = "ORTHO"
    scene.camera = look
    scene.render.resolution_x, scene.render.resolution_y = 640, 640
    set_pass(scene, "beauty")
    scene.cycles.samples = 48
    views = {
        "front": Euler((0, 0, 0)),
        "side": Euler((math.radians(90), 0, math.radians(90))),
        "three-quarter": Euler((math.radians(55), 0, math.radians(40))),
    }
    for style in styles:
        apply_style(style)
        for f, label in ((reach_f, "open"), (grip_f, "fist")):
            scene.frame_set(f)
            target = anchor_world(rig) + Vector((0, 0.12, 0.05)) * HAND_SCALE
            for vname, rot in views.items():
                look.rotation_euler = rot
                look.location = target + rot.to_matrix() @ Vector((0, 0, 6))
                look.data.ortho_scale = 1.6 * HAND_SCALE
                render_to(scene, out / f"view-{style}-{label}-{vname}.png")
    apply_style(STYLE)
    surface.hide_render = False

    # 3. Close-ups through a top camera: the grip, and the surface under the pull (hand hidden).
    look.rotation_euler = Euler((0, 0, 0))
    scene.render.resolution_x, scene.render.resolution_y = 800, 800
    for f, name, scale, hide_hand, dy in ((grip_f, "grip", 1.1 * HAND_SCALE, False, -0.15 * HAND_SCALE),
                                          (pull_f, "surface", 2.2, True, -0.3)):
        scene.frame_set(f)
        target = anchor_world(rig)
        look.location = (target.x, target.y + dy, 8.0)
        look.data.ortho_scale = scale
        for o in hand_objects():
            o.hide_render = hide_hand or bool(o.get("style_hidden"))
        render_to(scene, out / f"closeup-{name}-f{f:02d}.png")
    for o in hand_objects():
        o.hide_render = bool(o.get("style_hidden"))
    scene.camera = cam
    bpy.data.objects.remove(look)
    setup_render(scene)


# ---------------------------------------------------------------------------------------------
# Sheet: the passes composited over a real screenshot of Home, layered as the app layers them, and
# the comparison pages. Needs ImageMagick (`magick`).
#
#   ... -- sheet SCREENSHOT [V1_RENDERS]
#
# SCREENSHOT is Home at rest on an iPhone with a Dynamic Island, at 3 px per dp (the simulator's
# capture leaves the island out, so it is drawn here: 126 x 37 dp, 11 dp from the top). V1_RENDERS
# is an older renders/ folder (hand/, shadow/, folds/) to compare against.

SHOT_PX_PER_DP = 3
ISLAND = (126, 37, 11)  # width, height, top (dp)
TAB_BAR_TOP_DP = 712  # the tab bar stays put; everything above it moves with the content
STATUS_BAR_DP = 56  # the system draws the status bar over the app, beside the island


def magick(*args):
    subprocess.run(["magick", *[str(a) for a in args]], check=True)


def comp_frame(screenshot: Path, renders: Path, f: int, out: Path):
    """One frame of the entrance over the screenshot, as the app draws it (see
    hand-pull-entrance.tsx): content lowered by the offset, the gap filled with the header colour,
    the folds over the content, then the shadow and the hand, clipped at the island's centre line."""
    k = SHOT_PX_PER_DP
    w_px = int(subprocess.run(["magick", "identify", "-format", "%w", str(screenshot)],
                              capture_output=True, text=True, check=True).stdout)
    w_dp = w_px / k
    opening = (w_dp / 2, ISLAND[2] + ISLAND[1] / 2)
    left = round((opening[0] - OPEN_X) * k)
    top = round((opening[1] - OPEN_Y) * k)
    offset = round(content_offset_dp(ms(f)) * k)
    tmp = out.with_suffix(".tmp.png")
    scale = f"{100 * k / PX_PER_DP:.4f}%"
    cut = TAB_BAR_TOP_DP * k
    clip_y = round(opening[1] * k)
    header = subprocess.run(["magick", str(screenshot), "-format", "%[hex:p{600,3}]", "info:"],
                            capture_output=True, text=True, check=True).stdout.strip()
    # Content moved by the offset; the gap it leaves at the top in the header colour (the app's
    # backdrop); the tab bar from the original on top.
    sb = STATUS_BAR_DP * k
    below = subprocess.run(["magick", str(screenshot), "-format", f"%[hex:p{{600,{sb + 2}}}]", "info:"],
                           capture_output=True, text=True, check=True).stdout.strip()
    gap = ["-fill", f"#{header}", "-draw", f"rectangle 0,0 {w_px},{max(offset, 0)}"]
    # The whole content moves, header included; its status-bar strip repainted with the header's
    # own gradient, so the moved copy carries no second status bar.
    magick(screenshot, *gap,
           "(", screenshot.as_posix(), "-crop", f"{w_px}x{cut}+0+0", "+repage",
           "(", "-size", f"{w_px}x{sb}", f"gradient:#{header}-#{below}", ")", "-geometry", "+0+0", "-composite", ")",
           "-geometry", f"+0{offset:+d}", "-composite",
           "(", screenshot.as_posix(), "-crop", f"{w_px}x100000+0+{cut}", "+repage", ")",
           "-geometry", f"+0+{cut}", "-composite", tmp)
    args = [tmp]
    for name in ("folds", "shadow", "hand"):
        path = renders / name / f"{name}_{f:04d}.png"
        if not path.exists():
            continue
        if name == "folds":
            args += ["(", path.as_posix(), "-resize", scale, ")", "-geometry", f"{left:+d}{top:+d}", "-composite"]
        else:
            # Clipped at the opening: nothing above the island's centre line.
            chop = max(clip_y - top, 0)
            args += ["(", path.as_posix(), "-resize", scale, "-gravity", "NorthWest", "-chop", f"0x{chop}",
                     "+repage", ")", "-gravity", "NorthWest", "-geometry", f"{left:+d}{top + chop:+d}", "-composite"]
    # The status bar's text, beside the island, as the system draws it over the app.
    side = round((opening[0] - 70) * k)
    for x in (0, w_px - side):
        crop = ["-crop", f"{side}x{sb}+{x}+0", "+repage"]
        args += ["(", screenshot.as_posix(), *crop, "(", "+clone", "-colorspace", "gray", "-level", "60%,85%", ")",
                 "-alpha", "off", "-compose", "CopyOpacity", "-composite", ")",
                 "-compose", "Over", "-geometry", f"+{x}+0", "-composite"]
    iw, ih, it = ISLAND
    x0, y0 = round((opening[0] - iw / 2) * k), round(it * k)
    args += ["-fill", "black", "-draw",
             f"roundrectangle {x0},{y0} {x0 + iw * k},{y0 + ih * k} {ih * k / 2},{ih * k / 2}", out]
    magick(*args)
    tmp.unlink()


def sheet(screenshot: Path, v1: Path | None):
    """Comparison pages in motion/hand-pull/lookdev/."""
    tiles = LOOKDEV_DIR / "tiles"
    comps = LOOKDEV_DIR / "comps"
    comps.mkdir(parents=True, exist_ok=True)
    poses = [(name, frame_of(t)) for name, t in POSES_MS.items()]
    for name, f in poses:
        comp_frame(screenshot, RENDER_DIR, f, comps / f"v2-{f:02d}-{name}.png")
    if v1:
        for name, f in poses:
            if (v1 / "hand" / f"hand_{f:04d}.png").exists():
                comp_frame(screenshot, v1, f, comps / f"v1-{f:02d}-{name}.png")

    font = ["-font", "/System/Library/Fonts/Helvetica.ttc", "-pointsize", "22", "-fill", "#e8ecf4", "-background", "#14161c"]

    def page(name, title, rows, width):
        """rows: list of (row label, [(image, caption)]), each image scaled to `width`."""
        row_files = []
        for i, (label, items) in enumerate(rows):
            cells = []
            for j, (img, cap) in enumerate(items):
                cell = LOOKDEV_DIR / f".cell-{i}-{j}.png"
                magick(img, "-resize", f"{width}x", "-background", "#14161c", "-gravity", "center",
                       *font, "label:" + cap, "-gravity", "center", "-append", "-bordercolor", "#14161c",
                       "-border", "10", cell)
                cells.append(cell)
            row = LOOKDEV_DIR / f".row-{i}.png"
            head = [*font, "-pointsize", "26", "label:" + label] if label else []
            magick(*head, "(", *cells, "+append", ")", "-gravity", "west", "-append", "+repage", row)
            row_files.append(row)
            for c in cells:
                c.unlink()
        magick(*font, "-pointsize", "34", "label:" + title, *row_files, "-gravity", "west", "-append",
               "-bordercolor", "#14161c", "-border", "24", "+repage", "-depth", "8", LOOKDEV_DIR / name)
        for r in row_files:
            r.unlink()

    grip, pull = frame_of(POSES_MS["firm-grip"]), frame_of(POSES_MS["pulling"])
    if v1:
        page("01-current-vs-improved.png", "Current hand (v1) vs improved hand (v2), in the app",
             [("Grip", [(comps / f"v1-{grip:02d}-firm-grip.png", "v1"), (comps / f"v2-{grip:02d}-firm-grip.png", "v2")]),
              ("Pull", [(comps / f"v1-{pull:02d}-pulling.png", "v1"), (comps / f"v2-{pull:02d}-pulling.png", "v2")])],
             300)
    page("02-looks.png", "Three looks: A navy sleeve + white cuff, B black sleeve, C bare",
         [("App camera, grip", [(tiles / f"look-{s}-f{grip:02d}.png", s) for s in STYLES]),
          ("App camera, pull", [(tiles / f"look-{s}-f{pull:02d}.png", s) for s in STYLES]),
          ("Three-quarter, open", [(tiles / f"view-{s}-open-three-quarter.png", s) for s in STYLES]),
          ("Three-quarter, fist", [(tiles / f"view-{s}-fist-three-quarter.png", s) for s in STYLES])], 420)
    page("03-views.png", f"Views of look {STYLE}: front (the app's camera), side, three-quarter",
         [(label, [(tiles / f"view-{STYLE}-{label}-{v}.png", v) for v in ("front", "side", "three-quarter")])
          for label in ("open", "fist")], 420)
    mcp = sorted((LOOKDEV_DIR / "mcp").glob("*.jpg"))
    if mcp:
        # Viewport screenshots taken with blender-mcp on the saved .blend (it opens on the grip).
        page("04-topology-rig.png", "Topology and rig (blender-mcp viewport screenshot of hand-pull.blend)",
             [("", [(m, m.stem) for m in mcp])], 1100)
    page("05-poses.png", "The eleven poses, composited into Home (iPhone, Dynamic Island)",
         [("", [(comps / f"v2-{f:02d}-{n}.png", f"{i + 1}. {n} ({f * 1000 // FPS} ms)") for i, (n, f) in enumerate(poses[:6])]),
          ("", [(comps / f"v2-{f:02d}-{n}.png", f"{i + 7}. {n} ({f * 1000 // FPS} ms)") for i, (n, f) in enumerate(poses[6:])])],
         260)
    page("06-closeups.png", "Close-ups: the grip, and the surface under the pull (hand hidden)",
         [("", [(tiles / f"closeup-grip-f{grip:02d}.png", "grip"), (tiles / f"closeup-surface-f{pull:02d}.png", "surface")])],
         560)


# ---------------------------------------------------------------------------------------------
# Runtime atlases: sprite sheets the app steps through on its own timeline.
#
#   hand    a window that follows the hand, 2 px/dp; the app moves the window along the exported
#           track at display rate, so the hand glides even though its pose changes at 30 fps.
#   shadow  the same window, widened and extended below, 1 px/dp (it is soft).
#   folds   the whole frame, 1 px/dp, only the frames where the surface is not flat.

SHADOW_PAD = (24, 24, 70)  # dp: sides, top, bottom around the hand window
WEBP_ARGS = ["-q", "90", "-alpha_q", "100", "-m", "6", "-sharp_yuv", "-quiet"]


def downsample(img: np.ndarray, factor: int) -> np.ndarray:
    """Box filter on premultiplied colour, so transparent pixels do not darken edges."""
    h, w = img.shape[:2]
    a = img[..., 3:4]
    pm = np.concatenate([img[..., :3] * a, a], axis=2)
    pm = pm[: h - h % factor, : w - w % factor].reshape(h // factor, factor, w // factor, factor, 4).mean(axis=(1, 3))
    out = pm.copy()
    alpha = np.maximum(pm[..., 3:4], 1e-6)
    out[..., :3] = np.where(pm[..., 3:4] > 1e-6, pm[..., :3] / alpha, 0)
    return out


def alpha_bbox(a: np.ndarray, threshold: float = 0.02):
    ys, xs = np.nonzero(a > threshold)
    if len(ys) == 0:
        return None
    return xs.min(), ys.min(), xs.max(), ys.max()


ATLAS_GUTTER_DP = 4  # transparent space between cells, so scaled sampling never bleeds across


def write_atlas(name: str, cells: list[np.ndarray], columns: int, px_per_dp: int) -> dict:
    ch, cw = cells[0].shape[:2]
    gap = ATLAS_GUTTER_DP * px_per_dp
    sh, sw = ch + gap, cw + gap
    rows = math.ceil(len(cells) / columns)
    atlas = np.zeros((rows * sh - gap, columns * sw - gap, 4), dtype=np.float32)
    for i, cell in enumerate(cells):
        r, c = divmod(i, columns)
        atlas[r * sh : r * sh + ch, c * sw : c * sw + cw] = cell
    png = RAW_DIR / f"{name}-atlas.png"
    write_png(png, atlas)
    ASSET_DIR.mkdir(parents=True, exist_ok=True)
    webp = ASSET_DIR / f"{name}.webp"
    cwebp = shutil.which("cwebp") or "/opt/homebrew/bin/cwebp"
    subprocess.run([cwebp, *WEBP_ARGS, str(png), "-o", str(webp)], check=True)
    return {
        "width": atlas.shape[1],
        "height": atlas.shape[0],
        "columns": columns,
        "count": len(cells),
        "stride": {"x": sw / px_per_dp, "y": sh / px_per_dp},
        "bytes": webp.stat().st_size,
    }


def wrist_track() -> dict[int, float]:
    """The wrist's height in the frame (dp from the top), per frame, from the rig. The hand window
    is pinned to it: the wrist moves smoothly, so the app can glide the window between frames
    while only the pose inside it steps at 30 fps."""
    scene = bpy.context.scene
    rig = bpy.data.objects["Hand rig"]
    out = {}
    for f in FRAMES:
        scene.frame_set(f)
        out[f] = OPEN_Y - rig.matrix_world.translation.y * 100.0
    return out


def pack():
    hand_px = PX_PER_DP
    open_y_px = OPEN_Y * hand_px
    wrist = wrist_track()
    frames, boxes = [], {}
    for f in FRAMES:
        img = read_pixels(RENDER_DIR / "hand" / f"hand_{f:04d}.png")
        box = alpha_bbox(img[..., 3])
        # The hand counts while any of it is below the opening.
        if box is None or box[3] <= open_y_px + 2:
            if frames:
                break
            continue
        frames.append(f)
        boxes[f] = box
    first_hand = frames[0]
    # The window: centred on the opening, as wide as the widest frame needs, and tall enough
    # from the wrist down to the lowest fingertip of any frame (only the part below the opening
    # is ever drawn).
    half_w = max(max(OPEN_X - boxes[f][0] / hand_px, boxes[f][2] / hand_px - OPEN_X) for f in frames) + 6
    win_w = int(math.ceil(half_w)) * 2
    reach = max(boxes[f][3] / hand_px - wrist[f] for f in frames) + 6
    win_h = max(40, int(math.ceil(reach + max(wrist[f] for f in frames) - OPEN_Y)) + 1)
    hand_cells, hand_track, shadow_cells = [], [], []
    for f in frames:
        top_dp = wrist[f] + reach - win_h
        assert top_dp <= OPEN_Y, f"hand window starts below the opening at frame {f}"
    for f in frames:
        img = read_pixels(RENDER_DIR / "hand" / f"hand_{f:04d}.png")
        left_dp = OPEN_X - win_w / 2
        top_dp = round((wrist[f] + reach - win_h) * hand_px) / hand_px  # on a pixel row
        hand_track.append((round(left_dp, 2), round(top_dp, 2)))
        y0 = int(round(top_dp * hand_px))
        x0 = int(round(left_dp * hand_px))
        cell = np.zeros((win_h * hand_px, win_w * hand_px, 4), dtype=np.float32)
        sy0, sy1 = max(y0, 0), min(y0 + win_h * hand_px, img.shape[0])
        cell[sy0 - y0 : sy1 - y0] = img[sy0:sy1, x0 : x0 + win_w * hand_px]
        hand_cells.append(cell)

        sh = read_pixels(RENDER_DIR / "shadow" / f"shadow_{f:04d}.png")
        sp, st, sb = SHADOW_PAD
        sx0 = x0 - sp * hand_px
        sy = y0 - st * hand_px
        sw = (win_w + 2 * sp) * hand_px
        shh = (win_h + st + sb) * hand_px
        scell = np.zeros((shh, sw, 4), dtype=np.float32)
        a0, a1 = max(sy, 0), min(sy + shh, sh.shape[0])
        b0, b1 = max(sx0, 0), min(sx0 + sw, sh.shape[1])
        scell[a0 - sy : a1 - sy, b0 - sx0 : b1 - sx0] = sh[a0:a1, b0:b1]
        # The forearm's soft shadow reaches the window's edges: fade it out inside the cell, so
        # the window never shows as a straight seam.
        scell = downsample(scell, hand_px)
        scell[..., 3] *= edge_feather(scell.shape[0], scell.shape[1], SHADOW_PAD[0] - 4)
        shadow_cells.append(scell)

    fold_cells, first_fold = [], None
    for f in FRAMES:
        img = read_pixels(RENDER_DIR / "folds" / f"folds_{f:04d}.png")
        flat = img[..., 3].max() < 0.02
        if flat and first_fold is None:
            continue
        if first_fold is None:
            first_fold = f
        fold_cells.append(downsample(img, PX_PER_DP))
    while fold_cells and fold_cells[-1][..., 3].max() < 0.02:
        fold_cells.pop()

    hand = write_atlas("hand", hand_cells, 6, hand_px)
    shadow = write_atlas("shadow", shadow_cells, 6, 1)
    folds = write_atlas("folds", fold_cells, 6, 1)

    content = [round(content_offset_dp(i * 1000 / 60), 2) for i in range(0, int(MARKERS_MS["settle"] * 60 / 1000) + 1)]
    data = {
        "fps": FPS,
        "durationMs": MARKERS_MS["settle"],
        "markers": MARKERS_MS,
        "frame": {"width": FRAME_W, "height": FRAME_H, "openingX": OPEN_X, "openingY": OPEN_Y},
        "pullDp": PULL_DP,
        "hand": {
            **hand,
            "cell": {"width": win_w, "height": win_h},
            "pxPerDp": hand_px,
            "firstFrame": first_hand,
            "track": hand_track,
        },
        "shadow": {
            **shadow,
            "cell": {"width": win_w + 2 * SHADOW_PAD[0], "height": win_h + SHADOW_PAD[1] + SHADOW_PAD[2]},
            "pxPerDp": 1,
            "firstFrame": first_hand,
            "offset": {"x": -SHADOW_PAD[0], "y": -SHADOW_PAD[1]},
        },
        "folds": {
            **folds,
            "cell": {"width": FRAME_W, "height": FRAME_H},
            "pxPerDp": 1,
            "firstFrame": first_fold,
        },
        "contentFps": 60,
        "contentOffsetDp": content,
    }
    write_data_ts(data)
    decoded = sum(d["width"] * d["height"] * 4 for d in (hand, shadow, folds))
    print(json.dumps({k: {kk: data[k][kk] for kk in ("width", "height", "count", "bytes", "cell")}
                      for k in ("hand", "shadow", "folds")}))
    print(f"decoded atlases: {decoded / 1e6:.1f} MB")


def write_data_ts(data: dict):
    def fmt(v, indent=0):
        pad = "  " * indent
        if isinstance(v, dict):
            inner = ",\n".join(f"{pad}  {k}: {fmt(x, indent + 1)}" for k, x in v.items())
            return "{\n" + inner + f",\n{pad}}}"
        if isinstance(v, (list, tuple)):
            if v and isinstance(v[0], (list, tuple)):
                rows = [f"[{a}, {b}]" for a, b in v]
                lines, line = [], ""
                for r in rows:
                    if len(line) + len(r) > 88:
                        lines.append(line.rstrip())
                        line = ""
                    line += r + ", "
                lines.append(line.rstrip())
                return "[\n" + "\n".join(f"{pad}  {ln}" for ln in lines) + f"\n{pad}]"
            items = [str(x) for x in v]
            lines, line = [], ""
            for it in items:
                if len(line) + len(it) > 92:
                    lines.append(line.rstrip())
                    line = ""
                line += it + ", "
            lines.append(line.rstrip())
            return "[\n" + "\n".join(f"{pad}  {ln}" for ln in lines) + f"\n{pad}]"
        return json.dumps(v)

    DATA_TS.parent.mkdir(parents=True, exist_ok=True)
    header = (
        "/**\n"
        " * Generated by motion/blender/hand_pull.py (pack). Do not edit by hand: change the script,\n"
        " * re-run `-- render` and `-- pack`.\n"
        " *\n"
        " * Sizes are dp. Atlases are in assets/motion/hand-pull/; `track` is the hand window's top-left\n"
        f" * inside the {FRAME_W} x {FRAME_H} dp frame, one entry per atlas cell (30 fps from `firstFrame`).\n"
        " */\n"
    )
    DATA_TS.write_text(header + f"export const HAND_PULL = {fmt(data)} as const;\n")


# ---------------------------------------------------------------------------------------------


def open_or_build(render=True):
    if BLEND.exists() and bpy.data.filepath != str(BLEND):
        bpy.ops.wm.open_mainfile(filepath=str(BLEND))
    elif not BLEND.exists():
        build()
    if render:
        setup_render(bpy.context.scene)


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else ["build"]
    cmd = argv[0] if argv else "build"
    if cmd in ("build", "all"):
        build()
    if cmd in ("preview", "all"):
        open_or_build()
        preview()
    if cmd == "lookdev":
        open_or_build()
        lookdev()
    if cmd == "sheet":
        sheet(Path(argv[1]), Path(argv[2]) if len(argv) > 2 else None)
    if cmd in ("render", "all"):
        open_or_build()
        only = {int(x) for x in argv[1].split(",")} if len(argv) > 1 else None
        render_passes(only)
    if cmd in ("pack", "all"):
        open_or_build(render=False)
        pack()


main()
