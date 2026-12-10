"""Studio lighting for the 3D card, baked in Blender.

Two outputs, both reproducible from this file:

  env        assets/models/card/card-env.jpg: a 1024 × 512 equirectangular reflection map in
             three.js orientation (see THREE_TO_BLENDER). The app uses it as the scene
             environment, so the chip and the card's sheen reflect soft studio light as it turns.
  turntable  motion/card/renders/: a hero still and a 360° turntable of the card lit by the same
             studio, for the README and design review.

Run headless, with factory settings so the user's own Blender setup is never touched:

  /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \\
      --python-exit-code 1 --python motion/blender/card_studio.py -- env
  ... -- hero        (the still only)
  ... -- turntable   (the still and 72 frames)

Why not blender-mcp: its tools edit a live scene but cannot render, export or set up a world
without its Allow Python switch, and a bake should be reproducible from a file anyway.
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

REPO = Path(__file__).resolve().parents[2]
CARD_DIR = REPO / "assets" / "models" / "card"
RENDER_DIR = REPO / "motion" / "card" / "renders"

ENV_SIZE = (1024, 512)
# Distance of the light panels from the card, in Blender units (the card is 1.9 wide).
PANEL_DISTANCE = 10.0


def three_to_blender(v: tuple[float, float, float]) -> Vector:
    """three.js is Y-up with the camera on +Z; Blender is Z-up. Checked by rendering coloured
    markers on ±X, +Y and ±Z and finding them where three's equirect mapping puts them."""
    x, y, z = v
    return Vector((x, -z, y))


# The studio, in three.js directions from the card (front faces +Z, towards the viewer).
# At rest the card's face mirrors the area around +Z; tilting it a few degrees sweeps the
# reflection across the panels' soft edges.
WORLD = {"zenith": (0.30, 0.33, 0.38), "horizon": (0.15, 0.16, 0.19), "nadir": (0.035, 0.04, 0.05)}
PANELS = [
    # name, direction, width, height (units at PANEL_DISTANCE), colour, strength, edge softness
    # A broad softbox just above and left of the viewer: at rest the chip mirrors its bright
    # centre; a few degrees of turn slide its soft edge across.
    ("Key softbox", (-0.12, 0.12, 0.98), 10.0, 7.0, (1.0, 0.97, 0.93), 1.0, 0.5),
    ("Strip right", (0.62, 0.05, 0.78), 1.1, 9.0, (0.86, 0.92, 1.0), 0.95, 0.45),
    ("Kicker left", (-0.78, -0.05, 0.62), 0.9, 6.0, (1.0, 0.95, 0.9), 0.7, 0.5),
    ("Top fill", (0.0, 0.92, 0.38), 9.0, 5.0, (0.9, 0.93, 1.0), 0.4, 0.5),
]
# Behind the card stays dark, so its edges read against it.


def reset_scene() -> bpy.types.Scene:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    # Standard keeps colours as authored; AgX would wash the panels towards white.
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    return scene


def gradient_world(scene: bpy.types.Scene) -> None:
    world = bpy.data.worlds.new("Studio")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    coords = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    bg = nt.nodes.new("ShaderNodeBackground")
    out = nt.nodes.new("ShaderNodeOutputWorld")
    # Generated coordinates of the world are the view direction; Z is up in Blender.
    map_range = nt.nodes.new("ShaderNodeMapRange")
    map_range.inputs["From Min"].default_value = -1.0
    map_range.inputs["From Max"].default_value = 1.0
    nt.links.new(coords.outputs["Generated"], sep.inputs[0])
    nt.links.new(sep.outputs["Z"], map_range.inputs["Value"])
    nt.links.new(map_range.outputs["Result"], ramp.inputs["Fac"])
    stops = ramp.color_ramp.elements
    stops[0].position, stops[0].color = 0.0, (*WORLD["nadir"], 1)
    stops[1].position, stops[1].color = 1.0, (*WORLD["zenith"], 1)
    mid = stops.new(0.5)
    mid.color = (*WORLD["horizon"], 1)
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])


