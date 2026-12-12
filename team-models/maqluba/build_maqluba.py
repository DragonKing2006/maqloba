# 3D maqluba: a flipped golden rice dome on a white plate, crowned with fried eggplant and
# tomato slices, toasted almonds and parsley, with meat and eggplant showing in the sides.
# Run inside Blender. It CLEARS the current scene first.
# Scale: 1 Blender unit = 10 cm (same as rice.blend): the dome is ~20 cm across.
import bpy, bmesh, math, random
from mathutils import Vector, Matrix, Euler

random.seed(3)
S = bpy.context.scene

for coll in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras,
             bpy.data.armatures, bpy.data.images, bpy.data.collections):
    for d in list(coll):
        coll.remove(d)
COL = bpy.data.collections.new("Maqluba")
S.collection.children.link(COL)

def lin(h):
    h = h.lstrip("#")
    return tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))

def mat(name, hexc, rough=0.5, sss=0.0, coat=0.0):
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*lin(hexc), 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Subsurface Weight"].default_value = sss
    b.inputs["Coat Weight"].default_value = coat
    m.diffuse_color = (*lin(hexc), 1)
    return m

M = {
    "rice": mat("RiceGolden", "#e6a43a", 0.45, 0.25),
    "rice_brown": mat("RiceToasted", "#b86a22", 0.45, 0.2),
    "core": mat("RiceCore", "#c8862c", 0.6),
    "egg_skin": mat("EggplantSkin", "#1f1411", 0.35, coat=0.3),
    "egg_flesh": mat("EggplantFlesh", "#6f4322", 0.55),
    "egg_burn": mat("EggplantBrowned", "#3b2212", 0.6),
    "tomato": mat("Tomato", "#c3281a", 0.3, 0.3, 0.4),
    "tomato_in": mat("TomatoInside", "#e0553a", 0.35, 0.3),
    "almond": mat("Almond", "#c99052", 0.5),
    "almond_dark": mat("AlmondToasted", "#a0612b", 0.5),
    "parsley": mat("Parsley", "#3f7d24", 0.6),
    "meat": mat("Chicken", "#9a6234", 0.55),
    "plate": mat("Plate", "#f4f3f0", 0.2, coat=0.6),
}
BMS = {k: bmesh.new() for k in M}   # one mesh per material keeps it to a few objects

def align(n):
    """Rotation matrix that points local Z along n."""
    return n.to_track_quat("Z", "Y").to_matrix().to_4x4()

def ico(key, pos, scale, rot=Matrix(), sub=1):
    bmesh.ops.create_icosphere(BMS[key], subdivisions=sub, radius=1.0,
                               matrix=Matrix.Translation(pos) @ rot @ Matrix.Diagonal((*scale, 1)))

def disc(key, pos, r, h, rot, segs=16):
    bmesh.ops.create_cone(BMS[key], cap_ends=True, segments=segs, radius1=r, radius2=r, depth=h,
                          matrix=Matrix.Translation(pos) @ rot)

# ---------- dome profile (r, z) from the bottom edge up and over to the centre ----------
PROFILE = [(1.0, 0.0), (0.99, 0.2), (0.975, 0.4), (0.955, 0.55), (0.92, 0.65), (0.86, 0.72),
           (0.75, 0.77), (0.55, 0.79), (0.3, 0.805), (0.0, 0.81)]
SEG = 64

def top_z(r):
    """Height of the dome at radius r (on the top/shoulder)."""
    for (r1, z1), (r0, z0) in zip(PROFILE, PROFILE[1:]):
        if r0 <= r <= r1:
            return z0 + (z1 - z0) * (r - r0) / (r1 - r0)
    return 0.0

# core: lathe of the profile, so gaps between grains read as more rice
bm = BMS["core"]
rings = [[bm.verts.new((r * 0.985 * math.cos(2 * math.pi * s / SEG), r * 0.985 * math.sin(2 * math.pi * s / SEG), z - 0.01))
          for s in range(SEG)] for r, z in PROFILE[:-1]]
top = bm.verts.new((0, 0, PROFILE[-1][1] - 0.01))
for a, b in zip(rings, rings[1:]):
    for s in range(SEG):
        bm.faces.new((a[s], a[(s + 1) % SEG], b[(s + 1) % SEG], b[s]))
