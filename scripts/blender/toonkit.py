"""
Shared helpers for building the Tervete characters in Blender (bpy), in the style of the illustrations:
soft rounded forms, flat painterly colours, a thick dark ink outline (inverted hull), no specular shine.

Everything is built with bmesh in WORLD coordinates (feet on z=0, character faces -Y in Blender, which
becomes +Z in glTF) so that each part can be merged by material and still outlined evenly.
"""
import math
import random
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

INK = "#241812"


def lin(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex2lin(h):
    h = h.lstrip("#")
    return tuple(lin(int(h[i:i + 2], 16)) for i in (0, 2, 4)) + (1.0,)


_MATS = {}


def mat(name, hexcol, rough=0.92, emit=0.0, cull=True):
    key = (name, hexcol, rough, emit)
    if key in _MATS:
        return _MATS[key]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = hex2lin(hexcol)
    bsdf.inputs["Roughness"].default_value = rough
    for k in ("Specular IOR Level", "Specular"):
        if k in bsdf.inputs:
            bsdf.inputs[k].default_value = 0.0
    if emit:
        for k in ("Emission Color", "Emission"):
            if k in bsdf.inputs:
                bsdf.inputs[k].default_value = hex2lin(hexcol)
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emit
    m.use_backface_culling = False
    _MATS[key] = m
    return m


# ── parts registry ──────────────────────────────────────────────────────────────

class Builder:
    def __init__(self, name, outline=0.010):
        self.name = name
        self.outline = outline
        self.parts = []  # (group, material, has_outline, smooth, bmesh)

    def add(self, bm, group, material, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), outline=True, smooth=True):
        m = Matrix.Translation(Vector(loc)) @ Euler(rot, "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal(Vector((*scale, 1)))
        bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        for f in bm.faces:
            f.smooth = smooth
        self.parts.append((group, material, outline, smooth, bm))
        return bm

    # primitive shortcuts -------------------------------------------------------
    def sphere(self, group, material, loc, s=(1, 1, 1), rot=(0, 0, 0), seg=20, rings=12, **kw):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
        return self.add(bm, group, material, loc, rot, s, **kw)

    def cone(self, group, material, loc, r1, r2, h, rot=(0, 0, 0), seg=20, cap=True, scale=(1, 1, 1), **kw):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=seg, radius1=r1, radius2=r2, depth=h)
        return self.add(bm, group, material, loc, rot, scale, **kw)

    def cube(self, group, material, loc, s, rot=(0, 0, 0), **kw):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        return self.add(bm, group, material, loc, rot, s, **kw)

    def torus(self, group, material, loc, R, r, rot=(0, 0, 0), major=28, minor=8, scale=(1, 1, 1), **kw):
        bm = bmesh.new()
        verts = []
        for i in range(major):
            a = 2 * math.pi * i / major
            ring = []
            for j in range(minor):
                b = 2 * math.pi * j / minor
                rr = R + r * math.cos(b)
                ring.append(bm.verts.new((rr * math.cos(a), rr * math.sin(a), r * math.sin(b))))
            verts.append(ring)
        for i in range(major):
            for j in range(minor):
                bm.faces.new((verts[i][j], verts[(i + 1) % major][j], verts[(i + 1) % major][(j + 1) % minor], verts[i][(j + 1) % minor]))
        return self.add(bm, group, material, loc, rot, scale, **kw)

    def tube(self, group, material, pts, radii, seg=8, closed_ends=True, samples=3, **kw):
        """Smooth swept tube along a Catmull-Rom curve through pts. radii: float or list (per point)."""
        pts = [Vector(p) for p in pts]
        if not isinstance(radii, (list, tuple)):
            radii = [radii] * len(pts)
        path, rad = catmull(pts, radii, samples)
        bm = bmesh.new()
        rings = []
        prev_n = None
        for i, p in enumerate(path):
            t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            if prev_n is None:
                ref = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
                n = t.cross(ref).normalized()
            else:
                n = (prev_n - t * prev_n.dot(t)).normalized()
            prev_n = n
            b = t.cross(n).normalized()
            ring = []
            for j in range(seg):
                a = 2 * math.pi * j / seg
                ring.append(bm.verts.new(p + (n * math.cos(a) + b * math.sin(a)) * rad[i]))
            rings.append(ring)
        for i in range(len(rings) - 1):
            for j in range(seg):
                bm.faces.new((rings[i][j], rings[i][(j + 1) % seg], rings[i + 1][(j + 1) % seg], rings[i + 1][j]))
        if closed_ends:
            bm.faces.new(rings[0][::-1])
            bm.faces.new(rings[-1])
        return self.add(bm, group, material, **kw)

    def leaf(self, group, material, loc, rot, length=0.2, width=0.1, droop=0.25, fold=0.18, **kw):
        bm = bmesh.new()
        N = 5
        rows = []
        for i in range(N + 1):
            t = i / N
            w = (math.sin(math.pi * (0.06 + 0.94 * t) ** 0.85)) * width * 0.5
            y = t * length
            z = -droop * length * t * t
            rows.append([
                bm.verts.new((-w, y, z + fold * w * 0.0 + fold * w)),
                bm.verts.new((0, y, z)),
                bm.verts.new((w, y, z + fold * w)),
            ])
        for i in range(N):
            for j in range(2):
                bm.faces.new((rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]))
        return self.add(bm, group, material, loc, rot, (1, 1, 1), **kw)

    def lump(self, group, material, loc, r, seed=0, rough=0.35, seg=16, rings=10, s=(1, 1, 1), **kw):
        """Lumpy blob (moss, hair clumps)."""
        rnd = random.Random(seed)
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        for v in bm.verts:
            v.co *= 1.0 + rnd.uniform(-rough, rough) * 0.5
        return self.add(bm, group, material, loc, (0, 0, 0), tuple(r * x for x in s), **kw)

    # finalize --------------------------------------------------------------------
    def build(self, parent_scale=1.0):
        """Merge parts by (group, material), add the ink shells, return list of objects."""
        groups = {}
        for group, material, has_outline, smooth, bm in self.parts:
            groups.setdefault((group, material), []).append((has_outline, bm))
        coll = bpy.data.collections.new(self.name)
        bpy.context.scene.collection.children.link(coll)
        objs = []
        outline_bm = bmesh.new()
        ink = mat("Ink", INK, rough=1.0)
        ink.use_backface_culling = True
        for (group, material), items in groups.items():
            merged = bmesh.new()
            for has_outline, bm in items:
                me = bpy.data.meshes.new("tmp")
                bm.to_mesh(me)
                merged.from_mesh(me)
                bpy.data.meshes.remove(me)
                if has_outline:
                    shell = bm.copy()
                    bmesh.ops.recalc_face_normals(shell, faces=shell.faces)
                    shell.normal_update()
                    for v in shell.verts:
                        v.co += v.normal * self.outline
                    bmesh.ops.reverse_faces(shell, faces=shell.faces)  # inverted hull: only its far side shows
                    me = bpy.data.meshes.new("tmp")
                    shell.to_mesh(me)
                    shell.free()
                    outline_bm.from_mesh(me)
                    bpy.data.meshes.remove(me)
            mesh = bpy.data.meshes.new(f"{group}.{material.name}")
            merged.to_mesh(mesh)
            merged.free()
            mesh.materials.append(material)
            ob = bpy.data.objects.new(f"{group}", mesh)
            coll.objects.link(ob)
            objs.append(ob)
        # ink shell: one object, solidified outward with flipped normals, front faces culled
        mesh = bpy.data.meshes.new("Outline")
        outline_bm.to_mesh(mesh)
        outline_bm.free()
        mesh.materials.append(ink)
        ob = bpy.data.objects.new("Outline", mesh)
        coll.objects.link(ob)
        objs.append(ob)
        return coll, objs


def catmull(pts, radii, samples):
    out, rad = [], []
    n = len(pts)
    P = [pts[0] * 2 - pts[1]] + pts + [pts[-1] * 2 - pts[-2]]
    R = [radii[0]] + list(radii) + [radii[-1]]
    for i in range(1, n):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for s in range(samples):
            t = s / samples
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
            rad.append(R[i] + (R[i + 1] - R[i]) * t)
    out.append(pts[-1])
    rad.append(radii[-1])
    return out, rad


def surface_y(rx, ry, rz, x, z):
    """Front (-Y) surface of an ellipsoid at offset (x, z) from its centre."""
    q = 1 - (x / rx) ** 2 - (z / rz) ** 2
    return -ry * math.sqrt(max(q, 0.0))
