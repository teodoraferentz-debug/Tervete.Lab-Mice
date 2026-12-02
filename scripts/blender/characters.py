"""Character builders. Each returns a Builder; units are arbitrary and normalised to a target height on export."""
import math
import random
import bpy
from toonkit import Builder, mat, surface_y

PI = math.pi


def face(b, c, rx, ry, rz, skin, eye_sep=0.40, eye_z=0.05, eye_r=0.085, look=(0, 0), brow="#6a4a30", cheeks=True,
         nose=True, mouth="smile", brow_tilt=0.0, eye_scale=(1, 0.55, 1.15), nose_col=None):
    """Eyes, brows, nose, cheeks and mouth on an ellipsoid head centred at c with radii rx, ry, rz."""
    ink = mat("Ink", "#241812", rough=1.0)
    white = mat("EyeShine", "#ffffff", rough=0.6, emit=0.6)
    cx, cy, cz = c
    for s in (-1, 1):
        x = s * eye_sep * rx
        z = eye_z * rz
        y = surface_y(rx, ry, rz, x, z)
        b.sphere("Face", ink, (cx + x + look[0] * 0.01, cy + y + eye_r * rx * 0.05, cz + z), (eye_r * rx, eye_r * rx * 0.6, eye_r * rx * eye_scale[2]), outline=False, seg=14, rings=8)
        b.sphere("Face", white, (cx + x + eye_r * rx * 0.28, cy + y - eye_r * rx * 0.42, cz + z + eye_r * rx * 0.42), (eye_r * rx * 0.28,) * 3, outline=False, seg=8, rings=6)
        # brow
        bz = z + eye_r * rz * 3.3
        pts = [(cx + x - s * 0.20 * rx, cy + surface_y(rx, ry, rz, x - s * 0.20 * rx, bz) + 0.002, cz + bz - brow_tilt * s * -0.02),
               (cx + x, cy + surface_y(rx, ry, rz, x, bz + 0.012 * rz) + 0.002, cz + bz + 0.012 * rz),
               (cx + x + s * 0.20 * rx, cy + surface_y(rx, ry, rz, x + s * 0.20 * rx, bz) + 0.002, cz + bz - 0.01 * rz + brow_tilt * s * 0.02)]
        b.tube("Face", mat("Brow", brow, rough=1.0), pts, [0.011 * rx, 0.014 * rx, 0.010 * rx], seg=6, outline=False)
        if cheeks:
            xx = s * 0.62 * rx
            zz = -0.30 * rz
            yy = surface_y(rx, ry, rz, xx, zz)
            b.sphere("Face", mat("Cheek", "#e8847c", rough=1.0), (cx + xx, cy + yy + 0.004, cz + zz), (0.17 * rx, 0.05 * rx, 0.12 * rz), outline=False, seg=12, rings=8)
    if nose:
        zz = -0.18 * rz
        yy = surface_y(rx, ry, rz, 0, zz)
        b.sphere("Face", nose_col or skin, (cx, cy + yy - 0.03 * rx, cz + zz), (0.11 * rx, 0.10 * rx, 0.09 * rx), seg=14, rings=10)
    zz = -0.52 * rz
    yy = surface_y(rx, ry, rz, 0, zz)
    if mouth == "open":
        b.sphere("Face", mat("Mouth", "#5a1c1c", rough=1.0), (cx, cy + yy + 0.004, cz + zz), (0.26 * rx, 0.06 * rx, 0.14 * rz), outline=False, seg=16, rings=10)
        b.sphere("Face", mat("Tongue", "#d9626a", rough=1.0), (cx, cy + yy - 0.002, cz + zz - 0.07 * rz), (0.14 * rx, 0.04 * rx, 0.06 * rz), outline=False, seg=10, rings=6)
        b.sphere("Face", mat("Teeth", "#f5efe0", rough=1.0), (cx, cy + yy - 0.004, cz + zz + 0.10 * rz), (0.20 * rx, 0.03 * rx, 0.04 * rz), outline=False, seg=10, rings=6)
    elif mouth == "smile":
        pts = [(cx - 0.20 * rx, cy + surface_y(rx, ry, rz, -0.2 * rx, zz + 0.05 * rz) + 0.003, cz + zz + 0.05 * rz),
               (cx, cy + surface_y(rx, ry, rz, 0, zz - 0.02 * rz) + 0.003, cz + zz - 0.02 * rz),
               (cx + 0.20 * rx, cy + surface_y(rx, ry, rz, 0.2 * rx, zz + 0.05 * rz) + 0.003, cz + zz + 0.05 * rz)]
        b.tube("Face", mat("MouthLine", "#6a2b25", rough=1.0), pts, 0.011 * rx, seg=6, outline=False)
    elif mouth == "grave":
        pts = [(cx - 0.16 * rx, cy + surface_y(rx, ry, rz, -0.16 * rx, zz) + 0.003, cz + zz),
               (cx, cy + surface_y(rx, ry, rz, 0, zz) + 0.003, cz + zz + 0.01 * rz),
               (cx + 0.16 * rx, cy + surface_y(rx, ry, rz, 0.16 * rx, zz) + 0.003, cz + zz)]
        b.tube("Face", mat("MouthLine", "#6a2b25", rough=1.0), pts, 0.010 * rx, seg=6, outline=False)


def ear(b, c, side, skin, r=0.07, tip=0.12):
    x, y, z = c
    b.sphere("Head", skin, (x + side * r * 0.9, y, z), (r * 0.5, r * 0.9, r * 1.3), rot=(0, side * 0.6, 0), seg=12, rings=8)
    b.cone("Head", skin, (x + side * (r * 1.7), y, z + r * 1.0), r * 0.55, 0.0, tip, rot=(0, side * 1.0, 0), seg=10)


def hand(b, p, skin, r=0.045, s=(1, 0.9, 1.1)):
    b.sphere("Hands", skin, p, tuple(r * x for x in s), seg=14, rings=10)


def fingers(b, p, skin, dirv=(0, -1, 0), n=4, r=0.014, l=0.05, spread=0.02):
    # Chunky cartoon fingers as small capsules.
    import mathutils
    d = mathutils.Vector(dirv).normalized()
    side = d.cross(mathutils.Vector((0, 0, 1))).normalized()
    for i in range(n):
        o = (i - (n - 1) / 2) * spread
        a = mathutils.Vector(p) + side * o
        e = a + d * l
        b.tube("Hands", skin, [a, (a + e) / 2, e], [r, r, r * 0.85], seg=6, samples=2)


def mitt(b, p, skin, r, dirv):
    """A chunky cartoon hand: palm + four short fat fingers + thumb. dirv = direction the fingers point."""
    import mathutils
    d = mathutils.Vector(dirv).normalized()
    up = mathutils.Vector((0, 0, 1)) if abs(d.z) < 0.9 else mathutils.Vector((1, 0, 0))
    side = d.cross(up).normalized()
    nrm = side.cross(d).normalized()
    c = mathutils.Vector(p)
    b.sphere("Hands", skin, c, (r, r * 0.8, r * 0.9), seg=12, rings=8)
    for i in range(4):
        o = (i - 1.5) * r * 0.5
        a = c + side * o + d * r * 0.6
        e = a + d * r * (1.0 - 0.1 * abs(i - 1.5)) + nrm * r * 0.15
        b.tube("Hands", skin, [a, (a + e) / 2, e], [r * 0.24, r * 0.23, r * 0.2], seg=6, samples=2)
    a = c + side * r * 0.8 + d * r * 0.1
    e = a + side * r * 0.55 + d * r * 0.7
    b.tube("Hands", skin, [a, (a + e) / 2, e], [r * 0.26, r * 0.24, r * 0.2], seg=6, samples=2)


