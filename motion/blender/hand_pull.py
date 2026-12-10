"""Hand-pull entrance for the Home dashboard, built, simulated and rendered in Blender.

A stylized hand comes out of the top opening (the Dynamic Island, or the top of the app's content),
grips the dashboard's surface, pulls it up and lets go. The surface is a cloth patch pinned at its
edges and at a small disc under the fingertips. A hook carries the disc with the fist: it gathers as
the fingers close and rises with the pull, so the folds form around the grip and stretch towards the
opening. At release the hook's strength eases to zero, the disc springs back to rest and the folds
relax. (Switching the pin itself on and off per frame does not work: a proximity-driven pin group
evaluates to zero weights here, so the pin stays static and the hook does the holding.)

Everything is reproducible from this file. Run headless, with factory settings so the user's own
Blender setup is never touched:

  B=/Applications/Blender.app/Contents/MacOS/Blender
  $B --background --factory-startup --python-exit-code 1 --python motion/blender/hand_pull.py -- build
  ... -- preview     grip and release frames, beauty only, quick (motion/hand-pull/preview/)
  ... -- render      the three passes for every frame (motion/hand-pull/renders/)
  ... -- pack        runtime atlases (assets/motion/hand-pull/*.webp) and the app's timing data
  ... -- all         build, preview, render, pack

`build` writes the editable scene, motion/hand-pull/hand-pull.blend, with timeline markers for the
five beats. The cloth re-simulates when the file is played from frame 0.

Units: 1 Blender unit = 100 dp. The opening is at the world origin; +Y is up the screen, +Z towards
the viewer. The camera is fixed, orthographic, looking straight down at the surface, and frames a
400 x 360 dp window whose top-centre sits 30 dp above the opening.

Passes (all 800 x 720, 2 px per dp, same camera and frames):
  hand    the hand on transparency; the surface is a holdout, so folds that rise over the fingers
          hide them.
  shadow  the hand's soft contact shadow on the surface, as dark alpha: render with the hand
          casting shadows but invisible, divided by the same render without the hand.
  folds   the surface's shading relative to the flat patch, as black (darker) or white (lighter)
          alpha. Flat surface is fully transparent, so the edges blend into whatever is under it;
          the colour comes from the app's own background underneath.

Why not blender-mcp: its tools edit a live scene but cannot render, bake or run a script like this
without its Allow Python switch, and a production bake should be reproducible from a file anyway.
"""

from __future__ import annotations

import json
import math
import shutil
import subprocess
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

REPO = Path(__file__).resolve().parents[2]
OUT = REPO / "motion" / "hand-pull"
BLEND = OUT / "hand-pull.blend"
PREVIEW_DIR = OUT / "preview"
RENDER_DIR = OUT / "renders"
RAW_DIR = OUT / ".raw"  # float renders the passes are derived from; not committed
ASSET_DIR = REPO / "assets" / "motion" / "hand-pull"
DATA_TS = REPO / "src" / "presentation" / "components" / "home" / "hand-pull" / "hand-pull-data.ts"

# ---------------------------------------------------------------------------------------------
# Timeline. The brief's starting beats, in ms; frames are 30 fps.
FPS = 30
MARKERS_MS = {"reach": 0, "grip": 320, "pull": 500, "release": 950, "settle": 1250}
LAST_FRAME = 38  # 1267 ms: one frame past settle, so the last frame is the flat surface
FRAMES = range(0, LAST_FRAME + 1)

# Frame window, in dp. The opening sits at (OPEN_X, OPEN_Y) inside it.
FRAME_W, FRAME_H = 400, 360
OPEN_X, OPEN_Y = 200, 30
PX_PER_DP = 2

# Where the fingers take hold, below the opening (BU), and how far the surface is pulled.
GRIP_Y = -1.25
PULL_DP = 110  # the dashboard content starts this far down and is pulled up to rest
OVERPULL_DP = 6  # pulled a little past rest at release, then settles back
LIFT = 0.30  # how far the grip rises towards the viewer during the pull (BU)

