# Game-ready maqluba (~5k triangles): the rice is painted into a generated texture instead of
# thousands of grain meshes; toppings are low-poly. Exports one object to maqluba_game.glb.
# Run inside Blender. It CLEARS the current scene first.
# Scale: 1 unit = 10 cm (same as maqluba.blend). Origin = centre of the plate's underside.
import bpy, bmesh, math, os, random
import numpy as np
from mathutils import Vector, Matrix, Euler

OUT = os.path.expanduser("~/Desktop/game2/maqluba")
random.seed(3)
rng = np.random.default_rng(3)
S = bpy.context.scene

for coll in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras,
             bpy.data.armatures, bpy.data.images, bpy.data.collections):
    for d in list(coll):
        coll.remove(d)

def hexf(h):
    return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])

def lin(h):
    return tuple(c ** 2.2 for c in hexf(h))

# ---------- dome profile (r, z), bottom edge -> centre; same shape as the full model ----------
PROFILE = [(1.0, 0.0), (0.99, 0.2), (0.975, 0.4), (0.955, 0.55), (0.92, 0.65), (0.86, 0.72),
           (0.75, 0.77), (0.55, 0.79), (0.3, 0.805), (0.0, 0.81)]
ARC = [0.0]
for (r0, z0), (r1, z1) in zip(PROFILE, PROFILE[1:]):
    ARC.append(ARC[-1] + math.hypot(r1 - r0, z1 - z0))

def top_z(r):
    for (r1, z1), (r0, z0) in zip(PROFILE, PROFILE[1:]):
        if r0 <= r <= r1:
            return z0 + (z1 - z0) * (r - r0) / (r1 - r0)
    return 0.0

# ---------- rice texture: thousands of grains painted into one image ----------
# Width spans the circumference (2*pi*1.0), height spans the profile's arc length,
# so a grain is the same size in both directions (~0.07 units long).
TW = 2048
PX = TW / (2 * math.pi)                    # pixels per unit
TH = int(ARC[-1] * PX)
img = np.zeros((TH, TW, 3))
img[:] = hexf("#a86e1f")                   # dark gaps between grains
GOLD, TOAST = hexf("#e6a43a"), hexf("#b86a22")
L, W = 0.036 * PX, 0.014 * PX              # grain half-length / half-width in pixels
R = int(L) + 2
yy, xx = np.mgrid[-R:R + 1, -R:R + 1]
for _ in range(int(TW * TH / (L * W * 2.2))):
    cx, cy = rng.uniform(0, TW), rng.uniform(0, TH)
    a = rng.uniform(0, math.pi)
    u = (xx - (cx % 1)) * math.cos(a) + (yy - (cy % 1)) * math.sin(a)
    v = -(xx - (cx % 1)) * math.sin(a) + (yy - (cy % 1)) * math.cos(a)
    d = (u / L) ** 2 + (v / W) ** 2
    mask = d < 1
    col = (TOAST if rng.random() < 0.22 else GOLD) * rng.uniform(0.9, 1.08)
    shade = (0.72 + 0.4 * (1 - d)) [..., None] * col          # rounded: bright middle, darker edge
    ys = (int(cy) + yy) ; xs = (int(cx) + xx) % TW              # wrap round the seam
    ok = mask & (ys >= 0) & (ys < TH)
    img[ys[ok], xs[ok]] = shade[ok]
rice_img = bpy.data.images.new("maqluba_rice", TW, TH)
rice_img.pixels.foreach_set(np.concatenate([np.clip(img, 0, 1), np.ones((TH, TW, 1))], 2).astype(np.float32).ravel())
rice_img.filepath_raw = os.path.join(OUT, "maqluba_rice.png")
rice_img.file_format = "PNG"
rice_img.save()
rice_img.pack()

# ---------- materials ----------
def mat(name, hexc=None, rough=0.5, image=None):
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = rough
    if image:
        t = m.node_tree.nodes.new("ShaderNodeTexImage")
        t.image = image
        m.node_tree.links.new(t.outputs["Color"], b.inputs["Base Color"])
    else:
        b.inputs["Base Color"].default_value = (*lin(hexc), 1)
    return m

MATS = {
    "rice": mat("Rice", rough=0.5, image=rice_img),
    "egg_skin": mat("EggplantSkin", "#1f1411", 0.35),
    "egg_flesh": mat("EggplantFlesh", "#6f4322", 0.55),
    "egg_burn": mat("EggplantBrowned", "#3b2212", 0.6),
    "tomato": mat("Tomato", "#c3281a", 0.3),
    "tomato_in": mat("TomatoInside", "#e0553a", 0.35),
    "almond": mat("Almond", "#c99052", 0.5),
    "almond_dark": mat("AlmondToasted", "#a0612b", 0.5),
    "parsley": mat("Parsley", "#3f7d24", 0.6),
    "meat": mat("Chicken", "#9a6234", 0.55),
    "plate": mat("Plate", "#f4f3f0", 0.2),
}
KEYS = list(MATS)
bm = bmesh.new()
uvl = bm.loops.layers.uv.new()

def tag(faces, key):
    for f in faces:
        f.material_index = KEYS.index(key)

def new_faces(fn):
    """Run a bmesh op and return every face touching the verts it created."""
    return {f for v in fn()["verts"] for f in v.link_faces}

def align(n):
    return n.to_track_quat("Z", "Y").to_matrix().to_4x4()

def ico(key, pos, scale, rot=Matrix()):
    tag(new_faces(lambda: bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0,
        matrix=Matrix.Translation(pos) @ rot @ Matrix.Diagonal((*scale, 1)))), key)