def flower(b, loc, r, normal, petal, center, petals=6, rot_spin=0.0):
    import bmesh as _bm
    import mathutils
    eul = mathutils.Vector(normal).normalized().to_track_quat("Z", "Y").to_euler()
    pb = _bm.new()
    for k in range(petals):
        a = rot_spin + 2 * PI * k / petals
        q = _bm.new()
        _bm.ops.create_uvsphere(q, u_segments=8, v_segments=6, radius=1.0)
        _bm.ops.transform(q, matrix=mathutils.Matrix.Translation((r * 0.55 * math.cos(a), r * 0.55 * math.sin(a), 0)) @ mathutils.Matrix.Rotation(a, 4, "Z") @ mathutils.Matrix.Diagonal((r * 0.40, r * 0.22, r * 0.07, 1)), verts=q.verts)
        me = bpy.data.meshes.new("t")
        q.to_mesh(me)
        pb.from_mesh(me)
        bpy.data.meshes.remove(me)
        q.free()
    b.add(pb, "Flowers", petal, loc=loc, rot=tuple(eul), outline=True)
    b.sphere("Flowers", center, loc, (r * 0.28, r * 0.28, r * 0.17), rot=tuple(eul), seg=10, rings=6, outline=False)
    # nudge the centre out along the normal
    return


def hat_cone(b, group, material, base_c, r, h, bend=(0.0, 0.0), seg=28, rings=10, floppy=0.0, tilt=0.0, ox=0.0):
    """Pointed soft hat. Bends along +x / +y as it rises."""
    import bmesh
    bm = bmesh.new()
    verts = []
    for i in range(rings + 1):
        t = i / rings
        rr = r * (1 - t) ** 0.85 + 0.012
        ring = []
        for j in range(seg):
            a = 2 * PI * j / seg
            wob = 1 + 0.045 * math.sin(a * 5 + t * 3) * (1 - t)
            x = rr * math.cos(a) * wob + bend[0] * t ** 2.1
            y = rr * math.sin(a) * wob * 1.0 + bend[1] * t ** 2.1
            z = h * t - floppy * t * t * 0.0
            ring.append(bm.verts.new((x, y, z)))
        verts.append(ring)
    for i in range(rings):
        for j in range(seg):
            bm.faces.new((verts[i][j], verts[i][(j + 1) % seg], verts[i + 1][(j + 1) % seg], verts[i + 1][j]))
    bm.faces.new(verts[0][::-1])
    b.add(bm, group, material, loc=base_c, rot=(0, tilt, 0))


# ────────────────────────────────────────────────────────────────────────────────
# 1. The gnome with the berry basket (Rūķītis)
# ────────────────────────────────────────────────────────────────────────────────

def gnome():
    b = Builder("gnome", outline=0.011)
    skin = mat("Skin", "#f3c9a0")
    hat = mat("HatRed", "#c9453a")
    hair = mat("Hair", "#80593a")
    tunic = mat("Tunic", "#b8651f")
    trousers = mat("Trousers", "#dccfb2")
    boot = mat("Boots", "#7a573b")
    belt = mat("Belt", "#4c3a2b")
    wood = mat("Basket", "#c9a25e", rough=1.0)
    wood2 = mat("BasketDark", "#9b7440", rough=1.0)

    # boots + legs
    for s in (-1, 1):
        b.sphere("Boots", boot, (s * 0.15, -0.045, 0.085), (0.125, 0.185, 0.095), seg=18, rings=10)
        b.cone("Boots", boot, (s * 0.15, 0.03, 0.225), 0.09, 0.105, 0.20, seg=18, scale=(1, 0.95, 1))
        b.torus("Boots", boot, (s * 0.15, 0.03, 0.325), 0.10, 0.022, scale=(1, 0.95, 1), major=20, minor=6)
        b.cone("Trousers", trousers, (s * 0.145, 0.02, 0.43), 0.105, 0.115, 0.18, seg=18)
    # tunic: pear body + short flared skirt
    b.sphere("Tunic", tunic, (0, 0.0, 0.68), (0.33, 0.28, 0.32), seg=24, rings=14)
    b.cone("Tunic", tunic, (0, 0.0, 0.50), 0.36, 0.28, 0.26, seg=26, scale=(1, 0.85, 1))
    b.torus("Belt", belt, (0, -0.005, 0.585), 0.285, 0.022, scale=(1, 0.88, 1), major=30, minor=6)
    b.cube("Belt", mat("Buckle", "#cfa24a", rough=0.5), (0.0, -0.255, 0.585), (0.05, 0.02, 0.05), outline=False)
    # collar
    b.torus("Tunic", tunic, (0, -0.02, 0.86), 0.12, 0.04, major=22, minor=6, scale=(1, 0.9, 1))
    for z in (0.80, 0.70):
        b.sphere("Buttons", mat("Button", "#5a3a1c", rough=0.7), (0.0, surface_y(0.33, 0.28, 0.32, 0, z - 0.68) , z), (0.022, 0.012, 0.022), outline=False, seg=10, rings=6)

    # head + hair + ears
    hc = (0, -0.02, 1.12)
    R = (0.32, 0.29, 0.30)
    b.sphere("Head", skin, hc, R, seg=30, rings=18)
    for s in (-1, 1):
        ear(b, (hc[0] + s * R[0] * 0.92, hc[1] + 0.02, hc[2] - 0.02), s, skin, r=0.075, tip=0.13)
    face(b, hc, *R, skin, eye_sep=0.40, eye_z=-0.02, eye_r=0.10, mouth="open", nose=True)
    # messy hair: clumps framing the face under the hat
    rnd = random.Random(4)
    for i in range(26):
        a = PI * (0.05 + 0.9 * i / 25) + PI
        x = math.cos(a) * R[0] * 0.98
        y = math.sin(a) * R[1] * 0.35 + 0.015
        z = hc[2] + R[2] * (0.50 + 0.10 * math.sin(i * 1.7)) - abs(math.cos(a)) * 0.05
        b.sphere("Hair", hair, (hc[0] + x, hc[1] + y - 0.14 * abs(math.sin(a)) - 0.04, z + 0.02), (0.075, 0.07, 0.10), rot=(rnd.uniform(-.4, .4), rnd.uniform(-.5, .5), a), seg=10, rings=7)
    for s in (-1, 1):
        for k in range(4):
            b.sphere("Hair", hair, (hc[0] + s * (R[0] * 1.0 + 0.0), hc[1] + 0.02 + 0.015 * k, hc[2] - 0.06 - 0.075 * k), (0.07, 0.06, 0.09), rot=(0, s * 0.3, 0), seg=10, rings=7)
    # fringe
    for i in range(7):
        x = -0.21 + 0.07 * i
        b.sphere("Hair", hair, (hc[0] + x, hc[1] - 0.24 + 0.02 * abs(x) * 3, hc[2] + 0.235 - 0.03 * abs(x) * 2 - 0.012 * (i % 2)), (0.065, 0.055, 0.06), seg=10, rings=7)

    # hat: tall soft cone, tip leaning back, a rolled brim
    hat_cone(b, "Hat", hat, (0, 0.0, hc[2] + 0.14), 0.335, 0.80, bend=(0.20, 0.30), seg=30, rings=12)
    b.torus("Hat", hat, (0, -0.0, hc[2] + 0.15), 0.335, 0.035, scale=(1, 0.95, 1), major=30, minor=8)
    # a couple of soft fold ridges on the hat
    b.tube("Hat", hat, [(-0.10, -0.24, hc[2] + 0.40), (-0.06, -0.17, hc[2] + 0.62), (0.0, -0.05, hc[2] + 0.82)], [0.014, 0.012, 0.006], seg=6)
    b.tube("Hat", hat, [(0.12, -0.22, hc[2] + 0.36), (0.10, -0.15, hc[2] + 0.58), (0.09, -0.04, hc[2] + 0.80)], [0.012, 0.010, 0.005], seg=6)

    # left arm (our left = +x): hand holding berry to the mouth
    arm = mat("Sleeve", "#b8651f")
    sh = (0.30, -0.02, 0.80)
    el = (0.43, -0.10, 0.62)
    hd = (0.15, -0.30, 0.95)
    b.tube("Arms", tunic, [sh, el, (0.30, -0.24, 0.80), hd], [0.095, 0.085, 0.070, 0.060], seg=12, samples=4)
    b.sphere("Hands", skin, (0.13, -0.315, 0.965), (0.065, 0.05, 0.07), seg=14, rings=10)
    for i in range(3):
        b.sphere("Hands", skin, (0.085 + 0.035 * i, -0.335, 0.995 - 0.012 * i), (0.022, 0.02, 0.03), seg=8, rings=6)
    b.sphere("Berry", mat("BerryRed", "#b0204a", rough=0.5), (0.065, -0.345, 1.02), (0.05, 0.05, 0.05), seg=12, rings=8)
    # right arm holding the basket
    sh2 = (-0.30, -0.02, 0.80)
    el2 = (-0.44, -0.10, 0.62)
    hd2 = (-0.40, -0.26, 0.50)
    b.tube("Arms", tunic, [sh2, el2, (-0.42, -0.19, 0.55), hd2], [0.095, 0.085, 0.070, 0.062], seg=12, samples=4)
    b.sphere("Hands", skin, (-0.40, -0.28, 0.485), (0.07, 0.06, 0.065), seg=14, rings=10)
    # cuffs
    b.torus("Tunic", belt, (-0.40, -0.25, 0.51), 0.06, 0.012, rot=(0.9, 0.5, 0), major=14, minor=5)
    # basket (woven): bowl + rim + handle + berries
    bc = (-0.40, -0.33, 0.40)
    b.cone("Basket", wood, bc, 0.16, 0.11, 0.18, seg=18, rot=(0, 0, 0))
    for z in (-0.05, 0.0, 0.05):
        b.torus("BasketDark", wood2, (bc[0], bc[1], bc[2] + z), 0.135 - 0.2 * abs(z) * 0, 0.011, major=20, minor=5)
    b.torus("Basket", wood2, (bc[0], bc[1], bc[2] + 0.10), 0.165, 0.016, major=22, minor=6)
    b.tube("Basket", wood2, [(bc[0] - 0.165, bc[1], bc[2] + 0.10), (bc[0] - 0.12, bc[1], bc[2] + 0.30), (bc[0], bc[1], bc[2] + 0.37), (bc[0] + 0.12, bc[1], bc[2] + 0.30), (bc[0] + 0.165, bc[1], bc[2] + 0.10)], 0.014, seg=8, samples=4)
    cols = ["#b0204a", "#5b2a6e", "#c03a3a", "#7a2a8a", "#9a1f3a"]
    rnd = random.Random(2)
    for i in range(22):
        a = rnd.uniform(0, 2 * PI)
        rr = rnd.uniform(0, 0.12)
        b.sphere("Berries", mat("Berry%d" % (i % 5), cols[i % 5], rough=0.45), (bc[0] + rr * math.cos(a), bc[1] + rr * math.sin(a), bc[2] + 0.115 + rnd.uniform(0, 0.05)), (0.042,) * 3, seg=10, rings=7)
    # ground patch with moss & mushrooms (small diorama touch)
    return b