for s in range(SEG):
    bm.faces.new((rings[-1][s], rings[-1][(s + 1) % SEG], top))
bm.faces.new(list(reversed(rings[0])))

# ---------- rice grains over the whole dome (area-weighted along the profile) ----------
segs = []
for (r0, z0), (r1, z1) in zip(PROFILE, PROFILE[1:]):
    L = math.hypot(r1 - r0, z1 - z0)
    segs.append(((r0, z0), (r1, z1), L * (r0 + r1) / 2))
total = sum(w for *_, w in segs)
GRAIN = (0.035, 0.014, 0.012)
for i in range(6500):
    pick, acc = random.uniform(0, total), 0
    for (r0, z0), (r1, z1), w in segs:
        acc += w
        if acc >= pick:
            break
    t, th = random.random(), random.uniform(0, 2 * math.pi)
    r, z = r0 + (r1 - r0) * t, z0 + (z1 - z0) * t
    dr, dz = r1 - r0, z1 - z0
    n = Vector(((dz) * math.cos(th), (dz) * math.sin(th), -dr)).normalized()   # outward normal
    n = (n + Vector([random.uniform(-0.35, 0.35) for _ in range(3)])).normalized()
    pos = Vector((r * math.cos(th), r * math.sin(th), z)) + n * 0.006
    tang = n.cross(Vector((random.uniform(-1, 1), random.uniform(-1, 1), random.uniform(-1, 1)))).normalized()
    rot = Matrix((tang, n.cross(tang), n)).transposed().to_4x4()
    k = random.uniform(0.85, 1.1)
    ico("rice_brown" if random.random() < 0.22 else "rice", pos, (GRAIN[0] * k, GRAIN[1] * k, GRAIN[2] * k), rot)

# ---------- meat and eggplant pieces showing in the sides ----------
for i in range(34):
    th = random.uniform(0, 2 * math.pi)
    z = random.uniform(0.12, 0.62)
    r = 0.96 - (z / 0.65) * 0.03
    pos = Vector((r * math.cos(th), r * math.sin(th), z))
    rot = Euler([random.uniform(0, 3) for _ in range(3)]).to_matrix().to_4x4()
    if i % 3 == 0:   # dark eggplant layer peeking out
        ico("egg_skin", pos, (0.17, 0.1, 0.035), align(Vector((math.cos(th), math.sin(th), 0))) @ Euler((0, 0, random.uniform(0, 3))).to_matrix().to_4x4(), 2)
    else:            # chicken chunk
        ico("meat", pos, (random.uniform(0.1, 0.14), random.uniform(0.07, 0.1), random.uniform(0.06, 0.08)), rot, 1)  # faceted = shredded look

# ---------- fried eggplant slices round the shoulder, tomato slices between ----------
N_EGG = 8
for k in range(N_EGG):
    a = 2 * math.pi * k / N_EGG + 0.15
    rr = 0.7
    d = Vector((math.cos(a), math.sin(a), 0))
    n = (Vector((0, 0, 1)) * math.cos(math.radians(16)) + d * math.sin(math.radians(16))).normalized()
    rot = align(n)
    base = Vector((rr * d.x, rr * d.y, top_z(rr) + 0.03))
    rad = random.uniform(0.25, 0.28)
    disc("egg_skin", base, rad, 0.035, rot, 18)                       # dark skin ring
    disc("egg_flesh", base + n * 0.012, rad * 0.86, 0.035, rot, 18)  # golden-brown flesh
    disc("egg_flesh", base + n * 0.026, rad * 0.62, 0.004, rot, 14)
    disc("egg_burn", base + n * 0.03, rad * 0.4, 0.004, rot, 12)    # browned centre
for k in range(4):
    a = 2 * math.pi * k / 4 + 0.15 + math.pi / N_EGG
    rr = 0.5
    d = Vector((math.cos(a), math.sin(a), 0))
    n = (Vector((0, 0, 1)) * math.cos(math.radians(18)) + d * math.sin(math.radians(18))).normalized()
    base = Vector((rr * d.x, rr * d.y, top_z(rr) + 0.1))
    disc("tomato", base, 0.19, 0.035, align(n), 18)
    disc("tomato_in", base + n * 0.016, 0.15, 0.01, align(n), 14)
    for s in range(5):                                                # seed pockets
        b = 2 * math.pi * s / 5
        off = align(n) @ Vector((0.085 * math.cos(b), 0.085 * math.sin(b), 0))
        ico("tomato", base + n * 0.024 + off, (0.035, 0.022, 0.005), align(n) @ Euler((0, 0, b)).to_matrix().to_4x4())

