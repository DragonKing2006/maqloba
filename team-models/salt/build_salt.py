# Salt assets: a single crystal, a pinch of small loose crystals, and a small mountain of salt.
# Run inside Blender. It CLEARS the current scene first.
# Scale: 1 Blender unit = 10 cm, so one crystal is about 3 mm (coarse salt). Same scale as rice.blend.
import bpy, bmesh, math, random
from mathutils import Vector, Matrix, Euler

random.seed(5)
S = bpy.context.scene
SALT_COLOR = "#ffffff"

# ---------- clear scene ----------
for coll in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras,
             bpy.data.armatures, bpy.data.images, bpy.data.collections):
    for d in list(coll):
        coll.remove(d)

def lin(h):
    h = h.lstrip("#")
    return tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))

def mat(name, hexc, rough, sss=0.0, coat=0.0, transmission=0.0):
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*lin(hexc), 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Subsurface Weight"].default_value = sss
    b.inputs["Coat Weight"].default_value = coat              # glassy sparkle on the facets
    b.inputs["Transmission Weight"].default_value = transmission
    m.diffuse_color = (*lin(hexc), 1)
    return m

SALT = mat("Salt", SALT_COLOR, 0.15, sss=0.2, coat=0.6)
CORE = mat("SaltCore", "#ececea", 0.4, sss=0.2)   # close to salt so gaps disappear
PLATE = mat("Ground", "#6b4a3a", 0.7)

def collection(name):
    c = bpy.data.collections.new(name)
    S.collection.children.link(c)
    return c

def new_obj(name, bm, mats, col, loc=(0, 0, 0), smooth=False):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = smooth      # salt stays flat-shaded: crisp crystal facets
    o = bpy.data.objects.new(name, me)
    col.objects.link(o)
    o.location = loc
    return o

CRYSTAL = 0.014                    # half-size of an average crystal

def add_crystal(bm, pos, size=1.0, flat=False):
    """Add one slightly uneven cube crystal at pos, randomly turned (or resting flat)."""
    s = CRYSTAL * size
    sc = Matrix.Diagonal((s * random.uniform(0.8, 1.2), s * random.uniform(0.8, 1.2), s * random.uniform(0.7, 1.1), 1))
    if flat:
        rot = Euler((random.uniform(-0.15, 0.15), random.uniform(-0.15, 0.15), random.uniform(0, math.pi))).to_matrix().to_4x4()
    else:
        rot = Euler([random.uniform(0, math.pi) for _ in range(3)]).to_matrix().to_4x4()
    bmesh.ops.create_cube(bm, size=2.0, matrix=Matrix.Translation(pos) @ rot @ sc)

# ---------- 1) single crystal (handy for instancing in a game) ----------
col = collection("SaltCrystal")
bm = bmesh.new()
add_crystal(bm, Vector((0, 0, CRYSTAL * 0.9)), 1.2, flat=True)
new_obj("SaltCrystal", bm, [SALT], col, (-1.05, 0.45, 0))

# ---------- 2) small loose salt pieces ----------
col = collection("SaltPieces")
bm = bmesh.new()
for i in range(45):
    r, a = 0.2 * math.sqrt(random.random()), random.uniform(0, 2 * math.pi)
    size = random.uniform(0.6, 1.2)
    add_crystal(bm, Vector((r * math.cos(a), r * math.sin(a), CRYSTAL * size * 0.8)), size, flat=True)
new_obj("SaltPieces", bm, [SALT], col, (-1.05, -0.2, 0))

# ---------- 3) small mountain of salt ----------
col = collection("SaltMound")
R, HGT = 0.7, 0.45             # mound radius and height (7 cm x 4.5 cm); salt piles a bit flatter

def mound_z(x, y):
    """Height of the mound surface: a peaked heap with a rounded top and a few lumps."""
    d = math.sqrt(x * x + y * y) / R
    if d >= 1:
        return 0.0
    lump = 0.02 * math.sin(x * 11 + 0.4) * math.cos(y * 9) * (1 - d)
    return HGT * (1 - d ** 1.4) ** 1.3 + lump

# core: a lumpy dome so gaps between crystals never show through
bm = bmesh.new()
N = 48
bmesh.ops.create_grid(bm, x_segments=N, y_segments=N, size=2 * R)
for v in bm.verts:
    x, y = v.co.x, v.co.y
    d = math.sqrt(x * x + y * y)
    if d > R:                                   # pull the square grid into a disc
        v.co.x, v.co.y = x * R / d, y * R / d
    v.co.z = mound_z(v.co.x * 0.985, v.co.y * 0.985) - 0.01
new_obj("SaltMoundCore", bm, [CORE], col, smooth=True)

# crystals: scattered over the surface, half-buried in it
bm = bmesh.new()
COUNT = 5200
placed = 0
while placed < COUNT:
    x, y = random.uniform(-R, R), random.uniform(-R, R)
    if x * x + y * y > (R * 1.02) ** 2:
        continue
    add_crystal(bm, Vector((x, y, mound_z(x, y) + 0.003)), random.uniform(0.6, 1.25))
    placed += 1
# a few crystals that rolled off onto the ground
for i in range(30):
    a, r = random.uniform(0, 2 * math.pi), random.uniform(R * 1.02, R * 1.35)
    size = random.uniform(0.6, 1.1)
    add_crystal(bm, Vector((r * math.cos(a), r * math.sin(a), CRYSTAL * size * 0.8)), size, flat=True)
new_obj("SaltMound", bm, [SALT], col)
for o in col.objects:
    o.location = (0.55, 0, 0)

# ---------- preview: ground, lights, camera ----------
col = collection("Preview")
bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=6)
new_obj("Ground", bm, [PLATE], col, (0, 0, -0.001))

def light(name, loc, energy, size, hexc):
    d = bpy.data.lights.new(name, "AREA")
    d.energy, d.size, d.color = energy, size, lin(hexc)
    o = bpy.data.objects.new(name, d)
    col.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector((0, 0, 0.2)) - o.location).to_track_quat("-Z", "Y").to_euler()

light("Key", (-2.5, -3, 4), 260, 1.5, "#fff0dc")   # smaller key = sharper sparkles
light("Fill", (3, -2.5, 1.5), 70, 3, "#e8f0ff")
light("Rim", (1, 3.5, 2.5), 220, 1.5, "#ffe0c0")

cam_d = bpy.data.cameras.new("Camera")
cam_d.lens = 50
cam = bpy.data.objects.new("Camera", cam_d)
col.objects.link(cam)
cam.location = (-0.15, -3.6, 1.7)
cam.rotation_euler = (Vector((-0.1, 0, 0.12)) - cam.location).to_track_quat("-Z", "Y").to_euler()
S.camera = cam

world = S.world or bpy.data.worlds.new("World")
S.world = world
bg = world.node_tree.nodes.get("Background")
bg.inputs[0].default_value = (*lin("#3a2a24"), 1)
bg.inputs[1].default_value = 0.6

S.render.engine = "BLENDER_EEVEE"
S.render.resolution_x, S.render.resolution_y = 1400, 900
S.view_settings.view_transform = "AgX"

print("Salt built:", {c.name: len(c.objects) for c in bpy.data.collections})