# ────────────────────────────────────────────────────────────────────────────────
# 2. The boy with the shovel (Dārznieks)
# ────────────────────────────────────────────────────────────────────────────────

def boy():
    b = Builder("boy", outline=0.0105)
    skin = mat("Skin", "#f6cfa6")
    hairc = mat("Hair", "#f2c648")
    hatc = mat("HatGreen", "#5b7a3a")
    jacket = mat("Jacket", "#2f5a33")
    shirt = mat("Shirt", "#f1eee0")
    knick = mat("Knickers", "#a9b88c")
    sock1 = mat("SockWhite", "#f2efe6")
    sock2 = mat("SockBlue", "#9fc4d8")
    clog = mat("Clogs", "#e8a92b")
    bag = mat("Satchel", "#cdbe95", rough=1.0)
    rope = mat("Rope", "#e6d8b0", rough=1.0)
    wood = mat("ShovelWood", "#d49a4a", rough=1.0)
    blade = mat("ShovelBlade", "#a9cfe0", rough=0.5)

    # walking pose: right leg forward (-y), left back. Clogs are big, curled, yellow.
    for s, fy, lift in ((-1, -0.10, 0.0), (1, 0.12, 0.05)):
        x = s * 0.13
        b.sphere("Clogs", clog, (x, fy - 0.06, 0.07 + lift), (0.095, 0.21, 0.075), seg=18, rings=10)
        b.sphere("Clogs", clog, (x, fy - 0.24, 0.12 + lift), (0.07, 0.07, 0.07), seg=12, rings=8)  # curled toe
        # striped sock
        for i in range(5):
            z = 0.15 + lift + i * 0.045
            b.cone("Socks", sock1 if i % 2 == 0 else sock2, (x, fy + 0.0, z), 0.052, 0.052, 0.046, seg=12, outline=(i == 0))
        # knickerbocker leg: baggy
        b.sphere("Knickers", knick, (x, fy * 0.6 + 0.02, 0.42 + lift * 0.5), (0.115, 0.12, 0.16), seg=16, rings=10)
        b.torus("Knickers", knick, (x, fy * 0.6 + 0.02, 0.30 + lift * 0.5), 0.082, 0.020, major=16, minor=6)
    # hips / short trousers
    b.sphere("Knickers", knick, (0, 0.0, 0.52), (0.215, 0.15, 0.13), seg=20, rings=10)
    # shirt + jacket
    b.sphere("Shirt", shirt, (0, 0.0, 0.70), (0.19, 0.145, 0.19), seg=20, rings=12)
    b.sphere("Jacket", jacket, (0, 0.012, 0.69), (0.215, 0.165, 0.205), seg=22, rings=12)
    b.cone("Jacket", jacket, (0, 0.02, 0.56), 0.24, 0.21, 0.22, seg=22, scale=(1, 0.78, 1))
    b.cone("Head", skin, (0, -0.0, 0.86), 0.075, 0.07, 0.10, seg=14)
    b.torus("Shirt", shirt, (0, -0.01, 0.84), 0.095, 0.03, major=18, minor=6, scale=(1, 0.9, 1))
    # pockets
    for s in (-1, 1):
        b.cube("Jacket", mat("JacketPocket", "#274b2b"), (s * 0.115, -0.158, 0.55), (0.075, 0.02, 0.06), rot=(0, 0, 0), outline=False)

    # head
    hc = (0, -0.005, 0.99)
    R = (0.215, 0.20, 0.205)
    b.sphere("Head", skin, hc, R, seg=28, rings=16)
    face(b, hc, *R, skin, eye_sep=0.42, eye_z=-0.02, eye_r=0.105, mouth="smile", nose=True)
    for s in (-1, 1):
        ear(b, (s * R[0] * 0.95, hc[1] + 0.01, hc[2] - 0.02), s, skin, r=0.045, tip=0.0)
    # blond hair: bowl + fringe + tufts
    b.sphere("Hair", hairc, (0, hc[1] + 0.03, hc[2] + 0.04), (0.225, 0.215, 0.20), seg=24, rings=12)
    for i in range(7):
        x = -0.15 + 0.05 * i
        b.sphere("Hair", hairc, (x, hc[1] - 0.185, hc[2] + 0.115 - 0.02 * abs(x) * 3 - 0.015 * (i % 2)), (0.052, 0.05, 0.065), seg=10, rings=7)
    for s in (-1, 1):
        for k in range(3):
            b.sphere("Hair", hairc, (s * (0.205 - k * 0.012), hc[1] - 0.02 - 0.02 * k, hc[2] - 0.02 - 0.05 * k), (0.06, 0.06, 0.075), seg=10, rings=7)
    # green hat with a wide brim and a butterfly
    b.cone("Hat", hatc, (0, hc[1] - 0.005, hc[2] + 0.17), 0.185, 0.145, 0.15, seg=26)
    b.sphere("Hat", hatc, (0, hc[1] - 0.005, hc[2] + 0.245), (0.145, 0.135, 0.06), seg=22, rings=8)
    b.cone("Hat", hatc, (0, hc[1] - 0.01, hc[2] + 0.115), 0.31, 0.19, 0.04, seg=30, rot=(0.0, 0.0, 0), scale=(1, 0.95, 1))
    b.torus("Hat", mat("HatBand", "#3f5a2b"), (0, hc[1] - 0.005, hc[2] + 0.145), 0.186, 0.012, major=26, minor=5)
    # butterfly on the hat
    orange = mat("Butterfly", "#ee8a2e", rough=0.8)
    orange2 = mat("ButterflyDark", "#c9601a", rough=0.8)
    bx = (-0.07, hc[1] - 0.04, hc[2] + 0.30)
    for s in (-1, 1):
        b.sphere("Butterfly", orange, (bx[0] + s * 0.07, bx[1], bx[2] + 0.04), (0.075, 0.012, 0.09), rot=(0, s * 0.5, s * -0.3), seg=14, rings=8)
        b.sphere("Butterfly", orange2, (bx[0] + s * 0.06, bx[1], bx[2] - 0.025), (0.045, 0.012, 0.05), rot=(0, s * 0.3, s * 0.3), seg=12, rings=8)
    b.sphere("Butterfly", mat("ButterflyBody", "#6a3a14"), bx, (0.012, 0.012, 0.06), seg=8, rings=6, outline=False)
    for s in (-1, 1):
        b.tube("Butterfly", mat("ButterflyBody", "#6a3a14"), [(bx[0], bx[1], bx[2] + 0.05), (bx[0] + s * 0.03, bx[1], bx[2] + 0.11), (bx[0] + s * 0.07, bx[1], bx[2] + 0.13)], 0.004, seg=5, outline=False)

    # satchel across the body (rope strap), hanging at the right hip
    b.sphere("Satchel", bag, (-0.215, 0.015, 0.44), (0.10, 0.13, 0.115), seg=16, rings=10)
    b.cube("Satchel", bag, (-0.215, -0.04, 0.50), (0.17, 0.12, 0.03), rot=(0.2, 0, 0.15), outline=True)
    b.tube("Rope", rope, [(0.13, -0.08, 0.84), (0.0, -0.17, 0.70), (-0.12, -0.15, 0.58), (-0.21, -0.07, 0.50)], 0.014, seg=8, samples=4)
    b.tube("Rope", rope, [(0.13, -0.08, 0.84), (0.16, 0.04, 0.80), (0.0, 0.17, 0.66), (-0.19, 0.12, 0.52), (-0.21, 0.05, 0.50)], 0.014, seg=8, samples=4)

    # left arm swinging out (our +x), open hand
    sh = (0.20, 0.0, 0.80)
    b.tube("Arms", jacket, [sh, (0.29, 0.02, 0.69), (0.37, 0.05, 0.62)], [0.07, 0.062, 0.056], seg=10, samples=4)
    mitt(b, (0.405, 0.06, 0.595), skin, 0.052, (0.8, 0.1, -0.6))
    # right arm up, holding the shovel handle on the shoulder
    sh2 = (-0.19, 0.0, 0.80)
    b.tube("Arms", jacket, [sh2, (-0.30, -0.06, 0.73), (-0.25, -0.15, 0.80)], [0.07, 0.062, 0.056], seg=10, samples=4)
    b.sphere("Hands", skin, (-0.245, -0.17, 0.835), (0.06, 0.05, 0.06), seg=12, rings=8)
    # shovel: a long handle from the front hand, over the shoulder, behind the head to the blade at our left
    b.tube("Shovel", wood, [(-0.31, -0.20, 0.80), (-0.20, -0.02, 0.88), (0.0, 0.25, 0.97), (0.26, 0.30, 1.05), (0.36, 0.30, 1.09)], 0.022, seg=8, samples=4)
    b.sphere("Shovel", wood, (-0.33, -0.215, 0.79), (0.036, 0.036, 0.036), seg=10, rings=8)
    b.cone("Shovel", wood, (0.43, 0.30, 1.12), 0.034, 0.05, 0.12, rot=(0, 1.2, 0), seg=10)
    b.sphere("Shovel", blade, (0.55, 0.30, 1.14), (0.15, 0.016, 0.125), rot=(0.0, 0.25, 0.0), seg=18, rings=8)
    return b