# ---------- toasted almonds piled in the middle, parsley scattered through ----------
for i in range(60):
    r, a = 0.44 * math.sqrt(random.random()), random.uniform(0, 2 * math.pi)
    z = top_z(r) + 0.06 + (0.44 - r) * 0.22 + random.uniform(0, 0.04)
    rot = Euler((random.uniform(-0.4, 0.4), random.uniform(-0.4, 0.4), random.uniform(0, 3.2))).to_matrix().to_4x4()
    ico("almond_dark" if random.random() < 0.35 else "almond", Vector((r * math.cos(a), r * math.sin(a), z)),
        (0.085, 0.045, 0.026), rot, 2)
for i in range(90):
    r, a = 0.62 * math.sqrt(random.random()), random.uniform(0, 2 * math.pi)
    z = top_z(r) + 0.09 + max(0, 0.44 - r) * 0.22 + random.uniform(-0.01, 0.04)
    rot = Euler([random.uniform(0, 3) for _ in range(3)]).to_matrix().to_4x4()
    ico("parsley", Vector((r * math.cos(a), r * math.sin(a), z)), (0.025, 0.018, 0.004), rot)

# ---------- white plate ----------
PL = [(0.0, -0.02), (1.15, -0.02), (1.32, 0.0), (1.42, 0.05), (1.48, 0.08), (1.46, 0.09), (1.38, 0.06), (1.2, 0.0), (0.0, 0.0)]
bm = BMS["plate"]
rings = [[bm.verts.new((max(r, 0.001) * math.cos(2 * math.pi * s / SEG), max(r, 0.001) * math.sin(2 * math.pi * s / SEG), z))
          for s in range(SEG)] for r, z in PL]
for a, b in zip(rings, rings[1:]):
    for s in range(SEG):
        bm.faces.new((a[s], a[(s + 1) % SEG], b[(s + 1) % SEG], b[s]))

# ---------- turn the bmeshes into objects ----------
for key, bm in BMS.items():
    me = bpy.data.meshes.new(key)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(M[key])
    smooth = key in ("plate", "rice", "rice_brown", "almond", "almond_dark", "core", "egg_skin", "tomato")
    for p in me.polygons:
        p.use_smooth = smooth
    o = bpy.data.objects.new("Maqluba_" + key, me)
    COL.objects.link(o)
bpy.data.objects["Maqluba_plate"].modifiers.new("Smooth", "SUBSURF").levels = 1

# ---------- studio lights, camera, white background ----------
def light(name, loc, energy, size):
    d = bpy.data.lights.new(name, "AREA")
    d.energy, d.size = energy, size
    o = bpy.data.objects.new(name, d)
    COL.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector((0, 0, 0.4)) - o.location).to_track_quat("-Z", "Y").to_euler()

light("Key", (-3, -3.5, 5), 650, 3)
light("Fill", (4, -3, 2.5), 200, 4)
light("Rim", (1, 4, 4), 500, 3)

cam_d = bpy.data.cameras.new("Camera")
cam_d.lens = 60
cam = bpy.data.objects.new("Camera", cam_d)
COL.objects.link(cam)
cam.location = (0, -5.0, 2.7)
cam.rotation_euler = (Vector((0, 0, 0.36)) - cam.location).to_track_quat("-Z", "Y").to_euler()
S.camera = cam

world = S.world or bpy.data.worlds.new("World")
S.world = world
world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.35
S.render.film_transparent = True   # cut-out PNG; put it on any background
S.render.engine = "BLENDER_EEVEE"
S.render.resolution_x = S.render.resolution_y = 1080
S.view_settings.view_transform = "AgX"
S.view_settings.look = "AgX - Punchy"

print("Maqluba built:", sum(len(o.data.polygons) for o in COL.objects if o.type == "MESH"), "faces")
