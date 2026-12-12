# 3D burlap gift bag with a cross-stitch (tatreez) band, red twisted rope, tassels
# and a wooden Petra tag. Run inside Blender. It CLEARS the current scene first.
# Textures are generated here (no image files needed) and saved next to this script.
import bpy, bmesh, math, os
import numpy as np
from mathutils import Vector, Matrix

OUT = os.path.expanduser("~/Desktop/game2/burlap_bag")
S = bpy.context.scene
rng = np.random.default_rng(3)

# ---------- clear scene ----------
for coll in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras,
             bpy.data.armatures, bpy.data.images, bpy.data.collections):
    for d in list(coll):
        coll.remove(d)
COL = bpy.data.collections.new("BurlapBag")
S.collection.children.link(COL)

def hexf(h):
    return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])

def lin(h):
    return tuple(c ** 2.2 for c in hexf(h))

def to_image(name, arr):
    """arr: (H, W, 3) sRGB floats, row 0 = bottom. Saved as PNG and packed into the .blend."""
    h, w, _ = arr.shape
    img = bpy.data.images.new(name, w, h)
    rgba = np.concatenate([np.clip(arr, 0, 1), np.ones((h, w, 1))], axis=2)
    img.pixels.foreach_set(rgba.astype(np.float32).ravel())
    img.filepath_raw = os.path.join(OUT, name + ".png")
    img.file_format = "PNG"
    img.save()
    img.pack()
    return img

# ---------- texture 1: burlap with the cross-stitch band ----------
CW, CH, CELL = 128, 64, 8          # stitches around, stitches up, pixels per stitch
BAND0 = 10                          # first stitch row of the band
BUR, BLK, RED, CRM, GRN = (hexf(h) for h in ("#c8955a", "#2a1e1a", "#a3262a", "#efd9b0", "#3f5c2b"))

def stitch(i, j):
    """Colour of stitch (i around, j up), or None for plain burlap."""
    jj = j - BAND0
    if not 0 <= jj <= 26:
        return None
    z = abs((i % 8) - 4)                                   # zigzag 0..4
    if jj in (z, z + 1) or jj in (25 - z, 26 - z):
        return BLK
    if not (z + 3 <= jj <= 23 - z):
        return None
    di, dj = ((i + 16) % 32) - 16, jj - 13                 # star every 32 stitches; one faces front
    a, b = abs(di), abs(dj)
    if max(a, b) <= 2 or (a <= 1 and b <= 6) or (b <= 1 and a <= 6) or (abs(a - b) <= 1 and a <= 4):
        return CRM                                         # 8-point star: centre + 8 rays
    for cx in (-10, 10):                                   # green flowers either side
        d = abs(di - cx) + abs(dj)
        if d <= 1:
            return GRN
        if d == 2:
            return CRM
    for cx in (-16, 16):                                   # small cream crosses between motifs
        if abs(di - cx) + abs(dj) <= 1 or (abs(di - cx) <= 0 and abs(dj) == 4):
            return CRM
    return RED

grid = np.zeros((CH, CW, 3))
stitched = np.zeros((CH, CW), bool)
for j in range(CH):
    for i in range(CW):
        c = stitch(i, j)
        stitched[j, i] = c is not None
        grid[j, i] = (BUR if c is None else c) * rng.uniform(0.9, 1.08)