# ────────────────────────────────────────────────────────────────────────────────
# 3. The woman with the wild flowers (Pļāvēja) — headscarf, red vest, layered skirt
# ────────────────────────────────────────────────────────────────────────────────

def skirt_sector(b, material, a0, a1, z0, z1, r0, r1, hem_wave=0.025, seg=8, rings=10, phase=0.0, group="Skirt", frill=0.0):
    import bmesh
    bm = bmesh.new()
    grid = []
    for i in range(rings + 1):
        t = i / rings
        z = z0 + (z1 - z0) * t
        rr = r0 + (r1 - r0) * (t ** 0.8)
        row = []
        for j in range(seg + 1):
            a = a0 + (a1 - a0) * j / seg
            wave = hem_wave * math.sin(a * 6 + phase) * t ** 2
            q = rr + wave + frill * t * t
            row.append(bm.verts.new((q * math.cos(a), q * math.sin(a) * 0.86, z + wave * 0.5)))
        grid.append(row)
    for i in range(rings):
        for j in range(seg):
            bm.faces.new((grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]))
    # cap the top of the skirt to the waist is hidden by the vest; leave open
    b.add(bm, group, material, outline=True)


def woman():
    b = Builder("woman", outline=0.0095)
    skin = mat("Skin", "#edc79d")
    white = mat("Linen", "#f5f2ea")
    red = mat("Vest", "#d4553f")
    pink = mat("SkirtPink", "#c685b8")
    yellow = mat("SkirtYellow", "#f0c85a")
    shoe = mat("Shoes", "#8a5a3a")
    sock = mat("Socks", "#efe9da")
    stem = mat("Stems", "#6e8f3a")
    petal = mat("PetalWhite", "#fbf8ee")
    gold = mat("FlowerCentre", "#f2b72e")
    blue = mat("FlowerBlue", "#8db2e6")
    yel = mat("FlowerYellow", "#f4c542")

    # shoes + socks, walking pose
    for s_, fy in ((-1, -0.07), (1, 0.09)):
        x = s_ * 0.11
        b.sphere("Shoes", shoe, (x, fy - 0.04, 0.055), (0.075, 0.15, 0.06), seg=16, rings=8)
        b.cone("Socks", sock, (x, fy + 0.04, 0.15), 0.045, 0.05, 0.18, seg=12)
    # skirt: a big bell in panels (pink front/back, yellow gussets at the sides), a petticoat peeking below
    top, bot, rt, rb = 0.80, 0.18, 0.20, 0.43
    sectors = [(-PI / 2 - 1.0, -PI / 2 + 1.0, pink), (-PI / 2 + 1.0, PI / 2 - 1.0, yellow), (PI / 2 - 1.0, PI / 2 + 1.0, pink), (PI / 2 + 1.0, 3 * PI / 2 - 1.0, yellow)]
    for k, (a0, a1, m) in enumerate(sectors):
        skirt_sector(b, m, a0, a1, top, bot, rt, rb, phase=k, frill=0.0)
    skirt_sector(b, white, 0, 2 * PI, bot + 0.01, bot - 0.045, rb - 0.02, rb + 0.02, hem_wave=0.012, seg=36, rings=2, group="Petticoat")
    b.cone("Skirt", pink, (0, 0, 0.78), rt + 0.005, rt - 0.02, 0.05, seg=20, scale=(1, 0.86, 1))

    # torso: white blouse, red vest over it
    b.sphere("Blouse", white, (0, 0, 0.99), (0.185, 0.14, 0.215), seg=22, rings=12)
    b.sphere("Vest", red, (0, -0.01, 0.97), (0.192, 0.15, 0.17), seg=22, rings=12)
    b.torus("Blouse", white, (0, 0, 1.16), 0.07, 0.03, major=16, minor=6, scale=(1, 0.9, 1))
    b.cone("Head", skin, (0, 0, 1.19), 0.055, 0.06, 0.07, seg=14)
    # vest buttons + hem line
    for z in (1.05, 0.96, 0.87):
        b.sphere("Buttons", mat("VestButton", "#8a2c20"), (0.0, -0.158, z), (0.014, 0.01, 0.014), outline=False, seg=8, rings=6)

    # head
    hc = (0, -0.005, 1.38)
    R = (0.175, 0.165, 0.185)
    b.sphere("Head", skin, hc, R, seg=26, rings=16)
    face(b, hc, *R, skin, eye_sep=0.40, eye_z=-0.02, eye_r=0.12, mouth="smile", nose=True, eye_scale=(1, 0.55, 1.0), brow="#7a5236")
    # headscarf: a hood that sits back on the head and frames the face, a red band across the forehead,
    # a knot with two tails under the chin
    b.sphere("Scarf", white, (0, hc[1] + 0.055, hc[2] + 0.03), (0.19, 0.16, 0.19), seg=26, rings=14)
    for s_ in (-1, 1):
        b.sphere("Scarf", white, (s_ * 0.165, hc[1] + 0.03, hc[2] - 0.09), (0.06, 0.09, 0.115), seg=14, rings=8)
        b.tube("Scarf", white, [(s_ * 0.15, hc[1] - 0.045, hc[2] + 0.075), (s_ * 0.172, hc[1] - 0.005, hc[2] - 0.02), (s_ * 0.17, hc[1] + 0.02, hc[2] - 0.12)], [0.03, 0.036, 0.034], seg=10, samples=3)
    band = []
    for i in range(9):
        x = -0.15 + 0.0375 * i
        z = 0.075 * R[2] / 0.185 * 1.0 + 0.04 * (1 - (x / 0.15) ** 2) * 0 
        zz = 0.083 + 0.012 * (1 - (x / 0.15) ** 2)
        band.append((hc[0] + x, hc[1] - 0.004 + surface_y(0.186, 0.17, 0.075, x, zz - 0.12) - 0.004, hc[2] + zz))
    b.tube("Scarf", red, band, 0.019, seg=8, samples=3)
    b.sphere("Scarf", white, (0.0, hc[1] + 0.09, hc[2] - 0.1), (0.16, 0.1, 0.12), seg=18, rings=10)
    b.sphere("Scarf", white, (0.0, hc[1] - 0.004, hc[2] + 0.12), (0.186, 0.17, 0.075), seg=24, rings=10)
    b.sphere("Scarf", white, (-0.035, -0.13, 1.215), (0.055, 0.045, 0.045), seg=12, rings=8)
    b.cone("Scarf", white, (-0.08, -0.14, 1.155), 0.045, 0.012, 0.13, rot=(0, 0.45, 0.2), seg=8)
    b.cone("Scarf", white, (0.02, -0.14, 1.15), 0.045, 0.012, 0.13, rot=(0, -0.25, 0.1), seg=8)

    # left arm bent: hand at the chest, one finger raised (our +x)
    sl = (0.195, 0.0, 1.10)
    b.sphere("Blouse", white, (0.215, 0.0, 1.07), (0.075, 0.075, 0.085), seg=14, rings=8)
    b.tube("Sleeves", white, [sl, (0.285, -0.02, 0.97), (0.215, -0.11, 0.97), (0.10, -0.15, 1.06)], [0.058, 0.07, 0.065, 0.05], seg=12, samples=4)
    b.torus("Sleeves", white, (0.10, -0.15, 1.06), 0.05, 0.016, rot=(1.2, 0.5, 0), major=14, minor=5)
    mitt(b, (0.075, -0.165, 1.075), skin, 0.037, (-0.4, -0.5, 0.7))
    # right arm down, holding the bouquet
    sr = (-0.195, 0.0, 1.10)
    b.sphere("Blouse", white, (-0.215, 0.0, 1.07), (0.075, 0.075, 0.085), seg=14, rings=8)
    b.tube("Sleeves", white, [sr, (-0.285, -0.02, 0.97), (-0.285, -0.075, 0.85), (-0.25, -0.15, 0.80)], [0.058, 0.07, 0.066, 0.05], seg=12, samples=4)
    b.torus("Sleeves", white, (-0.25, -0.15, 0.80), 0.05, 0.016, rot=(1.0, 0.3, 0.5), major=14, minor=5)
    b.sphere("Hands", skin, (-0.235, -0.175, 0.775), (0.046, 0.042, 0.05), seg=12, rings=8)
    mitt(b, (-0.235, -0.18, 0.775), skin, 0.04, (0.2, -0.6, -0.5))
    # bouquet: stems fan out from the hand, flowers on top
    rnd = random.Random(8)
    hand_p = (-0.235, -0.18, 0.80)
    heads = [((-0.235, -0.20, 1.02), 0.052, petal, gold), ((-0.33, -0.17, 0.97), 0.045, petal, gold), ((-0.15, -0.21, 0.95), 0.042, petal, gold),
             ((-0.29, -0.23, 0.90), 0.034, blue, yel), ((-0.19, -0.26, 0.89), 0.03, yel, gold), ((-0.38, -0.20, 0.88), 0.034, yel, gold)]
    for i, (p, r, pc, cc) in enumerate(heads):
        b.tube("Stems", stem, [hand_p, ((hand_p[0] + p[0]) / 2, (hand_p[1] + p[1]) / 2 - 0.01, (hand_p[2] + p[2]) / 2), p], [0.008, 0.008, 0.007], seg=5, samples=3, outline=False)
        flower(b, p, r, (p[0] - hand_p[0], p[1] - hand_p[1] - 0.15, 0.6), pc, cc, petals=5 if r < 0.04 else 7, rot_spin=i)
    for i in range(3):
        p = (hand_p[0] + rnd.uniform(-0.12, 0.1), hand_p[1] - 0.07, hand_p[2] + 0.09 + 0.02 * i)
        b.leaf("Stems", stem, p, (-1.0, 0, rnd.uniform(-0.6, 0.6)), length=0.12, width=0.045)
    return b


