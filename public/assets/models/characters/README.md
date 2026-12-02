# Characters (3D, from the illustrations)

`gnome.glb`, `boy.glb`, `woman.glb`, `leaflady.glb`, `elder.glb` — built in Blender 5.3 (`bpy`) by
`scripts/blender/make_characters.py`. Feet on y = 0, facing +Z, real-world size in metres
(1.10 / 1.15 / 1.55 / 1.85 / 2.10 m). Flat painterly colours (PBR, no shine) plus a thick ink outline made
as an inverted-hull mesh named `Outline` (single-sided material: needs back-face culling, the default in three.js).

Regenerate:  `pip install bpy pillow` then `python scripts/blender/make_characters.py`
(`--only gnome,boy` for some; `--out DIR`). Preview sheet: `docs/characters-preview.png`.

Not done yet: skeleton/animation, meshopt compression (files are 0.5-1 MB, 25-50k triangles incl. outline;
run gltf-transform `optimize --compress meshopt` for Quest), hand-painted paper texture.