def soft_panel(name, direction, width, height, color, strength, softness) -> None:
    """An emissive rectangle facing the card, fading out towards its edges like a diffused softbox."""
    d = three_to_blender(direction).normalized()
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=d * PANEL_DISTANCE)
    panel = bpy.context.active_object
    panel.name = name
    panel.scale = (width, height, 1.0)
    # Face the card (local +Z towards it) with the panel's height running up the world.
    panel.rotation_euler = (-d).to_track_quat("Z", "Y").to_euler()

    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    uv = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(uv.outputs["UV"], sep.inputs[0])

    def edge(axis_output):
        # min(t, 1 - t), then smoothstep from 0 to `softness / 2`.
        inv = nt.nodes.new("ShaderNodeMath")
        inv.operation = "SUBTRACT"
        inv.inputs[0].default_value = 1.0
        nt.links.new(axis_output, inv.inputs[1])
        low = nt.nodes.new("ShaderNodeMath")
        low.operation = "MINIMUM"
        nt.links.new(axis_output, low.inputs[0])
        nt.links.new(inv.outputs[0], low.inputs[1])
        smooth = nt.nodes.new("ShaderNodeMapRange")
        smooth.interpolation_type = "SMOOTHSTEP"
        smooth.inputs["From Min"].default_value = 0.0
        smooth.inputs["From Max"].default_value = softness / 2
        nt.links.new(low.outputs[0], smooth.inputs["Value"])
        return smooth.outputs["Result"]

    falloff = nt.nodes.new("ShaderNodeMath")
    falloff.operation = "MULTIPLY"
    nt.links.new(edge(sep.outputs["X"]), falloff.inputs[0])
    nt.links.new(edge(sep.outputs["Y"]), falloff.inputs[1])
    # Fade to transparent, not to black, so the edges melt into the world behind the panel.
    emission = nt.nodes.new("ShaderNodeEmission")
    emission.inputs["Color"].default_value = (*color, 1)
    emission.inputs["Strength"].default_value = strength
    transparent = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(falloff.outputs[0], mix.inputs["Fac"])
    nt.links.new(transparent.outputs[0], mix.inputs[1])
    nt.links.new(emission.outputs[0], mix.inputs[2])
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    panel.data.materials.append(mat)
    # Lights the card through reflections and as a source, but never casts a shadow on itself.
    panel.visible_shadow = False


def build_studio(scene: bpy.types.Scene) -> None:
    gradient_world(scene)
    for panel in PANELS:
        soft_panel(*panel)


def bake_env(scene: bpy.types.Scene) -> Path:
    cam_data = bpy.data.cameras.new("Env camera")
    cam_data.type = "PANO"
    cam_data.panorama_type = "EQUIRECTANGULAR"
    cam = bpy.data.objects.new("Env camera", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    # With this rotation the image matches three.js's equirect mapping (u = 0.5 looks down +X).
    cam.rotation_euler = (math.radians(90), 0, math.radians(-90))
    scene.cycles.samples = 64
    scene.render.resolution_x, scene.render.resolution_y = ENV_SIZE
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 90
    target = CARD_DIR / "card-env.jpg"
    scene.render.filepath = str(target)
    bpy.ops.render.render(write_still=True)
    return target


def import_card(scene: bpy.types.Scene) -> bpy.types.Object:
    bpy.ops.import_scene.gltf(filepath=str(CARD_DIR / "card.glb"))
    # The importer selects what it added; the studio's light panels are meshes too.
    card = next(o for o in bpy.context.selected_objects if o.type == "MESH")
    mat = bpy.data.materials.new("Card")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    base = nt.nodes.new("ShaderNodeTexImage")
    base.image = bpy.data.images.load(str(CARD_DIR / "card-base-color.jpg"))
    mr = nt.nodes.new("ShaderNodeTexImage")
    mr.image = bpy.data.images.load(str(CARD_DIR / "card-metal-roughness.png"))
    mr.image.colorspace_settings.name = "Non-Color"
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(base.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(mr.outputs["Color"], sep.inputs["Color"])
    # glTF packing: G = roughness, B = metalness.
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    card.data.materials.clear()
    card.data.materials.append(mat)
    for poly in card.data.polygons:
        poly.use_smooth = True
    return card


def render_turntable(scene: bpy.types.Scene, frames: int = 72) -> None:
    card = import_card(scene)
    pivot = bpy.data.objects.new("Pivot", None)
    scene.collection.objects.link(pivot)
    card.parent = pivot
    cam_data = bpy.data.cameras.new("Camera")
    cam_data.lens = 85
    cam = bpy.data.objects.new("Camera", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    # Front of the card faces Blender -Y (three's +Z); look at it slightly from above, far enough
    # back that the card keeps a margin in the 3:2 frame as it turns.
    cam.location = three_to_blender((0, 0.7, 6.6))
    cam.rotation_euler = (Vector((0, 0, 0)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.cycles.samples = 48
    scene.render.resolution_x, scene.render.resolution_y = 960, 640
    # Transparent, so the still sits on GitHub's light or dark page; the turntable is composited
    # onto the app's dark background when encoded. The studio carries no ambient fill (the app adds
    # its own), so open up one stop to show the face near its designed colours.
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.exposure = 1.0
    scene.render.image_settings.file_format = "PNG"
    RENDER_DIR.mkdir(parents=True, exist_ok=True)

    pivot.rotation_euler = (0, 0, math.radians(-10))
    scene.render.filepath = str(RENDER_DIR / "card-hero.png")
    bpy.ops.render.render(write_still=True)

    if frames == 0:
        return
    frames_dir = RENDER_DIR / "turntable-frames"
    frames_dir.mkdir(exist_ok=True)
    for i in range(frames):
        pivot.rotation_euler = (0, 0, 2 * math.pi * i / frames)
        scene.render.filepath = str(frames_dir / f"{i:03d}.png")
        bpy.ops.render.render(write_still=True)


def main() -> None:
    mode = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "env"
    scene = reset_scene()
    build_studio(scene)
    if mode == "env":
        print("ENV", bake_env(scene))
    elif mode in ("hero", "turntable"):
        render_turntable(scene, frames=0 if mode == "hero" else 72)
        print(mode.upper(), RENDER_DIR)
    else:
        raise SystemExit(f"unknown mode {mode!r}; use env, hero or turntable")


main()