# ────────────────────────────────────────────────────────────────────────────────
# 4. The leaf-dress lady (Meža māte / forest mother)
# ────────────────────────────────────────────────────────────────────────────────

def leafy(b, rows, z_top, z_bot, r_top, r_bot, leaf_len, leaf_w, mats, seed=1, tilt=(-1.15, -1.0), group="Dress", count_scale=1.0, yscale=0.86, skip_front=None):
    rnd = random.Random(seed)
    for i in range(rows):
        t = i / (rows - 1)
        z = z_top + (z_bot - z_top) * t
        r = r_top + (r_bot - r_top) * (t ** 0.9)
        n = max(8, int(2 * PI * r / (leaf_w * 0.72) * count_scale))
        off = rnd.uniform(0, 2 * PI)
        for k in range(n):
            th = off + 2 * PI * k / n + (0.5 * 2 * PI / n if i % 2 else 0)
            th += rnd.uniform(-0.05, 0.05)
            m = mats[(i * 3 + k) % len(mats)]
            ll = leaf_len * rnd.uniform(0.9, 1.15) * (1 + 0.5 * t)
            tl = tilt[0] + (tilt[1] - tilt[0]) * t + rnd.uniform(-0.12, 0.12)
            # position on the ring; the leaf points down and outwards
            x, y = r * math.cos(th), r * math.sin(th) * yscale
            yaw = th - PI / 2
            b.leaf(group, m, (x, y, z), (tl, 0, yaw + rnd.uniform(-0.12, 0.12)), length=ll, width=leaf_w * rnd.uniform(0.9, 1.1), droop=0.18, fold=0.2)


