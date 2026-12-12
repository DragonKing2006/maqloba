# Grumpy potato character: lumpy pear-shaped body with sketchy ink lines, orange angry eyes,
# potato "eye" spots, twig arms, a leaf sprout and two little feet. Includes a simple FK rig.
# Run inside Blender. It CLEARS the current scene first.
import bpy, bmesh, math, random
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree

random.seed(4)
S = bpy.context.scene

for coll in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras,
             bpy.data.armatures, bpy.data.images, bpy.data.collections):
    for d in list(coll):
        coll.remove(d)
COL = bpy.data.collections.new("Potato")
S.collection.children.link(COL)

def lin(h):
    h = h.lstrip("#")
    return tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))

def mat(name, hexc, rough=0.7, emit=0.0):
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*lin(hexc), 1)
    b.inputs["Roughness"].default_value = rough
    if emit:
        b.inputs["Emission Color"].default_value = (*lin(hexc), 1)
        b.inputs["Emission Strength"].default_value = emit
    m.diffuse_color = (*lin(hexc), 1)
    return m

def skin_mat():
    """Tan potato skin with soft darker blotches (noise-driven)."""
    m = mat("PotatoSkin", "#c9915c", 0.75)
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 2.2
    noise.inputs["Detail"].default_value = 3.0
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.45, 0.62
    ramp.color_ramp.elements[0].color = (*lin("#b2763d"), 1)
    ramp.color_ramp.elements[1].color = (*lin("#cc8f52"), 1)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
    return m

SKIN = skin_mat()
TWIG = mat("Twig", "#c08a58", 0.7)
INK = mat("Ink", "#120d0b", 0.6)
SPOT = mat("SpotInside", "#8a5a33", 0.8)
IRIS = mat("Iris", "#ef8a1c", 0.35, 0.6)
PUPIL = mat("Pupil", "#1a0f08", 0.3)
LEAF = mat("Leaf", "#1f5228", 0.6)
FOOT = mat("Feet", "#7a4c2c", 0.7)

def obj(name, bm, m, smooth=True):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = smooth
    o = bpy.data.objects.new(name, me)
    COL.objects.link(o)
    return o

def align(n):
    return n.to_track_quat("Z", "Y").to_matrix().to_4x4()

# ---------- body: lumpy pear ----------
C = Vector((0, 0, 1.3))       # body centre
bm = bmesh.new()
bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1.0)
for v in bm.verts:
    x, y, z = v.co
    s = 1.0 - 0.2 * z                                      # wider bottom, narrower top (pear)
    X, Y, Z = x * 1.28 * s, y * 1.08 * s, z * 1.3
    if Z < -1.1:                                           # flatten the bottom a bit
        Z = -1.1 + (Z + 1.1) * 0.35
    lump = (1 + 0.035 * math.sin(2.7 * x + 1.1) * math.sin(3.1 * y + 0.3)
              + 0.03 * math.sin(4.2 * z + 2.0) * math.cos(2.0 * x)
              + 0.02 * math.sin(6.0 * x + 3.0 * z))
    v.co = C + Vector((X, Y, Z)) * lump
# face relief: brow ridge, nose and a pouty upper lip pushed out of the front
for v in bm.verts:
    d = (v.co - C)
    for centre, rad, amt in (((0, -1, 0.62), 0.45, 0.12),   # brow ridge
                             ((0, -1, 0.42), 0.32, 0.14),    # nose bulge
                             ((0, -1, 0.22), 0.55, 0.09)):   # upper lip
        c = Vector(centre).normalized()
        w = max(0.0, 1 - (d.normalized() - c).length / rad)
        v.co += d.normalized() * amt * w * w
bvh = BVHTree.FromBMesh(bm)
BODY = obj("PotatoBody", bm, SKIN)