def disc(key, pos, r, h, rot, segs=12):
    tag(new_faces(lambda: bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r, radius2=r, depth=h,
        matrix=Matrix.Translation(pos) @ rot)), key)

def lathe(key, prof, segs, uv_v=None):
    rings = [[bm.verts.new((max(r, 1e-4) * math.cos(2 * math.pi * s / segs), max(r, 1e-4) * math.sin(2 * math.pi * s / segs), z))
              for s in range(segs)] for r, z in prof]
    for k, (a, b) in enumerate(zip(rings, rings[1:])):
        for s in range(segs):
            f = bm.faces.new((a[s], a[(s + 1) % segs], b[(s + 1) % segs], b[s]))
            f.material_index = KEYS.index(key)
            if uv_v:
                for loop, (u, v) in zip(f.loops, ((s, uv_v[k]), (s + 1, uv_v[k]), (s + 1, uv_v[k + 1]), (s, uv_v[k + 1]))):
                    loop[uvl].uv = (u / segs, v)
    return rings

# rice dome (textured); open underneath: it sits on the plate, and a bottom cap would darken the smooth shading
SEG = 32
lathe("rice", PROFILE, SEG, [a / ARC[-1] for a in ARC])

# meat + eggplant showing in the sides
for i in range(26):
    th = random.uniform(0, 2 * math.pi)
    z = random.uniform(0.12, 0.62)
    r = 0.975 - (z / 0.65) * 0.03
    pos = Vector((r * math.cos(th), r * math.sin(th), z))
    if i % 3 == 0:
        ico("egg_skin", pos, (0.17, 0.1, 0.035), align(Vector((math.cos(th), math.sin(th), 0))) @ Euler((0, 0, random.uniform(0, 3))).to_matrix().to_4x4())
    else:
        ico("meat", pos, (random.uniform(0.1, 0.14), random.uniform(0.07, 0.1), random.uniform(0.06, 0.08)),
            Euler([random.uniform(0, 3) for _ in range(3)]).to_matrix().to_4x4())

# eggplant ring + tomatoes
for k in range(8):
    a = 2 * math.pi * k / 8 + 0.15
    d = Vector((math.cos(a), math.sin(a), 0))
    n = (Vector((0, 0, 1)) * math.cos(math.radians(16)) + d * math.sin(math.radians(16))).normalized()
    base = Vector((0.7 * d.x, 0.7 * d.y, top_z(0.7) + 0.03))
    rad = random.uniform(0.25, 0.28)
    disc("egg_skin", base, rad, 0.035, align(n), 14)
    disc("egg_flesh", base + n * 0.013, rad * 0.86, 0.012, align(n), 14)
    disc("egg_burn", base + n * 0.02, rad * 0.4, 0.004, align(n), 8)
for k in range(4):
    a = 2 * math.pi * k / 4 + 0.15 + math.pi / 8
    d = Vector((math.cos(a), math.sin(a), 0))
    n = (Vector((0, 0, 1)) * math.cos(math.radians(18)) + d * math.sin(math.radians(18))).normalized()
    base = Vector((0.5 * d.x, 0.5 * d.y, top_z(0.5) + 0.1))
    disc("tomato", base, 0.19, 0.035, align(n), 12)
    disc("tomato_in", base + n * 0.016, 0.15, 0.01, align(n), 10)

# almonds + parsley
for i in range(50):
    r, a = 0.44 * math.sqrt(random.random()), random.uniform(0, 2 * math.pi)
    z = top_z(r) + 0.06 + (0.44 - r) * 0.22 + random.uniform(0, 0.04)
    ico("almond_dark" if random.random() < 0.35 else "almond", Vector((r * math.cos(a), r * math.sin(a), z)),
        (0.085, 0.045, 0.026), Euler((random.uniform(-0.4, 0.4), random.uniform(-0.4, 0.4), random.uniform(0, 3.2))).to_matrix().to_4x4())
for i in range(45):
    r, a = 0.62 * math.sqrt(random.random()), random.uniform(0, 2 * math.pi)
    z = top_z(r) + 0.09 + max(0, 0.44 - r) * 0.22 + random.uniform(-0.01, 0.04)
    disc("parsley", Vector((r * math.cos(a), r * math.sin(a), z)), 0.028, 0.006,
         Euler([random.uniform(0, 0.6), random.uniform(0, 0.6), random.uniform(0, 3)]).to_matrix().to_4x4(), 3)

# plate
lathe("plate", [(0.0, -0.02), (1.15, -0.02), (1.32, 0.0), (1.42, 0.05), (1.48, 0.08), (1.46, 0.09), (1.38, 0.06),
                (1.2, 0.0), (0.0, 0.0)], SEG)

# ---------- one object, smooth where it should be, export ----------
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bmesh.ops.translate(bm, vec=(0, 0, 0.02), verts=bm.verts)          # plate underside sits on z = 0
me = bpy.data.meshes.new("Maqluba")
bm.to_mesh(me)
bm.free()
for m in MATS.values():
    me.materials.append(m)
smooth = {KEYS.index(k) for k in ("rice", "plate", "almond", "almond_dark", "egg_skin")}
for p in me.polygons:
    p.use_smooth = p.material_index in smooth
obj = bpy.data.objects.new("Maqluba", me)
S.collection.objects.link(obj)
obj.select_set(True)
bpy.context.view_layer.objects.active = obj
tris = sum(len(p.vertices) - 2 for p in me.polygons)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "maqluba_game.glb"), export_format="GLB", use_selection=True)
print("Maqluba game version:", tris, "triangles,", TW, "x", TH, "rice texture")
