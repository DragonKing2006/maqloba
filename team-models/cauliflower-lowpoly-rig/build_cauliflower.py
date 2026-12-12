# Low-poly 3D cauliflower character, built from the 2D reference.
# Run inside Blender (Scripting tab > Run Script). It CLEARS the current scene first.
import bpy, bmesh, math, random
from mathutils import Vector

S = bpy.context.scene
random.seed(7)  # same lumpy head every run

# ---------- clear scene ----------
for coll in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.lights,
             bpy.data.cameras, bpy.data.armatures, bpy.data.collections):
    for d in list(coll):
        coll.remove(d)
COL = bpy.data.collections.new("Cauliflower")
S.collection.children.link(COL)

# ---------- helpers ----------
def lin(h):
    h = h.lstrip("#")
    return tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))

TOON_GLOW = 0.28

def mat(name, hexc, rough=0.8, emit=0.0):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    b = m.node_tree.nodes["Principled BSDF"]
    c = (*lin(hexc), 1)
    b.inputs["Base Color"].default_value = c
    b.inputs["Roughness"].default_value = rough
    # a soft glow of the base colour keeps shadows from going grey (flat cartoon look)
    b.inputs["Emission Color"].default_value = c
    b.inputs["Emission Strength"].default_value = emit or TOON_GLOW
    b.inputs["Specular IOR Level"].default_value = 0.15
    m.diffuse_color = c
    return m