# Surface
PATCH_X = (-2.3, 2.3)
PATCH_Y = (-3.7, 0.6)
CELL = 0.025
BORDER = 0.06
PIN_INNER, PIN_OUTER = 0.14, 0.22  # grip disc: fully pinned inside, free outside
RELEASE_MS = 200  # the hook lets go over this long, easing out
FEED_INNER, FEED_OUTER = 0.3, 0.8  # half-width of the top edge drawn into the opening (BU)
FEED_SHARE = 0.55  # how much of the pull the opening takes in; the rest stretches the surface
GATHER = 0.45  # the gripped disc shrinks to this scale as the fingers close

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


def span(t: float, a: float, b: float) -> float:
    return clamp01((t - a) / (b - a))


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


def pull_progress(t: float) -> float:
    """0 → 1 over the pull beat. The grip, and the dashboard content, follow this."""
    return ease_in_out_sine(span(t, M["pull"], M["release"]))


def content_offset_dp(t: float) -> float:
    """Dashboard content translateY: held low through reach and grip, pulled up with the grip
    (a little past rest), then settles back to rest as the released surface relaxes."""
    if t <= M["pull"]:
        return float(PULL_DP)
    if t <= M["release"]:
        return PULL_DP - (PULL_DP + OVERPULL_DP) * pull_progress(t)
    return -OVERPULL_DP * (1 - ease_out_cubic(span(t, M["release"], M["settle"])))


def grip_state(t: float) -> dict:
    """The gripped patch of surface: position offset (BU), scale, and whether it is pinned."""
    close = ease_in_out_cubic(span(t, M["grip"] + 10, M["pull"] - 20))
    p = pull_progress(t)
    travel = (PULL_DP + OVERPULL_DP) / 100.0
    return {
        "dy": 0.03 * close + travel * p,
        "feed": FEED_SHARE * travel * p,
        "dz": 0.04 * close + LIFT * p,
        "scale": 1 - (1 - GATHER) * close,
        "hold": 1 - ease_out_cubic(span(t, M["release"], M["release"] + RELEASE_MS)),
    }


def relax(t: float) -> float:
    """Fold strength after release: the surface springs back on its own, and this brings what is
    left of the folds to nothing by the settle beat, so the timeline ends on the resting layout."""
    return 1 - ease_in_out_cubic(span(t, M["release"] + 100, M["settle"]))


CURL_REST = 0.12


def finger_curl(t: float) -> float:
    """0 = straight fingers, 1 = fist; CURL_REST is a relaxed open hand."""
    if t < M["grip"]:
        return CURL_REST
    if t < M["release"]:
        return CURL_REST + (1 - CURL_REST) * ease_in_out_cubic(span(t, M["grip"], M["pull"] - 30))
    return 1 - 0.65 * ease_out_cubic(span(t, M["release"], M["release"] + 140))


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
        scene.timeline_markers.new(name, frame=round(ms_ * FPS / 1000))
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


def make_lights(scene):
    world = bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.78, 0.82, 0.92, 1.0)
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
    area("Key", (-0.8, 2.6, 4.2), (0.0, -1.3, 0.0), 3.2, 300.0, (1.0, 0.97, 0.93))
    # Soft fill from the bottom, so folds facing away from the key stay readable.
    area("Fill", (0.6, -6.0, 3.5), (0.0, -1.2, 0.0), 5.0, 90.0, (0.88, 0.92, 1.0))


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


def skin_material():
    mat = bpy.data.materials.new("Stylized skin")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.90, 0.40, 0.28, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.42
    bsdf.inputs["Subsurface Weight"].default_value = 0.3
    bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.4, 0.25)
    bsdf.inputs["Subsurface Scale"].default_value = 0.06
    bsdf.inputs["Coat Weight"].default_value = 0.15
    bsdf.inputs["Coat Roughness"].default_value = 0.3
    return mat


# ---------------------------------------------------------------------------------------------
# Surface: a cloth patch, pinned at its edges and, while the fingers hold it, at the grip.


