"""
Builds the Tervete characters in Blender and exports GLB files for the WebXR app.

  python scripts/blender/make_characters.py [--only gnome,boy] [--out DIR] [--preview DIR]

Needs Blender's Python module:  pip install bpy   (or run with  blender -b -P scripts/blender/make_characters.py -- ...)
"""
import argparse
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
import characters  # noqa: E402
import preview  # noqa: E402

# Final standing height in metres (hat/antlers included).
HEIGHTS = {"gnome": 1.10, "boy": 1.15, "woman": 1.55, "leaflady": 1.85, "elder": 2.10}
BUILDERS = {"gnome": characters.gnome, "boy": characters.boy}
for _n in ("woman", "leaflady", "elder"):
    if hasattr(characters, _n):
        BUILDERS[_n] = getattr(characters, _n)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--out", default=os.path.join(HERE, "..", "..", "public", "assets", "models", "characters"))
    ap.add_argument("--preview", default="")
    ap.add_argument("--views", default="0")
    ap.add_argument("--no-export", action="store_true")
    a = ap.parse_args(argv)
    names = [n for n in (a.only.split(",") if a.only else BUILDERS) if n]
    os.makedirs(a.out, exist_ok=True)
    cam = preview.setup_scene() if a.preview else None
    for n in names:
        b = BUILDERS[n]()
        coll, objs = b.build()
        # normalise: scale to target height, origin at the feet
        zs = [(o.matrix_world @ Vector(c)).z for o in objs for c in o.bound_box]
        lo, hi = min(zs), max(zs)
        k = HEIGHTS[n] / (hi - lo)
        for o in objs:
            o.scale = (k, k, k)
            o.location.z = -lo * k  # feet exactly on the floor
        bpy.context.view_layer.update()
        if not a.no_export:
            for o in bpy.context.scene.objects:
                o.select_set(False)
            for o in objs:
                o.select_set(True)
            bpy.ops.export_scene.gltf(
                filepath=os.path.join(a.out, f"{n}.glb"), export_format="GLB", use_selection=True, export_apply=True,
                export_yup=True, export_materials="EXPORT", export_image_format="AUTO",
                export_cameras=False, export_lights=False, export_extras=False,
            )
        if a.preview:
            preview.cull_ink()
            os.makedirs(a.preview, exist_ok=True)
            for v in [float(x) for x in a.views.split(",")]:
                preview.shoot(cam, os.path.join(a.preview, f"{n}_{int(v):03d}.png"), objs, az=v)
        # hide so the next character renders alone
        for o in objs:
            o.hide_render = True
            o.hide_viewport = True


main()