def obj(name, bm, loc, rot=None, m=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    COL.objects.link(o)
    o.location = loc
    if rot is not None:
        o.rotation_euler = rot
    if m:
        me.materials.append(m)
    return o

def deg(*a):
    return [math.radians(v) for v in a]

def ico(name, loc, r, m, scale=(1, 1, 1), sub=1, rot=None):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    return obj(name, bm, loc, rot, m)

def box(name, loc, size, m, rot=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    return obj(name, bm, loc, rot, m)

def rod(name, p1, p2, r1, r2, m, segs=8):
    """Cylinder (tapered from r1 to r2) running from point p1 to point p2."""
    p1, p2 = Vector(p1), Vector(p2)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r1, radius2=r2, depth=(p2 - p1).length)
    o = obj(name, bm, (p1 + p2) / 2, None, m)
    o.rotation_euler = (p2 - p1).to_track_quat("Z", "Y").to_euler()
    return o

def ring(name, center, axis, R, r, m, seg=12, sides=6):
    bm = bmesh.new()
    rings = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        rings.append([bm.verts.new(((R + r * math.cos(b)) * math.cos(a),
                                    (R + r * math.cos(b)) * math.sin(a), r * math.sin(b)))
                      for b in (2 * math.pi * j / sides for j in range(sides))])
    for i in range(seg):
        for j in range(sides):
            n, k = (i + 1) % seg, (j + 1) % sides
            bm.faces.new((rings[i][j], rings[n][j], rings[n][k], rings[i][k]))
    o = obj(name, bm, center, None, m)
    o.rotation_euler = Vector(axis).to_track_quat("Z", "Y").to_euler()
    return o

# ---------- palette ----------
SKIN   = mat("Skin", "#d6bb8e")
SKIN_D = mat("SkinDark", "#b89672")
SKIN_L = mat("SkinLight", "#e1ca9e")
LID    = mat("Eyelid", "#8a6a48")
EYE    = mat("EyeWhite", "#efd9a0", 0.4)
PUPIL  = mat("Pupil", "#2f2420", 0.3)
BROW   = mat("Brow", "#2f2420", 0.6)
BLUSH  = mat("Blush", "#e38b79", 0.7)
LIPS   = mat("Lips", "#a2284f", 0.35)
STICK  = mat("Stick", "#d9c196")
TEAL   = mat("ClipTeal", "#2a8a80", 0.35)
MAGENTA= mat("ClipMagenta", "#b8388c", 0.35)
PINK   = mat("ClipPink", "#e161be", 0.35)
OUTLINE= mat("Outline", "#2f2420", 1.0, 0.01)
OUTLINE.use_backface_culling = True

# ---------- head: core + florets ----------
HC = Vector((0, 0, 2.85))          # head center
A, B, C = 1.1, 0.85, 1.15          # head ellipsoid radii (x, y, z)
ico("HeadCore", HC, 1.0, SKIN, (A, B, C), 2)
N = 46
for i in range(N):  # golden-spiral points on the ellipsoid
    z = 1 - 2 * (i + 0.5) / N
    t = math.pi * (3 - math.sqrt(5)) * i
    d = Vector((math.sqrt(1 - z * z) * math.cos(t), math.sqrt(1 - z * z) * math.sin(t), z))
    if d.z < -0.55:                      # skip the underside
        continue
    if d.y < -0.45 and d.z < 0.45 and abs(d.x) < 0.75:  # keep the face area smooth
        continue
    p = HC + Vector((d.x * A, d.y * B, d.z * C)) * 0.88
    r = random.uniform(0.34, 0.5)
    ico(f"Floret{i}", p, r, random.choice((SKIN, SKIN, SKIN, SKIN_L, SKIN_D, SKIN_D)),
        (1, 1, random.uniform(0.8, 1.0)), 2, deg(random.uniform(0, 90), random.uniform(0, 90), 0))
FACE = ico("FaceLump", (0, -0.45, 2.55), 0.85, SKIN, (1.0, 0.75, 0.75), 2)

# ---------- face ----------
for s in (-1, 1):  # s = -1 is the character's right (screen left)
    x = s * 0.27
    ico(f"Eye{s}", (x, -1.0, 2.7), 0.21, EYE, (1.15, 0.45, 0.8), 2)
    ico(f"Pupil{s}", (x + 0.09, -1.08, 2.66), 0.065, PUPIL, (1, 0.5, 1.2), 1)
    box(f"Eyelid{s}", (x, -1.05, 2.83), (0.46, 0.05, 0.07), LID, deg(0, -s * 12, 0))
    box(f"Brow{s}", (x, -1.06, 2.93), (0.48, 0.07, 0.08), BROW, deg(0, -s * 22, 0))
    ico(f"Blush{s}", (s * 0.52, -0.93, 2.45), 0.17, BLUSH, (1.2, 0.3, 0.75), 2)
ico("LipTop", (0, -1.04, 2.31), 0.06, LIPS, (1.4, 0.6, 0.55))
ico("LipBottom", (0, -1.04, 2.26), 0.055, LIPS, (1.2, 0.6, 0.55))
ico("Mole", (-0.2, -1.04, 2.36), 0.025, PUPIL)

# ---------- hair clips (sticks with coloured rings) ----------
clips = [((-0.5, -0.85, 3.05), (-0.9, -1.0, 3.6), TEAL, (0.3,)),
         ((-0.1, -0.85, 3.15), (-0.18, -1.05, 3.95), MAGENTA, (0.45, 0.6)),
         ((0.5, -0.85, 3.1), (0.62, -1.0, 3.85), PINK, (0.45, 0.6))]
for i, (p1, p2, cm, ts) in enumerate(clips):
    rod(f"Clip{i}", p1, p2, 0.05, 0.04, STICK, 6)
    a, b = Vector(p1), Vector(p2)
    for j, t in enumerate(ts):
        ring(f"ClipRing{i}_{j}", a.lerp(b, t), b - a, 0.1, 0.045, cm)
        if len(ts) == 1:  # the teal clip has a doubled ring
            ring(f"ClipRing{i}_{j}b", a.lerp(b, t + 0.15), b - a, 0.1, 0.045, cm)

# ---------- arms ----------
for s in (-1, 1):
    sh, el, wr = (s * 0.66, -0.25, 1.9), (s * 0.92, -0.32, 1.4), (s * 0.95, -0.3, 0.88)
    rod(f"UpperArm{s}", sh, el, 0.05, 0.045, SKIN, 6)
    rod(f"LowerArm{s}", el, wr, 0.045, 0.04, SKIN, 6)
    ico(f"Elbow{s}", el, 0.05, SKIN)
    ico(f"Hand{s}", (wr[0], wr[1], wr[2] - 0.03), 0.07, SKIN, (1, 1, 1.3))

# ---------- legs ----------
for s in (-1, 1):
    x = s * 0.3
    rod(f"Thigh{s}", (x, 0, 0.85), (x, 0, 1.95), 0.16, 0.17, SKIN, 8)  # split at the knee so it can bend
    rod(f"Shin{s}", (x, 0, 0.15), (x, 0, 0.85), 0.15, 0.16, SKIN, 8)
    ico(f"Foot{s}", (x, -0.05, 0.13), 0.2, SKIN, (1, 1.15, 0.65), 2)
    for k in range(8):  # fluffy knee cuff
        a = 2 * math.pi * k / 8
        ico(f"Cuff{s}_{k}", (x + 0.17 * math.cos(a), 0.17 * math.sin(a), 0.85 + 0.04 * (k % 2)), 0.1,
            SKIN_L if k % 2 else SKIN)

# ---------- cartoon outline (inverted hull) on everything ----------
for o in list(COL.objects):
    if o.type != "MESH" or o.name.startswith(("Pupil", "Mole", "Lip", "Blush")):
        continue
    o.data.materials.append(OUTLINE)
    m = o.modifiers.new("Outline", "SOLIDIFY")
    m.thickness = 0.025
    m.offset = 1.0
    m.use_flip_normals = True
    m.use_rim = False
    m.material_offset = len(o.data.materials) - 1

# ---------- rig: simple FK skeleton, each part parented to one bone ----------
# .L = the character's left (+X, screen right when facing the camera)
arm_d = bpy.data.armatures.new("CauliRig")
rig = bpy.data.objects.new("CauliRig", arm_d)
COL.objects.link(rig)
rig.show_in_front = True
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
BONES = {}
def bone(name, head, tail, parent=None, connect=False):
    b = arm_d.edit_bones.new(name)
    b.head, b.tail = head, tail
    if parent:
        b.parent = arm_d.edit_bones[parent]
        b.use_connect = connect
    return b
bone("root", (0, 0, 0), (0, 0.8, 0))
bone("hips", (0, 0, 1.75), (0, 0, 2.1), "root")
bone("head", (0, 0, 2.1), (0, 0, 4.1), "hips", True)
for side, s in (("L", 1), ("R", -1)):
    x = s * 0.3
    bone(f"thigh.{side}", (x, 0, 1.95), (x, 0, 0.85), "hips")
    bone(f"shin.{side}", (x, 0, 0.85), (x, 0, 0.15), f"thigh.{side}", True)
    bone(f"foot.{side}", (x, 0, 0.15), (x, -0.35, 0.1), f"shin.{side}", True)
    bone(f"upper_arm.{side}", (s * 0.66, -0.25, 1.9), (s * 0.92, -0.32, 1.4), "hips")
    bone(f"forearm.{side}", (s * 0.92, -0.32, 1.4), (s * 0.95, -0.3, 0.88), f"upper_arm.{side}", True)
    bone(f"hand.{side}", (s * 0.95, -0.3, 0.88), (s * 0.95, -0.3, 0.72), f"forearm.{side}", True)
bpy.ops.object.mode_set(mode="OBJECT")

def bone_for(n):
    side = "R" if "-1" in n else "L"  # parts are named with s = -1 (right) or 1 (left)
    for pre, b in (("Thigh", "thigh"), ("Shin", "shin"), ("Cuff", "shin"), ("Foot", "foot"),
                   ("UpperArm", "upper_arm"), ("LowerArm", "forearm"), ("Elbow", "forearm"), ("Hand", "hand")):
        if n.startswith(pre):
            return f"{b}.{side}"
    return "head"  # head, face, florets, hair clips

bpy.context.view_layer.update()
for o in list(COL.objects):
    if o.type != "MESH":
        continue
    mw = o.matrix_world.copy()
    o.parent = rig
    o.parent_type = "BONE"
    o.parent_bone = bone_for(o.name)
    bpy.context.view_layer.update()
    o.matrix_world = mw  # keep it where it was

# ---------- lights, camera, render ----------
def light(name, kind, loc, energy, size, target):
    d = bpy.data.lights.new(name, kind)
    d.energy = energy
    if kind == "AREA":
        d.size = size
    o = bpy.data.objects.new(name, d)
    COL.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - o.location).to_track_quat("-Z", "Y").to_euler()
    return o

light("Key", "AREA", (-4, -6, 6), 700, 4, (0, 0, 2))
light("Fill", "AREA", (5, -5, 3), 180, 5, (0, 0, 2))
light("Rim", "AREA", (0, 5, 5), 500, 3, (0, 0, 2.5))

cam_d = bpy.data.cameras.new("Camera")
cam_d.lens = 85
cam = bpy.data.objects.new("Camera", cam_d)
COL.objects.link(cam)
cam.location = (3.2, -12.5, 3.4)
cam.rotation_euler = (Vector((0, 0, 2.05)) - cam.location).to_track_quat("-Z", "Y").to_euler()
S.camera = cam

world = S.world or bpy.data.worlds.new("World")
S.world = world
bg = world.node_tree.nodes.get("Background")
bg.inputs[0].default_value = (*lin("#cfc4b8"), 1)
bg.inputs[1].default_value = 0.9

S.render.engine = "BLENDER_EEVEE"
S.render.resolution_x, S.render.resolution_y = 1080, 1350
S.render.film_transparent = True
try:
    S.view_settings.view_transform = "Standard"  # keeps cartoon colours as picked
except Exception:
    pass

print("Cauliflower built:", len(COL.objects), "objects")