def make_surface(scene, grip_hook, feed_hook):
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
    dist = np.hypot(verts[:, 0], verts[:, 1] - GRIP_Y)
    # Pin: the edges, and the disc under the fingertips (full inside PIN_INNER, soft to PIN_OUTER).
    disc = np.clip((PIN_OUTER - dist) / (PIN_OUTER - PIN_INNER), 0, 1)
    disc = disc * disc * (3 - 2 * disc)
    weight = np.maximum((edge < BORDER).astype(float), disc)
    pin = obj.vertex_groups.new(name="pin")
    for value in np.unique(weight[weight > 0]):
        pin.add(np.nonzero(weight == value)[0].tolist(), float(value), "REPLACE")
    hook_group = obj.vertex_groups.new(name="hook")
    hook_group.add(np.nonzero(dist < PIN_OUTER + 0.04)[0].tolist(), 1.0, "REPLACE")
    # The opening draws the surface in: the middle of the top edge (behind the opening) feeds
    # upwards with the pull, so the folds converge on the opening from the sides instead of
    # bunching up between the grip and a fixed edge.
    top = (PATCH_Y[1] - verts[:, 1]) < BORDER
    feed_w = np.clip((FEED_OUTER - np.abs(verts[:, 0])) / (FEED_OUTER - FEED_INNER), 0, 1)
    feed_w = np.where(top, feed_w * feed_w * (3 - 2 * feed_w), 0)
    feed_group = obj.vertex_groups.new(name="feed")
    for value in np.unique(feed_w[feed_w > 0]):
        feed_group.add(np.nonzero(feed_w == value)[0].tolist(), float(value), "REPLACE")

    # The gripped disc follows the fist: gathers as the fingers close, rises with the pull, and
    # springs back to rest as the hook's strength eases off at release.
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
    # 4. Cloth.
    cloth = obj.modifiers.new("Cloth", "CLOTH")
    s = cloth.settings
    s.quality = 12
    s.mass = 0.2
    s.air_damping = 1.5
    s.tension_stiffness = 20.0
    s.compression_stiffness = 20.0
    s.shear_stiffness = 6.0
    s.bending_stiffness = 0.05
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


def make_grip_controls(scene):
    hook = bpy.data.objects.new("Grip", None)
    hook.empty_display_type = "SPHERE"
    hook.empty_display_size = PIN_INNER
    hook.location = (0.0, GRIP_Y, 0.0)
    scene.collection.objects.link(hook)
    feed = bpy.data.objects.new("Opening feed", None)
    feed.empty_display_type = "SINGLE_ARROW"
    feed.empty_display_size = 0.3
    feed.location = (0.0, PATCH_Y[1], 0.0)
    scene.collection.objects.link(feed)
    bpy.context.view_layer.update()
    return hook, feed


# ---------------------------------------------------------------------------------------------
# Hand: an armature driving metaball blobs (one family, so they melt into one soft surface).

# Right hand, palm down, fingers pointing down the screen (-Y); the thumb is on +X. Radii are the
# visible thickness; a metaball's surface sits at about VISIBLE of its element radius.
VISIBLE = 0.6
FINGERS = {
    # name: knuckle (x, y), splay (deg towards +x), segment lengths, radius
    "index": ((0.265, -0.50), 6.0, (0.20, 0.14, 0.12), 0.088),
    "middle": ((0.09, -0.54), 1.5, (0.22, 0.15, 0.125), 0.092),
    "ring": ((-0.09, -0.525), -3.0, (0.20, 0.14, 0.12), 0.087),
    "pinky": ((-0.255, -0.47), -8.0, (0.16, 0.115, 0.10), 0.076),
}
THUMB = ((0.30, -0.14, -0.05), (0.60, -0.70, -0.38), (0.18, 0.14, 0.12), 0.105)
# Joint angles (deg) for an open, relaxed hand and a fist, per segment.
CURL_OPEN = (8.0, 8.0, 5.0)
CURL_FIST = (88.0, 98.0, 72.0)
THUMB_OPEN = (5.0, 5.0, 5.0)
THUMB_FIST = (30.0, 45.0, 35.0)