def surf(az, el, lift=0.012):
    """Point + normal on the body surface in the direction (azimuth, elevation) in degrees.
    az 0 = front (-Y), positive az = character's left (+X)."""
    a, e = math.radians(az), math.radians(el)
    d = Vector((math.cos(e) * math.sin(a), -math.cos(e) * math.cos(a), math.sin(e)))
    loc, nrm, *_ = bvh.ray_cast(C, d)
    return loc + nrm * lift, nrm

# ---------- ink strokes ----------
def tube(bm, pts, radii, sides=5):
    n = None
    rings = []
    for k, p in enumerate(pts):
        t = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized()
        if n is None:
            n = t.cross(Vector((0, 0, 1))) if abs(t.z) < 0.9 else t.cross(Vector((1, 0, 0)))
        n = (n - t * n.dot(t)).normalized()
        b = t.cross(n)
        rings.append([bm.verts.new(p + radii[k] * (math.cos(a) * n + math.sin(a) * b))
                      for a in (2 * math.pi * i / sides for i in range(sides))])
    for a, b in zip(rings, rings[1:]):
        for i in range(sides):
            bm.faces.new((a[i], a[(i + 1) % sides], b[(i + 1) % sides], b[i]))

INK_BM = bmesh.new()
def ribbon(bm, pts, nrms, widths, thick=0.004):
    """Flat strip lying on the surface: width across the skin, almost no height."""
    rings = []
    for k, (p, nm) in enumerate(zip(pts, nrms)):
        t = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized()
        side = t.cross(nm).normalized() * widths[k]
        up = nm * thick
        rings.append([bm.verts.new(p + side), bm.verts.new(p + up), bm.verts.new(p - side), bm.verts.new(p - up * 0.5)])
    for a, b in zip(rings, rings[1:]):
        for i in range(4):
            bm.faces.new((a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]))

def stroke(ctrl, w=0.022, steps=10):
    """Sketchy marker line through (az, el) control points, drawn flat on the skin and tapered at both ends."""
    w *= 1.7                       # bold marker lines like the reference
    pts, nrms = [], []
    samples = [(a0 + (a1 - a0) * k / steps, e0 + (e1 - e0) * k / steps)
               for (a0, e0), (a1, e1) in zip(ctrl, ctrl[1:]) for k in range(steps)] + [ctrl[-1]]
    for az, el in samples:
        p, nm = surf(az, el, 0.004)
        pts.append(p); nrms.append(nm)
    n = len(pts)
    ribbon(INK_BM, pts, nrms, [w * (0.3 + 0.7 * math.sin(math.pi * (i + 0.5) / n)) for i in range(n)])

stroke([(-34, 30), (-10, 32), (12, 31), (34, 27)], 0.026)        # long frowning mouth
stroke([(-18, 24), (-4, 21), (8, 23)], 0.018)                    # lower lip
stroke([(-14, 20), (-2, 16)], 0.014)                             # lip crease
stroke([(-58, 26), (-40, 26)], 0.022)                            # cheek dash (left of mouth)
stroke([(-6, 52), (-4, 60)], 0.012); stroke([(4, 52), (6, 60)], 0.012)  # frown lines over the nose
stroke([(-12, 18), (-11, 4), (-13, -14)], 0.014)                 # belly line
stroke([(18, 18), (30, 12), (40, 6)], 0.018); stroke([(40, 6), (34, 4)], 0.014)  # chest line with a hook
stroke([(52, 4), (60, 6), (56, 1), (62, -2), (54, -4)], 0.014)   # little curl on the right
stroke([(-48, -52), (-36, -62)], 0.018); stroke([(-8, -66), (-4, -60)], 0.012)    # marks near the bottom
stroke([(28, -66), (36, -62)], 0.014)