f = (np.arange(CELL) + 0.5) / CELL
FX, FY = np.meshgrid(f, f)
cross = 0.72 + 0.4 * (1 - np.clip(np.minimum(np.abs(FX - FY), np.abs(FX + FY - 1)) * 2.5, 0, 1))
big = lambda a: a.repeat(CELL, 0).repeat(CELL, 1)
# burlap weave is finer than the stitches: 4-pixel over/under threads
py, px = np.mgrid[0:CH * CELL, 0:CW * CELL]
wx, wy = (px % 4 + 0.5) / 4, (py % 4 + 0.5) / 4
gap = np.where(np.minimum.reduce([wx, 1 - wx, wy, 1 - wy]) < 0.13, 0.78, 1.0)
weave = np.where((px // 4 + py // 4) % 2 == 1, 0.82 + 0.26 * (1 - np.abs(wx - 0.5) * 2),
                 0.82 + 0.26 * (1 - np.abs(wy - 0.5) * 2)) * gap * (0.94 + 0.12 * rng.random(px.shape))
shade = np.where(big(stitched), np.tile(cross, (CH, CW)), weave)
BURLAP_IMG = to_image("burlap_tatreez", big(grid) * shade[..., None])

# ---------- texture 2: wooden tag with Petra Treasury engraving ----------
TW, TH = 256, 320
yy, xx = np.mgrid[0:TH, 0:TW]
wood = hexf("#c07e3e") * (0.92 + 0.08 * np.sin(xx * 0.09 + np.sin(yy * 0.05) * 2))[..., None]
INK = hexf("#3e1a08")
def rect(x0, y0, x1, y1):
    wood[y0:y1, x0:x1] = INK
def frame(x0, y0, x1, y1, t=3):
    rect(x0, y0, x1, y0 + t); rect(x0, y1 - t, x1, y1); rect(x0, y0, x0 + t, y1); rect(x1 - t, y0, x1, y1)
def tri(x0, x1, yb, ya, t=3):  # outlined triangle (pediment)
    for y in range(yb, ya):
        k = (y - yb) / (ya - yb)
        a, b = int(x0 + (x1 - x0) / 2 * k), int(x1 - (x1 - x0) / 2 * k)
        wood[y, a:a + t] = INK; wood[y, b - t:b] = INK
    rect(x0, yb, x1, yb + t)
frame(12, 12, 244, 308)                                   # border
for k in range(7):                                         # rock cliff: broken wavy lines
    y = 262 + k * 6
    on = np.sin(np.arange(24, 232) * 0.13 + k) > -0.3
    wood[y:y + 2, 24:232][:, on] = INK
rect(30, 34, 226, 40)                                      # ground line
for x in (44, 72, 100, 146, 174, 202):                     # lower columns
    frame(x, 40, x + 12, 130, 2)
rect(118, 40, 138, 100)                                    # doorway
frame(36, 130, 220, 146)                                   # entablature
tri(76, 180, 146, 176)                                     # lower pediment
frame(36, 176, 84, 238); frame(172, 176, 220, 238)         # side pavilions
tri(36, 84, 238, 256); tri(172, 220, 238, 256)
frame(102, 176, 154, 236)                                  # tholos drum
for x in (108, 124, 140):
    rect(x, 180, x + 4, 232)
tri(100, 156, 236, 262)                                    # tholos roof
rect(124, 262, 132, 278)                                   # urn
TAG_IMG = to_image("petra_tag", wood)

# ---------- materials ----------
def mat(name, hexc=None, rough=0.8, img=None, bump=0.0, sheen=0.0):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = rough
    if sheen:
        b.inputs["Sheen Weight"].default_value = sheen
    if hexc:
        b.inputs["Base Color"].default_value = (*lin(hexc), 1)
        m.diffuse_color = (*lin(hexc), 1)
    if img:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = img
        nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
        if bump:
            bp = nt.nodes.new("ShaderNodeBump")
            bp.inputs["Strength"].default_value = bump
            bp.inputs["Distance"].default_value = 0.02
            nt.links.new(t.outputs["Color"], bp.inputs["Height"])
            nt.links.new(bp.outputs["Normal"], b.inputs["Normal"])
    return m

BURLAP = mat("Burlap", rough=0.95, img=BURLAP_IMG, bump=0.6, sheen=0.4)
INSIDE = mat("BagInside", "#4a2c18", 0.95)
ROPE = mat("Rope", "#6a1214", 0.9, sheen=0.5)
TASSEL = mat("Tassel", "#7a1a16", 0.9, sheen=0.5)
WOOD = mat("Wood", "#a8652e", 0.6)
ENGRAVE = mat("Engraving", rough=0.6, img=TAG_IMG, bump=0.3)
HOLE = mat("Hole", "#2a160c", 1.0)

def new_obj(name, bm, mats, loc=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    COL.objects.link(o)
    o.location = loc
    return o

# ---------- the bag: a lathed profile with gathers above the neck ----------
H, SEG, SQUASH = 2.8, 72, 0.85     # texture height, segments around, front-to-back squash
OUTER = [(0.6, 0.0), (0.9, 0.04), (1.05, 0.15), (1.12, 0.4), (1.12, 0.7), (1.06, 1.05), (0.95, 1.35),
         (0.78, 1.62), (0.55, 1.85), (0.36, 2.0), (0.30, 2.08), (0.32, 2.16), (0.45, 2.3), (0.62, 2.48),
         (0.74, 2.62), (0.78, 2.7)]
INNER = [(0.72, 2.68), (0.58, 2.55), (0.42, 2.4), (0.33, 2.3)]

def gather(z):
    if z > 2.1:
        return 0.16
    if z > 1.35:
        return (z - 1.35) / 0.75 * 0.07
    return 0.0

bm = bmesh.new()
uv = bm.loops.layers.uv.new()
rings = []
for k, (r, z) in enumerate(OUTER + INNER):
    ring = []
    for s in range(SEG):
        th = 2 * math.pi * s / SEG
        g = gather(z)
        w = 1 + g * (math.sin(9 * th + 0.6) + 0.45 * math.sin(14 * th + 1.3)) + 0.025 * math.sin(3 * th + z * 2.0)
        zz = z + (0.06 * math.sin(9 * th + 0.6) if z > 2.55 else 0)   # wavy ruffled rim
        ring.append(bm.verts.new((r * w * math.cos(th), r * w * math.sin(th) * SQUASH, zz)))
    rings.append((ring, z))
for k in range(len(rings) - 1):
    (a, za), (b, zb) = rings[k], rings[k + 1]
    for s in range(SEG):
        n = (s + 1) % SEG
        face = bm.faces.new((a[s], a[n], b[n], b[s]))
        for loop, (u, v) in zip(face.loops, ((s, za), (s + 1, za), (s + 1, zb), (s, zb))):
            loop[uv].uv = (u / SEG, v / H)
bottom = bm.faces.new(list(reversed(rings[0][0])))
top = bm.faces.new(rings[-1][0])
top.material_index = 1
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bag = new_obj("Bag", bm, [BURLAP, INSIDE])
for p in bag.data.polygons:
    p.use_smooth = True
bag.modifiers.new("Smooth", "SUBSURF").levels = 2

# ---------- rope helpers ----------
def frames(pts):
    """Tangent + parallel-transported normal at each point (no sudden twists)."""
    out, n = [], None
    for k, p in enumerate(pts):
        t = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized()
        if n is None:
            n = t.cross(Vector((0, 0, 1))) if abs(t.z) < 0.9 else t.cross(Vector((1, 0, 0)))
        n = (n - t * n.dot(t)).normalized()
        out.append((t, n, t.cross(n)))
    return out

def tube(bm, pts, r, sides=6):
    fr = frames(pts)
    rings = [[bm.verts.new(p + r * (math.cos(a) * n + math.sin(a) * b))
              for a in (2 * math.pi * i / sides for i in range(sides))] for p, (t, n, b) in zip(pts, fr)]
    for a, b in zip(rings, rings[1:]):
        for i in range(sides):
            bm.faces.new((a[i], a[(i + 1) % sides], b[(i + 1) % sides], b[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])

def rope(name, pts, R, twist=9.0):
    """Three twisted strands around a centre line."""
    fr = frames(pts)
    arc = [0.0]
    for a, b in zip(pts, pts[1:]):
        arc.append(arc[-1] + (b - a).length)
    bm = bmesh.new()
    for s in range(3):
        strand = [p + 0.5 * R * (math.cos(ph) * n + math.sin(ph) * b)
                  for p, (t, n, b), L in zip(pts, fr, arc)
                  for ph in [s * 2 * math.pi / 3 + twist * L]]
        tube(bm, strand, 0.58 * R)
    o = new_obj(name, bm, [ROPE])
    for p in o.data.polygons:
        p.use_smooth = True
    return o

def catmull(ctrl, n=24):
    c = [Vector(p) for p in ctrl]
    c = [c[0] * 2 - c[1]] + c + [c[-1] * 2 - c[-2]]
    out = []
    for i in range(1, len(c) - 2):
        p0, p1, p2, p3 = c[i - 1], c[i], c[i + 1], c[i + 2]
        for k in range(n):
            t = k / n
            out.append(0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(c[-2])
    return out

# rope wrapped twice around the neck
NR = 0.30 + 0.075
neck = [Vector((NR * math.cos(a), NR * math.sin(a) * SQUASH, 1.99 + 0.13 * a / (4 * math.pi)))
        for a in (4 * math.pi * k / 220 - math.radians(50) for k in range(221))]
rope("RopeNeck", neck, 0.075)

# two hanging ends: one through the tag down to a tassel, one straight to a tassel
TAG_AT = Vector((0.7, -0.82, 1.6))
END1 = catmull([(0.26, -0.24, 2.0), (0.52, -0.6, 1.88), TAG_AT, (0.9, -0.7, 1.35), (1.06, -0.55, 1.18)])
END2 = catmull([(0.3, -0.2, 2.08), (0.66, -0.5, 1.96), (0.95, -0.62, 1.6), (1.0, -0.72, 1.15), (0.94, -0.72, 0.86)])
rope("RopeEnd1", END1, 0.055)
rope("RopeEnd2", END2, 0.055)

# ---------- tassels ----------
def tassel(name, top):
    top = Vector(top)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.085)
    bmesh.ops.scale(bm, vec=(1, 1, 0.8), verts=bm.verts)
    bmesh.ops.translate(bm, vec=top, verts=bm.verts)
    bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.07, radius2=0.09, depth=0.06,
                          matrix=Matrix.Translation(top - Vector((0, 0, 0.09))))
    for k in range(44):
        rr = 1.0 if k % 2 else 0.6                         # two layers of threads = fuller tassel
        a = 2 * math.pi * k / 44
        p1 = top + Vector((0.05 * rr * math.cos(a), 0.05 * rr * math.sin(a), -0.11))
        p2 = top + Vector((0.13 * rr * math.cos(a), 0.13 * rr * math.sin(a), -0.52 - 0.03 * (k % 3)))
        tube(bm, [p1, p1.lerp(p2, 0.5), p2], 0.02, 4)
    return new_obj(name, bm, [TASSEL])

tassel("Tassel1", END1[-1] + Vector((0, 0, -0.02)))
tassel("Tassel2", END2[-1] + Vector((0, 0, -0.02)))

# ---------- wooden tag (origin = rope hole) ----------
T = 0.05
shape = [(-0.17, -0.46), (0.17, -0.46), (0.17, -0.04), (0.08, 0.08), (-0.08, 0.08), (-0.17, -0.04)]
bm = bmesh.new()
uvl = bm.loops.layers.uv.new()
front = [bm.verts.new((x, -T / 2, z)) for x, z in shape]
back = [bm.verts.new((x, T / 2, z)) for x, z in shape]
bm.faces.new(list(reversed(front)))
bm.faces.new(back)
for i in range(len(shape)):
    n = (i + 1) % len(shape)
    bm.faces.new((front[i], front[n], back[n], back[i]))
quad = [bm.verts.new((x, -T / 2 - 0.002, z)) for x, z in ((-0.14, -0.43), (0.14, -0.43), (0.14, -0.08), (-0.14, -0.08))]
f = bm.faces.new((quad[0], quad[3], quad[2], quad[1]))   # faces -Y (towards the camera)
f.material_index = 1
for loop in f.loops:
    co = loop.vert.co
    loop[uvl].uv = ((co.x + 0.14) / 0.28, (co.z + 0.43) / 0.35)
bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.032, radius2=0.032, depth=T + 0.012,
                      matrix=Matrix.Rotation(math.radians(90), 4, "X"))   # rope hole (its 12 faces come last)
tag = new_obj("Tag", bm, [WOOD, ENGRAVE, HOLE], TAG_AT)
for p in tag.data.polygons[-12:]:
    p.material_index = 2
tag.rotation_euler = [math.radians(a) for a in (4, 12, -14)]
tag.scale = (1.45, 1.45, 1.45)

# ---------- lights, camera, world ----------
def light(name, loc, energy, size, hexc="#fff1e0"):
    d = bpy.data.lights.new(name, "AREA")
    d.energy, d.size, d.color = energy, size, lin(hexc)
    o = bpy.data.objects.new(name, d)
    COL.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector((0, 0, 1.3)) - o.location).to_track_quat("-Z", "Y").to_euler()

light("Key", (-3.5, -5, 4.5), 700, 3, "#ffe2c0")
light("Fill", (4, -4, 2), 220, 4)
light("Rim", (2, 4, 4), 500, 2.5, "#ffd0a0")

cam_d = bpy.data.cameras.new("Camera")
cam_d.lens = 70
cam = bpy.data.objects.new("Camera", cam_d)
COL.objects.link(cam)
cam.location = (0.6, -10, 2.6)
cam.rotation_euler = (Vector((0.05, 0, 1.33)) - cam.location).to_track_quat("-Z", "Y").to_euler()
S.camera = cam

world = S.world or bpy.data.worlds.new("World")
S.world = world
bg = world.node_tree.nodes.get("Background")
bg.inputs[0].default_value = (*lin("#7a4636"), 1)
bg.inputs[1].default_value = 0.5

S.render.engine = "BLENDER_EEVEE"
S.render.resolution_x, S.render.resolution_y = 1080, 1200
S.render.film_transparent = False
try:
    S.view_settings.view_transform = "AgX"
    S.view_settings.look = "None"
except Exception:
    pass

print("Bag built:", len(COL.objects), "objects")