def build_hand(scene):
    col = bpy.data.collections.new("Hand")
    scene.collection.children.link(col)
    arm_data = bpy.data.armatures.new("Hand rig")
    rig = bpy.data.objects.new("Hand rig", arm_data)
    col.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones
    palm = eb.new("palm")
    palm.head = (0.0, 0.0, 0.0)
    palm.tail = (0.0, -0.50, 0.0)
    palm.roll = 0.0
    chains = {}
    for name, ((kx, ky), splay, lengths, _r) in FINGERS.items():
        d = Vector((math.sin(math.radians(splay)), -math.cos(math.radians(splay)), 0.0))
        head = Vector((kx, ky, 0.0))
        parent = palm
        chain = []
        for i, length in enumerate(lengths):
            b = eb.new(f"{name}.{i + 1}")
            b.head = head
            b.tail = head + d * length
            b.roll = 0.0
            b.parent = parent
            b.use_connect = i > 0
            chain.append(b.name)
            parent, head = b, b.tail.copy()
        chains[name] = chain
    base, direction, lengths, _r = THUMB
    d = Vector(direction).normalized()
    head = Vector(base)
    parent = palm
    chain = []
    for i, length in enumerate(lengths):
        b = eb.new(f"thumb.{i + 1}")
        b.head = head
        b.tail = head + d * length
        b.roll = 0.0
        b.parent = parent
        b.use_connect = i > 0
        chain.append(b.name)
        parent, head = b, b.tail.copy()
    chains["thumb"] = chain
    rest = {b.name: (b.head.copy(), b.tail.copy()) for b in eb}
    bpy.ops.object.mode_set(mode="OBJECT")

    skin = skin_material()
    blobs = []

    def blob(kind, centre, rotation, radius, bone, sizes=(1.0, 1.0, 1.0), stiffness=2.0):
        data = bpy.data.metaballs.new("HandBlob")
        data.resolution = 0.03
        data.render_resolution = 0.012
        data.threshold = 0.6
        el = data.elements.new()
        el.type = kind
        el.radius = radius / VISIBLE
        el.size_x, el.size_y, el.size_z = sizes
        el.stiffness = stiffness
        obj = bpy.data.objects.new("HandBlob", data)
        col.objects.link(obj)
        data.materials.append(skin)
        world = Matrix.LocRotScale(Vector(centre), rotation, None)
        obj.parent = rig
        obj.parent_type = "BONE"
        obj.parent_bone = bone
        bpy.context.view_layer.update()
        obj.matrix_world = world
        blobs.append(obj)
        return obj

    def capsule(p0, p1, radius, bone, stiffness=2.0):
        p0, p1 = Vector(p0), Vector(p1)
        axis = p1 - p0
        rot = axis.normalized().to_track_quat("X", "Z")
        return blob("CAPSULE", (p0 + p1) / 2, rot, radius, bone, (axis.length / 2, 1.0, 1.0), stiffness)

    from mathutils import Quaternion

    ident = Quaternion()
    # Palm (the family's base object comes first, so it owns the resolution settings).
    blob("ELLIPSOID", (0.0, -0.27, 0.0), ident, 0.34, "palm", (1.0, 0.92, 0.45), 2.2)
    capsule((-0.25, -0.46, 0.0), (0.26, -0.48, 0.0), 0.12, "palm")
    # Wrist and forearm, rising towards the opening.
    capsule((0.0, -0.08, 0.02), (0.0, 0.55, 0.05), 0.26, "palm", 2.4)
    capsule((0.0, 0.5, 0.05), (0.0, 3.2, 0.10), 0.30, "palm", 2.4)
    for name, (_k, _s, _l, r) in FINGERS.items():
        for i, bone in enumerate(chains[name]):
            h, t = rest[bone]
            capsule(h, t, r * (1.0 - 0.06 * i), bone, 3.0)
    r = THUMB[3]
    for i, bone in enumerate(chains["thumb"]):
        h, t = rest[bone]
        capsule(h, t, r * (1.0 - 0.07 * i), bone, 3.0)

    # Which way positive X rotation bends a finger bone, measured rather than assumed.
    pb = rig.pose.bones["middle.1"]
    pb.rotation_mode = "XYZ"
    pb.rotation_euler = (0.5, 0.0, 0.0)
    bpy.context.view_layer.update()
    tip_z = (rig.matrix_world @ rig.pose.bones["middle.3"].tail).z
    pb.rotation_euler = (0.0, 0.0, 0.0)
    curl_sign = -1.0 if tip_z > 0 else 1.0
    for p in rig.pose.bones:
        p.rotation_mode = "XYZ"
    return rig, blobs, chains, curl_sign


