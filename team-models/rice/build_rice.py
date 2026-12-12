# Rice assets: a single grain, a handful of small loose grains, and a small mountain of rice.
# Run inside Blender. It CLEARS the current scene first.
# Scale: 1 Blender unit = 10 cm, so one grain is about 7 mm long.
import bpy, bmesh, math, random
from mathutils import Vector, Matrix

random.seed(11)
S = bpy.context.scene
RICE_COLOR = "#f5ab2e"      # golden maqluba (turmeric) rice; "#f4eedf" for plain white

# ---------- clear scene ----------
for coll in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras,
             bpy.data.armatures, bpy.data.images, bpy.data.collections):
    for d in list(coll):
        coll.remove(d)

def lin(h):
    h = h.lstrip("#")
    return tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))

def mat(name, hexc, rough, sss=0.0):
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*lin(hexc), 1)
    b.inputs["Roughness"].default_value = rough
    if sss:  # cooked rice is slightly see-through
        b.inputs["Subsurface Weight"].default_value = sss
        b.inputs["Subsurface Radius"].default_value = (0.05, 0.04, 0.03)
    m.diffuse_color = (*lin(hexc), 1)
    return m

RICE = mat("Rice", RICE_COLOR, 0.35, 0.35)
CORE = mat("RiceCore", "#d98a22", 0.5, 0.2)  # close to rice so gaps disappear
PLATE = mat("Ground", "#6b4a3a", 0.7)

def collection(name):
    c = bpy.data.collections.new(name)
    S.collection.children.link(c)
    return c

def new_obj(name, bm, mats, col, loc=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    col.objects.link(o)
    o.location = loc
    return o

GRAIN = (0.035, 0.014, 0.012)   # half-length, half-width, half-height

def add_grain(bm, pos, x_axis, z_axis, size=1.0):
    """Add one rice grain to bm: long axis along x_axis, lying flat against z_axis."""
    z = z_axis.normalized()
    x = (x_axis - z * x_axis.dot(z)).normalized()
    y = z.cross(x)
    rot = Matrix((x, y, z)).transposed().to_4x4()
    sc = Matrix.Diagonal((GRAIN[0] * size, GRAIN[1] * size, GRAIN[2] * size, 1))
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0, matrix=Matrix.Translation(pos) @ rot @ sc)

def rand_dir():
    a = random.uniform(0, 2 * math.pi)
    return Vector((math.cos(a), math.sin(a), random.uniform(-0.3, 0.3)))

# ---------- 1) single grain (handy for instancing in a game) ----------
col = collection("RiceGrain")
bm = bmesh.new()
add_grain(bm, Vector((0, 0, GRAIN[2])), Vector((1, 0, 0)), Vector((0, 0, 1)))
new_obj("RiceGrain", bm, [RICE], col, (-1.05, 0.45, 0))

# ---------- 2) small loose rice pieces ----------
col = collection("RicePieces")
bm = bmesh.new()
for i in range(28):
    r, a = 0.22 * math.sqrt(random.random()), random.uniform(0, 2 * math.pi)
    tilt = Vector((random.uniform(-0.25, 0.25), random.uniform(-0.25, 0.25), 1))
    add_grain(bm, Vector((r * math.cos(a), r * math.sin(a), GRAIN[2] * 0.9)), rand_dir(), tilt,
              random.uniform(0.85, 1.1))
new_obj("RicePieces", bm, [RICE], col, (-1.05, -0.2, 0))

# ---------- 3) small mountain of rice ----------
col = collection("RiceMound")
R, HGT = 0.75, 0.55            # mound radius and height (7.5 cm x 5.5 cm)

def mound_z(x, y):
    """Height of the mound surface: a peaked heap with a rounded top and a few lumps."""
    d = math.sqrt(x * x + y * y) / R
    if d >= 1:
        return 0.0
    lump = 0.03 * math.sin(x * 9 + 1.3) * math.cos(y * 8) * (1 - d)
    return HGT * (1 - d ** 1.5) ** 1.4 + lump

# core: a lumpy dome so gaps between grains never show through
bm = bmesh.new()
N = 48
bmesh.ops.create_grid(bm, x_segments=N, y_segments=N, size=2 * R)  # at least R wide either way
for v in bm.verts:
    x, y = v.co.x, v.co.y
    d = math.sqrt(x * x + y * y)
    if d > R:                                   # pull the square grid into a disc
        v.co.x, v.co.y = x * R / d, y * R / d
    v.co.z = mound_z(v.co.x * 0.985, v.co.y * 0.985) - 0.012
new_obj("RiceMoundCore", bm, [CORE], col)

# grains: scattered over the surface, area-uniform, each lying along the slope
bm = bmesh.new()
COUNT = 3600
placed = 0
while placed < COUNT:
    x, y = random.uniform(-R, R), random.uniform(-R, R)
    if x * x + y * y > (R * 1.02) ** 2:
        continue
    z = mound_z(x, y)
    e = 0.01                                     # surface normal from the height slope
    n = Vector((-(mound_z(x + e, y) - mound_z(x - e, y)) / (2 * e),
                -(mound_z(x, y + e) - mound_z(x, y - e)) / (2 * e), 1)).normalized()
    n = (n + Vector((random.uniform(-0.3, 0.3), random.uniform(-0.3, 0.3), 0))).normalized()
    add_grain(bm, Vector((x, y, z)) + n * 0.004, rand_dir(), n, random.uniform(0.85, 1.1))
    placed += 1
# a few grains that rolled off onto the ground
for i in range(18):
    a, r = random.uniform(0, 2 * math.pi), random.uniform(R * 1.02, R * 1.35)
    add_grain(bm, Vector((r * math.cos(a), r * math.sin(a), GRAIN[2] * 0.9)), rand_dir(), Vector((0, 0, 1)))
new_obj("RiceMound", bm, [RICE], col)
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

light("Key", (-2.5, -3, 4), 260, 2.5, "#fff0dc")
light("Fill", (3, -2.5, 1.5), 70, 3, "#e8f0ff")
light("Rim", (1, 3.5, 2.5), 180, 2, "#ffe0c0")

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

print("Rice built:", {c.name: len(c.objects) for c in bpy.data.collections})