# ---------- eyes and angry brows ----------
EYE_BM, PUP_BM = bmesh.new(), bmesh.new()
for s in (-1, 1):
    p, n = surf(s * 16, 45, -0.015)
    bmesh.ops.create_icosphere(EYE_BM, subdivisions=2, radius=1.0,
                               matrix=Matrix.Translation(p) @ align(n) @ Matrix.Diagonal((0.19, 0.13, 0.05, 1)))
    pp, _ = surf(s * 16 - s * 3.5, 44.5, 0.035)
    bmesh.ops.create_icosphere(PUP_BM, subdivisions=1, radius=1.0,
                               matrix=Matrix.Translation(pp) @ align(n) @ Matrix.Diagonal((0.06, 0.08, 0.025, 1)))
    stroke([(s * 32, 56), (s * 20, 53.5), (s * 6, 49)], 0.04)     # brow: thick, low at the middle
    stroke([(s * 26, 49.5), (s * 16, 47.5), (s * 7, 45)], 0.022)   # angry lid: slants down to the nose like the brow
    stroke([(s * 24, 40), (s * 15, 40.5), (s * 9, 42)], 0.01)      # thin lower lid
obj("PotatoEyes", EYE_BM, IRIS)
obj("PotatoPupils", PUP_BM, PUPIL)

# ---------- potato "eyes": inked oval rings with a darker dip ----------
SPOT_BM = bmesh.new()
def spot(az, el, size):
    ring = []
    for k in range(13):
        a = 2 * math.pi * k / 12
        ring.append((az + size * 1.4 * math.cos(a), el + size * math.sin(a)))
    stroke(ring, 0.016, 3)
    p, n = surf(az, el, 0.003)
    bmesh.ops.create_icosphere(SPOT_BM, subdivisions=1, radius=1.0,
                               matrix=Matrix.Translation(p) @ align(n) @ Matrix.Diagonal((size * 0.024, size * 0.018, 0.006, 1)))
spot(37, 50, 4.5); spot(43, 38, 6.0)                 # two by the right eye
spot(-44, -2, 6.0); spot(-55, 0, 3.4)                # pair on the left
spot(32, -44, 7.5); spot(39, -58, 2.2); spot(44, -54, 1.8)   # big one low right + two dots
obj("PotatoSpots", SPOT_BM, SPOT)
obj("PotatoInk", INK_BM, INK)

# ---------- twig arms, sprout, feet ----------
def rod(bm, p1, p2, r1, r2, segs=6):
    p1, p2 = Vector(p1), Vector(p2)
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r1, radius2=r2, depth=(p2 - p1).length,
                          matrix=Matrix.Translation((p1 + p2) / 2) @ align((p2 - p1).normalized()))

ARMS = {}
for side, s in (("L", 1), ("R", -1)):
    bm = bmesh.new()
    sh, _ = surf(s * 84, 22, -0.05)
    hand = sh + Vector((s * 0.38, -0.05, 0.05))
    rod(bm, sh, hand, 0.045, 0.03)
    for dz, dy in ((0.07, 0), (-0.02, -0.04), (0.0, 0.05)):        # three little twig fingers
        rod(bm, hand, hand + Vector((s * 0.14, dy, dz)), 0.022, 0.01, 5)
    rod(bm, hand - Vector((s * 0.1, 0, 0)), hand + Vector((-s * 0.02, 0, -0.1)), 0.02, 0.01, 5)
    ARMS[side] = (obj(f"PotatoArm.{side}", bm, TWIG), sh, hand)

top, top_n = surf(0, 90, -0.03)
bm = bmesh.new()
rod(bm, top, top + Vector((0.02, 0, 0.12)), 0.035, 0.025)
bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0,
                           matrix=Matrix.Translation(top + Vector((0.06, 0, 0.24))) @ Euler((0.2, -0.5, 0.3)).to_matrix().to_4x4()
                           @ Matrix.Diagonal((0.14, 0.045, 0.2, 1)))