def pose_fingers(rig, chains, curl_sign, c):
    for name, chain in chains.items():
        open_, fist = (THUMB_OPEN, THUMB_FIST) if name == "thumb" else (CURL_OPEN, CURL_FIST)
        for i, bone in enumerate(chain):
            angle = math.radians(open_[i] + (fist[i] - open_[i]) * c)
            rig.pose.bones[bone].rotation_euler = (curl_sign * angle, 0.0, 0.0)


def fist_contact(rig, chains, curl_sign, pitch, curl=1.0):
    """Rig origin that puts the hand's lowest finger point (at this curl) on the grip."""
    rig.location = (0.0, 0.0, 0.0)
    rig.rotation_euler = (pitch, 0.0, 0.0)
    pose_fingers(rig, chains, curl_sign, curl)
    bpy.context.view_layer.update()
    lowest = None
    for name, (_k, _s, _l, r) in FINGERS.items():
        for bone in chains[name]:
            for p in (rig.pose.bones[bone].head, rig.pose.bones[bone].tail):
                w = rig.matrix_world @ p
                z = w.z - r * 0.85
                if lowest is None or z < lowest[1]:
                    lowest = (w.y, z)
    return Vector((0.0, GRIP_Y - lowest[0], -lowest[1] - 0.012))


def hand_state(t: float, grip_origin: Vector, open_lift: float) -> tuple[Vector, Euler, float]:
    """Rig origin (the wrist), rotation and finger curl at time t (ms)."""
    reach = ease_out_cubic(span(t, M["reach"], M["grip"]))
    g = grip_state(t)
    c = finger_curl(t)
    loc = grip_origin.copy()
    # Open fingers reach further down than a fist: lift the hand so their tips rest on the surface
    # rather than through it, and let it sink as they close.
    loc.z += open_lift * (1 - clamp01((c - CURL_REST) / (1 - CURL_REST)))
    # Reach: from fully inside the opening down onto the surface, landing from above.
    loc.y += 1.95 * (1 - reach)
    loc.z += 0.22 * (1 - reach)
    # Grip: a small press as the fingers close.
    press = math.sin(math.pi * span(t, M["grip"], M["pull"]))
    loc.z -= 0.02 * press
    # Holds the fabric through the pull, so it travels with the grip.
    loc.y += g["dy"]
    loc.z += g["dz"]
    # Release: lets go and withdraws into the opening, accelerating.
    away = ease_in_cubic(span(t, M["release"], M["release"] + 230))
    loc.y += 1.6 * away
    loc.z += 0.12 * away
    pitch = math.radians(26 - 6 * reach - 8 * pull_progress(t) - 6 * away)
    yaw = math.radians(-3 * (1 - reach) + 4 * pull_progress(t))
    return loc, Euler((pitch, 0.0, yaw)), c


def animate(scene, rig, chains, curl_sign, grip_hook, feed_hook, surface):
    grip_origin = fist_contact(rig, chains, curl_sign, math.radians(20))
    open_origin = fist_contact(rig, chains, curl_sign, math.radians(20), CURL_REST)
    open_lift = max(open_origin.z - grip_origin.z, 0.0)
    for f in FRAMES:
        t = ms(f)
        loc, rot, c = hand_state(t, grip_origin, open_lift)
        rig.location = loc
        rig.rotation_euler = rot
        rig.keyframe_insert("location", frame=f)
        rig.keyframe_insert("rotation_euler", frame=f)
        pose_fingers(rig, chains, curl_sign, c)
        for chain in chains.values():
            for bone in chain:
                rig.pose.bones[bone].keyframe_insert("rotation_euler", frame=f)
        g = grip_state(t)
        grip_hook.location = (0.0, GRIP_Y + g["dy"], g["dz"])
        grip_hook.scale = (g["scale"],) * 3
        grip_hook.keyframe_insert("location", frame=f)
        grip_hook.keyframe_insert("scale", frame=f)
        feed_hook.location = (0.0, PATCH_Y[1] + g["feed"], 0.0)
        feed_hook.keyframe_insert("location", frame=f)
        for name in ("Fist", "Opening"):
            surface.modifiers[name].strength = g["hold"]
            surface.keyframe_insert(f'modifiers["{name}"].strength', frame=f)
    set_interpolation(rig, "LINEAR")
    set_interpolation(grip_hook, "LINEAR")
    set_interpolation(feed_hook, "LINEAR")
    set_interpolation(surface, "LINEAR")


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