def leaflady():
    b = Builder("leaflady", outline=0.0105)
    skin = mat("Skin", "#f0c9a4")
    hair = mat("Hair", "#7d4d2d")
    g1, g2, g3, g4 = mat("Leaf1", "#6f8a3a"), mat("Leaf2", "#86973f"), mat("Leaf3", "#5b7a33"), mat("Leaf4", "#9aa748")
    core = mat("DressCore", "#4f6b2c")
    petal = mat("PetalCream", "#f8efd0")
    gold = mat("FlowerCentre", "#f2b72e")
    twig = mat("Twig", "#6b4a2c")

    # inner dress core (so no gaps show between leaves) + torso
    b.cone("Dress", core, (0, 0, 0.72), 0.55, 0.17, 1.40, seg=24, scale=(1, 0.86, 1), outline=False)
    b.sphere("Dress", core, (0, 0, 1.52), (0.19, 0.145, 0.22), seg=20, rings=10, outline=False)
    # leaf skirt: many overlapping rows
    leafy(b, 12, 1.33, 0.10, 0.19, 0.50, 0.30, 0.17, [g1, g2, g3, g4], seed=3)
    # bodice rows
    leafy(b, 4, 1.58, 1.38, 0.15, 0.20, 0.19, 0.12, [g3, g1, g2], seed=7, tilt=(-1.35, -1.3), group="Bodice", count_scale=1.1)
    # shoulder cape: a collar of larger leaves
    leafy(b, 2, 1.70, 1.62, 0.12, 0.2, 0.20, 0.12, [g2, g4, g1], seed=9, tilt=(-1.1, -0.95), group="Collar")
    # head
    hc = (0, -0.005, 1.82)
    R = (0.15, 0.14, 0.158)
    b.cone("Head", skin, (0, 0, 1.72), 0.05, 0.055, 0.1, seg=12)
    b.sphere("Head", skin, hc, R, seg=26, rings=16)
    face(b, hc, *R, skin, eye_sep=0.40, eye_z=-0.02, eye_r=0.125, mouth="smile", nose=True, eye_scale=(1, 0.55, 1.1), brow="#6a4128")
    # long wavy hair: a cap + side locks + tresses down the back
    b.sphere("Hair", hair, (0, hc[1] + 0.045, hc[2] + 0.02), (0.168, 0.16, 0.165), seg=22, rings=12)
    for i in range(5):
        x = -0.1 + 0.05 * i
        b.sphere("Hair", hair, (x, hc[1] - 0.128 + 0.03 * abs(x) * 2, hc[2] + 0.115 - 0.02 * abs(x) * 3), (0.045, 0.04, 0.05), seg=8, rings=6)
    rnd = random.Random(5)
    for s_ in (-1, 1):
        for k in range(4):
            sx = s_ * (0.15 + 0.012 * k)
            pts = []
            for j in range(8):
                z = hc[2] - 0.02 - 0.2 * j
                pts.append((sx + s_ * 0.07 * math.sin(j * 1.25 + k * 1.7) + s_ * 0.03 * j * 0.3, hc[1] - 0.03 * (k % 3) + 0.012 * j, z))
            b.tube("Hair", hair, pts, [0.036] * 4 + [0.03, 0.022, 0.014, 0.006], seg=6, samples=2)
    for k in range(6):
        x = -0.11 + 0.044 * k
        pts = [(x * 0.8, hc[1] + 0.06, hc[2] + 0.0)] + [(x + 0.06 * math.sin(j * 1.1 + k * 1.3), hc[1] + 0.13 + 0.01 * j, hc[2] - 0.19 * j) for j in range(1, 9)]
        b.tube("Hair", hair, pts, [0.03, 0.045, 0.045, 0.045, 0.045, 0.036, 0.026, 0.016, 0.006], seg=6, samples=2)
    # wreath: a ring of small leaves with flowers
    for k in range(18):
        a = 2 * PI * k / 18
        x, y = 0.158 * math.cos(a), 0.15 * math.sin(a)
        b.leaf("Wreath", [g1, g3, g2][k % 3], (x, hc[1] + y - 0.01, hc[2] + 0.095 + 0.012 * math.sin(a * 3)), (-0.35, 0, a - PI / 2 + 0.7), length=0.10, width=0.05, droop=0.1)
    for k, a in enumerate([-0.9, -0.2, 0.4, 1.1, 1.8, 2.6, 3.4, 4.1, 5.0]):
        x, y = 0.168 * math.cos(a), 0.158 * math.sin(a)
        p = (x, hc[1] + y, hc[2] + 0.115 + (0.012 if k % 2 else 0))
        flower(b, p, 0.042 if k % 3 else 0.052, (x, y - 0.0, 0.7), petal, gold, petals=5, rot_spin=k)
    # arms: one hand on the chest, the other open to the side; leafy bell sleeves
    sl = (-0.19, 0.0, 1.66)
    b.tube("Arms", skin, [sl, (-0.27, -0.04, 1.58), (-0.25, -0.15, 1.52), (-0.11, -0.2, 1.55)], [0.045, 0.05, 0.04, 0.04], seg=10, samples=3)
    mitt(b, (-0.09, -0.21, 1.57), skin, 0.045, (0.7, -0.1, 0.3))
    for i, (z, r) in enumerate(((1.60, 0.07), (1.55, 0.085), (1.50, 0.095))):
        for k in range(6):
            a = 2 * PI * k / 6 + i
            b.leaf("Sleeves", [g1, g2, g3][(i + k) % 3], (-0.27 + r * math.cos(a) * 0.9, -0.1 + r * math.sin(a) * 0.5, z - 0.02 * i), (-1.3, 0.3, a - PI / 2), length=0.2, width=0.1, droop=0.2)
    sr = (0.19, 0.0, 1.66)
    b.tube("Arms", skin, [sr, (0.30, -0.04, 1.56), (0.43, -0.09, 1.45), (0.52, -0.12, 1.40)], [0.045, 0.048, 0.04, 0.036], seg=10, samples=3)
    mitt(b, (0.555, -0.13, 1.385), skin, 0.045, (0.7, -0.1, -0.5))
    for i, (p, r) in enumerate((((0.33, -0.06, 1.55), 0.075), ((0.41, -0.08, 1.48), 0.09), ((0.47, -0.10, 1.43), 0.08))):
        for k in range(7):
            a = 2 * PI * k / 7 + i
            b.leaf("Sleeves", [g2, g1, g4][(i + k) % 3], (p[0] + r * math.cos(a) * 0.6, p[1] + r * math.sin(a) * 0.6, p[2] - 0.03), (-1.15, 0.0, a - PI / 2 + 0.2), length=0.21, width=0.1, droop=0.25)
    # flowers + little twigs sprinkled over the dress
    rnd = random.Random(11)
    for k in range(16):
        z = rnd.uniform(0.25, 1.35)
        t = max(0.0, (1.33 - z) / 1.28)
        r = 0.19 + (0.50 - 0.19) * t ** 0.9 + 0.045
        a = rnd.uniform(0, 2 * PI)
        p = (r * math.cos(a), r * math.sin(a) * 0.86, z)
        flower(b, p, 0.05 if k % 3 else 0.062, (math.cos(a), math.sin(a), 0.5), petal, gold, petals=5, rot_spin=k)
    for s_ in (-1, 1):
        b.tube("Twig", twig, [(s_ * 0.17, -0.02, 1.70), (s_ * 0.27, -0.03, 1.78), (s_ * 0.36, -0.03, 1.80)], [0.012, 0.01, 0.006], seg=5, samples=3, outline=False)
        b.leaf("Collar", g2, (s_ * 0.32, -0.04, 1.80), (-0.5, 0, -s_ * 1.2), length=0.12, width=0.06)
    return b


