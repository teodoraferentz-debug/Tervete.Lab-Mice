# 3D models

Everything here is loaded by `src/three/forest/` and is optimised for a Meta Quest 1 (meshopt-compressed GLB,
WebP textures, a few thousand triangles each).

## Characters (`characters/`)

The team's Blender models, exported as GLB and decimated (about 100-150 KB each): `annele`, `spriditis`, `rukis`,
`forest-mother`, `forest-king`. Registry: `src/content/characters.ts`. Sikstulis (Touch) and Lutausis (Hearing) are
not here yet: add `characters/<file>.glb` and a registry entry and they appear in their scenes. Face parts are found by
their material names (`Ink`, `EyeShine`, `MouthLine`, `Mouth`, `Tongue`, `Teeth`, `Butterfly`) so they can blink and
talk; keep those names when exporting.

## Forest set dressing (CC0, Poly Haven)

`pine_sapling_small`, `fir_sapling`, `fern_02`, `rock_moss_set_01`, `tree_stump_01`, `Lantern_01`, plus the
skybox (`../env/forest-sky.jpg`, from the HDRI "Misty Pines") and the ground, bark and plank textures
(`../textures/`). All CC0 (public domain), from polyhaven.com. They were decimated (gltf-transform simplify)
and resized for the headset; the original assets are not in this repository. Everything else (mushrooms,
basket, props, leaves) is built in code.