def build():
    scene = reset_scene()
    setup_render(scene)
    make_camera(scene)
    make_lights(scene)
    grip_hook, feed_hook = make_grip_controls(scene)
    surface = make_surface(scene, grip_hook, feed_hook)
    rig, blobs, chains, curl_sign = build_hand(scene)
    animate(scene, rig, chains, curl_sign, grip_hook, feed_hook, surface)
    scene.frame_set(0)
    OUT.mkdir(parents=True, exist_ok=True)
    cloth = surface.modifiers["Cloth"]
    cloth.point_cache.use_disk_cache = False
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND), compress=True)
    write_markers()
    return scene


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


def write_markers():
    markers = {
        "fps": FPS,
        "frames": [FRAMES.start, FRAMES.stop - 1],
        "markers": {k: {"ms": v, "frame": round(v * FPS / 1000, 2)} for k, v in MARKERS_MS.items()},
        "pullDp": PULL_DP,
        "overpullDp": OVERPULL_DP,
    }
    (OUT / "markers.json").write_text(json.dumps(markers, indent=2) + "\n")


# ---------------------------------------------------------------------------------------------
# Rendering


def hand_objects():
    return [o for o in bpy.data.objects if o.name.startswith("HandBlob") or o.name == "Hand rig"]


def set_pass(scene, kind):
    """kind: beauty | surface (no hand) | shadow (hand casts, unseen) | hand (surface holdout)."""
    surface = bpy.data.objects["Surface"]
    surface.is_holdout = kind == "hand"
    for o in hand_objects():
        o.hide_render = kind == "surface"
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
    scene = bpy.context.scene
    simulate(scene)
    set_pass(scene, "beauty")
    scene.render.resolution_percentage = 50
    scene.cycles.samples = 32
    for name, f in (("reach-contact", 9), ("grip", 15), ("pull-mid", 22), ("release", 29), ("settle", 33)):
        scene.frame_set(f)
        render_to(scene, PREVIEW_DIR / f"{f:02d}-{name}.png")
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
    for o in hand_objects():
        o.hide_render = True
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
# Runtime atlases: sprite sheets the app steps through on its own timeline.
#
#   hand    a window that follows the hand, 2 px/dp; the app moves the window along the exported
#           track at display rate, so the hand glides even though its pose changes at 30 fps.
#   shadow  the same window, widened and extended below, 1 px/dp (it is soft).
#   folds   the whole frame, 1 px/dp, only the frames where the surface is not flat; the app
#           cross-fades neighbouring frames.

HAND_WIN = (180, 190)  # dp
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
    win_w, win_h = HAND_WIN
    hand_cells, hand_track, shadow_cells = [], [], []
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
    # Window bottom = wrist + reach, where reach covers the lowest fingertip of any frame.
    reach = max(boxes[f][3] / hand_px - wrist[f] for f in frames) + 6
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
    print(json.dumps({k: data[k] for k in ("hand", "shadow", "folds")}, default=str)[:2000])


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
        " * inside the 400 x 360 dp frame, one entry per atlas cell (30 fps from `firstFrame`).\n"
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
    if cmd in ("render", "all"):
        open_or_build()
        only = {int(x) for x in argv[1].split(",")} if len(argv) > 1 else None
        render_passes(only)
    if cmd in ("pack", "all"):
        open_or_build(render=False)
        pack()


main()
