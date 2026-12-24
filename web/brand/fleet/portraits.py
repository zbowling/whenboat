"""Render transparent miniature portraits from the same meshes as Quest."""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

source, output = map(Path, sys.argv[sys.argv.index("--") + 1:])
output.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 24
scene.cycles.use_denoising = True
scene.render.film_transparent = True
scene.render.resolution_x = 480
scene.render.resolution_y = 312
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.world = bpy.data.worlds.new("Sky")
scene.world.color = (.67, .82, 1)
bpy.ops.object.light_add(type="AREA", location=(-2, -2, 4))
light = bpy.context.object
light.data.energy = 390
light.data.shape = "DISK"
light.data.size = 3.6
bpy.ops.object.camera_add(location=(0, -4.55, 2.1))
cam = bpy.context.object
cam.rotation_euler = (Vector((0, 0, .125)) - cam.location).to_track_quat("-Z", "Y").to_euler()
cam.data.type = "ORTHO"
cam.data.ortho_scale = 1.115
scene.camera = cam
for asset in sorted(source.glob("*.glb")):
    if asset.stem in {"bay", "selection", "dot"}:
        continue
    bpy.ops.import_scene.gltf(filepath=str(asset.absolute()))
    obj = bpy.context.selected_objects[0]
    obj.rotation_mode = "XYZ"
    obj.rotation_euler.z = math.radians(-112)
    scene.render.filepath = str((output / (asset.stem + ".png")).absolute())
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(obj, do_unlink=True)