SPROUT = obj("PotatoSprout", bm, LEAF)
bm = bmesh.new()                                                  # little curled root by the sprout
curl = [top + Vector((-0.04 - 0.2 * t, -0.04 * t, 0.06 + 0.12 * math.sin(math.pi * t))) for t in (i / 10 for i in range(11))]
tube(bm, curl, [0.03 * (1 - 0.6 * i / 10) for i in range(11)], 6)
ROOT = obj("PotatoRootCurl", bm, TWIG)

FEET = {}
for side, s in (("L", 1), ("R", -1)):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0,
                               matrix=Matrix.Translation((s * 0.5, -0.15, 0.07)) @ Matrix.Diagonal((0.3, 0.22, 0.08, 1)))
    FEET[side] = obj(f"PotatoFoot.{side}", bm, FOOT)

# ---------- rig ----------
arm_d = bpy.data.armatures.new("PotatoRig")
rig = bpy.data.objects.new("PotatoRig", arm_d)
COL.objects.link(rig)
rig.show_in_front = True
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
def bone(name, head, tail, parent=None):
    b = arm_d.edit_bones.new(name)
    b.head, b.tail = head, tail
    if parent:
        b.parent = arm_d.edit_bones[parent]
    return b
bone("root", (0, 0, 0), (0, 0.8, 0))
bone("body", (0, 0, 0.25), (0, 0, 2.7), "root")
bone("sprout", tuple(top), tuple(top + Vector((0, 0, 0.35))), "body")
for side, (o, sh, hand) in ARMS.items():
    bone(f"arm.{side}", tuple(sh), tuple(hand), "body")
for side, s in (("L", 1), ("R", -1)):
    bone(f"foot.{side}", (s * 0.45, 0, 0.12), (s * 0.45, -0.35, 0.07), "root")
bpy.ops.object.mode_set(mode="OBJECT")

def bone_for(o):
    n = o.name
    if n.startswith("PotatoArm."):
        return "arm." + n[-1]
    if n.startswith("PotatoFoot."):
        return "foot." + n[-1]
    if n in ("PotatoSprout", "PotatoRootCurl"):
        return "sprout"
    return "body"

bpy.context.view_layer.update()
for o in list(COL.objects):
    if o.type != "MESH":
        continue
    mw = o.matrix_world.copy()
    o.parent, o.parent_type, o.parent_bone = rig, "BONE", bone_for(o)
    bpy.context.view_layer.update()
    o.matrix_world = mw

# ---------- lights, camera ----------
def light(name, loc, energy, size):
    d = bpy.data.lights.new(name, "AREA")
    d.energy, d.size = energy, size
    o = bpy.data.objects.new(name, d)
    COL.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector((0, 0, 1.4)) - o.location).to_track_quat("-Z", "Y").to_euler()

light("Key", (-4, -6, 6), 1300, 4)
light("Fill", (5, -5, 1.2), 750, 5)
light("Rim", (0, 6, 5), 700, 3)
cam_d = bpy.data.cameras.new("Camera")
cam_d.lens = 85
cam = bpy.data.objects.new("Camera", cam_d)
COL.objects.link(cam)
S.camera = cam

def view(az_deg, dist=11.5, h=1.7):
    a = math.radians(az_deg)
    cam.location = (dist * math.sin(a), -dist * math.cos(a), h)
    cam.rotation_euler = (Vector((0, 0, 1.35)) - cam.location).to_track_quat("-Z", "Y").to_euler()

view(0)
world = S.world or bpy.data.worlds.new("World")
S.world = world
world.node_tree.nodes["Background"].inputs[0].default_value = (*lin("#22212b"), 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.6
S.render.film_transparent = True   # cut-out renders
S.render.engine = "BLENDER_EEVEE"
S.render.resolution_x, S.render.resolution_y = 800, 900
S.view_settings.view_transform = "AgX"
S.view_settings.look = "AgX - Punchy"
print("Potato built:", len([o for o in COL.objects if o.type == "MESH"]), "meshes,", len(arm_d.bones), "bones")