# ────────────────────────────────────────────────────────────────────────────────
# 5. The elder of the forest (Meža gars) — antlers, moss cape, bark robe, staff
# ────────────────────────────────────────────────────────────────────────────────

def elder():
    b = Builder("elder", outline=0.0115)
    skin = mat("Skin", "#e6b68e")
    white = mat("Beard", "#dcdcd6")
    bark = mat("Bark", "#6a5238", rough=1.0)
    bark2 = mat("BarkDark", "#4d3b28", rough=1.0)
    dkg = mat("RobeGreen", "#26492c")
    moss = mat("Moss", "#486f30", rough=1.0)
    moss2 = mat("MossLight", "#6a8f3e", rough=1.0)
    antler = mat("Antler", "#6b5640", rough=1.0)
    lichen = mat("Lichen", "#aab98f", rough=1.0)
    acorn = mat("Acorn", "#9b6a2e")
    acorncap = mat("AcornCap", "#6e4a22")
    staff = mat("Staff", "#7c5e3f", rough=1.0)

    # robe: long dark green inner panel + vertical bark slabs hanging all around
    b.cone("Robe", dkg, (0, 0, 0.75), 0.50, 0.22, 1.50, seg=26, scale=(1, 0.8, 1), outline=True)
    b.sphere("Robe", dkg, (0, 0, 1.40), (0.27, 0.2, 0.14), seg=18, rings=10)
    rnd = random.Random(21)
    n = 20
    cone_r = lambda z: 0.22 + 0.28 * (1.5 - z) / 1.5   # radius of the robe cone at height z
    tilt = math.atan2(0.28, 1.5)
    for k in range(n):
        a = 2 * PI * k / n
        d = abs(((a + PI / 2) + PI) % (2 * PI) - PI)      # angular distance from the front (-y)
        if d < 0.5:                                         # leave the front open to show the green
            continue
        w = 0.15 + rnd.uniform(-0.02, 0.03)
        zt = 1.46 + rnd.uniform(-0.04, 0.03)
        zb = rnd.uniform(0.0, 0.14)
        zc = (zt + zb) / 2
        rc = cone_r(zc) + 0.018
        b.cube("Robe", bark if k % 3 else bark2, (rc * math.cos(a), rc * 0.8 * math.sin(a), zc), (0.036, w, zt - zb), rot=(0, -tilt, a), outline=True, smooth=False)
    # hem scallops
    for k in range(18):
        a = 2 * PI * k / 18
        b.sphere("Robe", bark2, (0.515 * math.cos(a), 0.515 * 0.8 * math.sin(a), 0.03), (0.08, 0.06, 0.045), seg=8, rings=5, outline=False)
    # shoulders: a mossy cape of clumps that opens at the front so the beard and hands show
    def front_gap(a, gap=0.62):
        return abs(((a + PI / 2) + PI) % (2 * PI) - PI) < gap
    for k in range(30):
        a = 2 * PI * k / 30 + rnd.uniform(-0.04, 0.04)
        if front_gap(a):
            continue
        zz = 1.38 + rnd.uniform(-0.04, 0.06)
        rr = 0.26 + rnd.uniform(-0.01, 0.03)
        b.lump("Cape", moss if k % 2 else moss2, (rr * math.cos(a), rr * 0.8 * math.sin(a), zz), 0.082 + rnd.uniform(0, 0.025), seed=k, s=(1.2, 1.0, 1.1))
    for k in range(24):
        a = 2 * PI * k / 24 + 0.1
        if front_gap(a, 0.8):
            continue
        zz = 1.20 + rnd.uniform(-0.04, 0.04)
        rr = 0.36 + rnd.uniform(0, 0.04)
        b.lump("Cape", moss, (rr * math.cos(a), rr * 0.8 * math.sin(a), zz), 0.085 + rnd.uniform(0, 0.02), seed=40 + k, s=(1.1, 1.0, 1.2))
    for k in range(10):
        a = 2 * PI * k / 10 + 0.2
        if front_gap(a, 0.9):
            continue
        b.lump("Cape", moss2, (0.44 * math.cos(a), 0.44 * 0.8 * math.sin(a), 0.98 + 0.02 * (k % 3)), 0.08, seed=70 + k, s=(1.2, 1.0, 1.4))
    for k in range(7):
        a = rnd.uniform(0, 2 * PI)
        if front_gap(a, 0.5):
            continue
        z = rnd.uniform(0.2, 0.7)
        rr = cone_r(z) + 0.03
        b.lump("Cape", moss, (rr * math.cos(a), rr * 0.8 * math.sin(a), z), 0.06, seed=90 + k, s=(1.0, 1.0, 1.5), outline=False)

    # head: neck, face, big brow, long white hair + beard + moustache
    hc = (0, -0.01, 1.74)
    R = (0.16, 0.15, 0.185)
    b.cone("Head", skin, (0, 0, 1.58), 0.075, 0.085, 0.14, seg=14)
    b.sphere("Head", skin, hc, R, seg=26, rings=16)
    face(b, hc, *R, skin, eye_sep=0.36, eye_z=0.02, eye_r=0.1, mouth=None, nose=True, cheeks=False, brow="#e4e4de", brow_tilt=1.0, eye_scale=(1, 0.5, 0.8))
    # heavy white eyebrows
    for s_ in (-1, 1):
        x = s_ * 0.36 * R[0]
        z = 0.02 * R[2] + 0.075 * R[2] * 2.2
        pts = [(hc[0] + x - s_ * 0.075, hc[1] + surface_y(*R, x - s_ * 0.075, z) - 0.004, hc[2] + z - 0.012 * 0),
               (hc[0] + x, hc[1] + surface_y(*R, x, z + 0.012) - 0.006, hc[2] + z + 0.016),
               (hc[0] + x + s_ * 0.075, hc[1] + surface_y(*R, x + s_ * 0.075, z) - 0.004, hc[2] + z - 0.025)]
        b.tube("Brows", white, pts, [0.016, 0.022, 0.014], seg=7, samples=3)
    # long hair down both sides and behind
    for s_ in (-1, 1):
        for k in range(5):
            sx = s_ * (0.15 + 0.008 * k)
            pts = [(sx, hc[1] + 0.01 + 0.02 * k, hc[2] + 0.06 - 0.01 * k)] + [(sx + s_ * 0.025 * math.sin(j * 0.9 + k) + s_ * 0.01 * j, hc[1] + 0.02 + 0.02 * k + 0.005 * j, hc[2] - 0.055 * j - 0.05) for j in range(1, 11)]
            b.tube("Hair", white, pts, [0.032] * 5 + [0.03, 0.025, 0.02, 0.014, 0.01, 0.005], seg=6, samples=2)
    b.sphere("Hair", white, (0, hc[1] + 0.07, hc[2] - 0.15), (0.2, 0.12, 0.35), seg=16, rings=10)
    b.sphere("Hair", white, (0, hc[1] + 0.03, hc[2] + 0.07), (0.18, 0.16, 0.14), seg=18, rings=10)
    # beard: layered tapering locks
    for k in range(7):
        x = (k - 3) * 0.045
        L = 0.50 - abs(k - 3) * 0.085
        pts = [(x, hc[1] - 0.115 + 0.006 * abs(k - 3), hc[2] - 0.07), (x * 1.05, hc[1] - 0.15, hc[2] - 0.2), (x * 0.85, hc[1] - 0.17, hc[2] - 0.2 - L * 0.55), (x * 0.4, hc[1] - 0.155, hc[2] - 0.17 - L)]
        b.tube("Beard", white, pts, [0.055, 0.058, 0.05, 0.012], seg=8, samples=3)
    b.sphere("Beard", white, (0.0, hc[1] - 0.12, hc[2] - 0.115), (0.115, 0.06, 0.07), seg=14, rings=8)
    # moustache
    for s_ in (-1, 1):
        pts = [(0.0, hc[1] - 0.147, hc[2] - 0.075), (s_ * 0.06, hc[1] - 0.15, hc[2] - 0.09), (s_ * 0.115, hc[1] - 0.125, hc[2] - 0.135)]
        b.tube("Beard", white, pts, [0.034, 0.032, 0.012], seg=7, samples=3)
    # ears
    for s_ in (-1, 1):
        b.sphere("Head", skin, (s_ * R[0] * 0.98, hc[1] + 0.01, hc[2] - 0.01), (0.022, 0.04, 0.055), seg=10, rings=6)

    # antler crown: a mossy band with an acorn cluster, two branched antlers with lichen
    b.torus("Crown", antler, (0, hc[1], hc[2] + 0.115), 0.165, 0.032, major=26, minor=7, scale=(1, 0.95, 1))
    for k in range(10):
        a = 2 * PI * k / 10
        b.lump("Crown", moss2 if k % 2 else lichen, (0.165 * math.cos(a), hc[1] + 0.16 * math.sin(a), hc[2] + 0.13), 0.036, seed=k)
    b.sphere("Acorns", acorn, (0, hc[1] - 0.13, hc[2] + 0.2), (0.042, 0.042, 0.052), seg=12, rings=8)
    b.sphere("Acorns", acorncap, (0, hc[1] - 0.13, hc[2] + 0.235), (0.048, 0.048, 0.03), seg=12, rings=6)
    for s_, zz, yy in ((-1, 0.2, -0.1), (1, 0.2, -0.1), (0, 0.24, -0.04)):
        b.sphere("Acorns", acorn, (s_ * 0.075, hc[1] + yy, hc[2] + zz - 0.0), (0.036, 0.036, 0.045), seg=10, rings=7)
        b.sphere("Acorns", acorncap, (s_ * 0.075, hc[1] + yy, hc[2] + zz + 0.03), (0.04, 0.04, 0.026), seg=10, rings=6)
    for s_ in (-1, 1):
        main = [(s_ * 0.10, hc[1] + 0.02, hc[2] + 0.17), (s_ * 0.19, hc[1] + 0.03, hc[2] + 0.30), (s_ * 0.27, hc[1] + 0.02, hc[2] + 0.42), (s_ * 0.24, hc[1] + 0.0, hc[2] + 0.56), (s_ * 0.31, hc[1] - 0.01, hc[2] + 0.66)]
        b.tube("Antlers", antler, main, [0.030, 0.026, 0.022, 0.018, 0.011], seg=7, samples=4)
        for (i0, dx, dz, L) in ((1, 0.12, 0.13, 0.17), (2, 0.14, 0.10, 0.16), (3, -0.10, 0.12, 0.14), (2, -0.06, 0.15, 0.18)):
            p0 = main[i0]
            p1 = (p0[0] + s_ * dx * 0.6, p0[1] + 0.0, p0[2] + dz * 0.6)
            p2 = (p0[0] + s_ * dx, p0[1] - 0.01, p0[2] + dz + L * 0.5)
            b.tube("Antlers", antler, [p0, p1, p2], [0.016, 0.013, 0.007], seg=6, samples=3)
        for (p, rr) in ((main[1], 0.028), (main[2], 0.03), (main[3], 0.026), ((s_ * 0.13, hc[1] + 0.02, hc[2] + 0.24), 0.03)):
            b.lump("Antlers", lichen, (p[0] + s_ * 0.02, p[1] + 0.0, p[2]), rr, seed=int(abs(p[2]) * 100), rough=0.7)

    # arms: wide bark sleeves, hands clasped on the staff in front
    for s_ in (-1, 1):
        sh = (s_ * 0.26, 0.0, 1.46)
        b.tube("Sleeves", bark, [sh, (s_ * 0.36, -0.04, 1.22), (s_ * 0.30, -0.14, 1.04), (s_ * 0.10, -0.20, 1.14)], [0.10, 0.12, 0.11, 0.08], seg=12, samples=4)
        b.torus("Sleeves", bark2, (s_ * 0.17, -0.185, 1.12), 0.075, 0.025, rot=(0.9, s_ * 0.7, 0), major=14, minor=5)
        for k in range(3):
            b.lump("Cape", moss if k % 2 else moss2, (s_ * (0.34 + 0.01 * (k % 3)), 0.0 - 0.02 * k, 1.36 - 0.05 * k), 0.065, seed=200 + k + (5 if s_ > 0 else 0), rough=0.4)
    mitt(b, (-0.045, -0.215, 1.15), skin, 0.052, (1.0, -0.2, -0.3))
    mitt(b, (0.045, -0.225, 1.12), skin, 0.052, (-0.9, -0.2, -0.3))
    # the staff: carved, taller than him, resting under his hands
    b.tube("Staff", staff, [(0.0, -0.215, 0.0), (0.005, -0.22, 0.6), (-0.005, -0.222, 1.0), (0.0, -0.22, 1.16)], [0.034, 0.03, 0.032, 0.034], seg=10, samples=4)
    b.sphere("Staff", acorn, (0.0, -0.222, 1.20), (0.05, 0.05, 0.06), seg=12, rings=8)
    b.sphere("Staff", acorncap, (0.0, -0.222, 1.245), (0.054, 0.054, 0.032), seg=12, rings=6)
    for z in (0.35, 0.75, 0.95):
        b.torus("Staff", bark2, (0.0, -0.22, z), 0.034, 0.008, major=14, minor=4, outline=False)
    return b
