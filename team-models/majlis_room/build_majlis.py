# Low-poly 3D majlis room, built from the 2D reference image.
# Run inside Blender (Scripting tab > Run Script). It CLEARS the current scene first.
import bpy, bmesh, math, os
from mathutils import Vector

OUT_DIR = os.path.expanduser("~/Desktop/game2/majlis_room")
S = bpy.context.scene

# ---------- clear scene ----------
for coll in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.lights,
             bpy.data.cameras, bpy.data.collections):
    for d in list(coll):
        coll.remove(d)
COL = bpy.data.collections.new("Majlis")
S.collection.children.link(COL)

# ---------- helpers ----------
def lin(h):  # "#rrggbb" (sRGB) -> linear RGB
    h = h.lstrip("#")
    return tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))

def mat(name, hexc, rough=0.85, metal=0.0, emit=0.0):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    b = m.node_tree.nodes["Principled BSDF"]
    c = (*lin(hexc), 1)
    b.inputs["Base Color"].default_value = c
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = c
        b.inputs["Emission Strength"].default_value = emit
    m.diffuse_color = c
    return m

def obj(name, bm, loc, rot=(0, 0, 0), m=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    COL.objects.link(o)
    o.location = loc
    o.rotation_euler = [math.radians(a) for a in rot]
    if m:
        me.materials.append(m)
    return o

def box(name, loc, size, m, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    return obj(name, bm, loc, rot, m)

def cyl(name, loc, r1, r2, depth, m, segs=8, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r1, radius2=r2, depth=depth)
    return obj(name, bm, loc, rot, m)

def ico(name, loc, r, m, scale=(1, 1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=r)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    return obj(name, bm, loc, (0, 0, 0), m)

def torus(name, loc, R, r, m, rot=(0, 0, 0), seg=12, ring=6):
    bm = bmesh.new()
    rings = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        rings.append([bm.verts.new(((R + r * math.cos(b)) * math.cos(a),
                                    (R + r * math.cos(b)) * math.sin(a),
                                    r * math.sin(b)))
                      for b in (2 * math.pi * j / ring for j in range(ring))])
    for i in range(seg):
        for j in range(ring):
            n, k = (i + 1) % seg, (j + 1) % ring
            bm.faces.new((rings[i][j], rings[n][j], rings[n][k], rings[i][k]))
    return obj(name, bm, loc, rot, m)

def leaf(name, loc, length, width, m, tilt, yaw):
    # flat leaf whose origin sits at its base, pointing along +Y before rotation
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(width, length, 0.03), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0, length / 2, 0), verts=bm.verts)
    return obj(name, bm, loc, (tilt, 0, yaw), m)

def light(name, kind, loc, energy, hexc, size=0.1):
    d = bpy.data.lights.new(name, kind)
    d.energy = energy
    d.color = lin(hexc)
    if kind in ("POINT", "SPOT"):
        d.shadow_soft_size = size
    elif kind == "AREA":
        d.size = size
    o = bpy.data.objects.new(name, d)
    COL.objects.link(o)
    o.location = loc
    return o

def aim(o, target):
    o.rotation_euler = (Vector(target) - o.location).to_track_quat("-Z", "Y").to_euler()

# ---------- palette ----------
WALL   = mat("Wall", "#e7998a")
FLOOR  = mat("Floor", "#7c3330")
RUG    = mat("Rug", "#c4503f")
RUG_D  = mat("RugDark", "#a83c30")
RUG_L  = mat("RugLight", "#f2b583")
RED    = mat("Cushion", "#9b1d22", 0.95)
RED_D  = mat("CushionDark", "#6d1218", 0.95)
CREAM  = mat("Cream", "#f3cf9c")
WOOD   = mat("Wood", "#a5532a", 0.7)
WOOD_D = mat("WoodDark", "#6b2c15", 0.7)
GOLD   = mat("Gold", "#e8a93c", 0.35, 0.45)
GREEN  = mat("Leaf", "#6f8a2c")
GREEN_D= mat("LeafDark", "#4c6a22")
CLAY   = mat("Terracotta", "#c0723a")
PLASTIC= mat("Plastic", "#efe4cc", 0.5)
GREY   = mat("Electronics", "#8c8279", 0.5)
BLACK  = mat("Black", "#2a1a18", 0.5)
GLOW   = mat("LanternGlow", "#ffb04a", 0.5, 0, 2.5)
SUNSET = mat("Sunset", "#ff9a4a", 0.5, 0, 2.5)
SCREEN = mat("TVScreen", "#ff7d3a", 0.4, 0, 1.8)
CURTAIN= mat("Curtain", "#f7d99c", 0.9, 0, 0.25)
DATES  = mat("Dates", "#6b1a10", 0.4)

# ---------- room shell ----------
H = 4.2
box("Floor", (0, 0, -0.05), (10.4, 10.2, 0.1), FLOOR)
box("WallBack", (0, 5.1, H / 2), (10.6, 0.2, H), WALL)
box("WallLeft", (-5.2, 0, H / 2), (0.2, 10.2, H), WALL)
# right wall is split around the window hole (y 0.4..3.4, z 1.3..3.3) so sunlight gets in
box("WallRightA", (5.2, -2.3, H / 2), (0.2, 5.4, H), WALL)
box("WallRightB", (5.2, 4.3, H / 2), (0.2, 1.8, H), WALL)
box("WallRightC", (5.2, 1.9, 0.65), (0.2, 3.0, 1.3), WALL)
box("WallRightD", (5.2, 1.9, 3.75), (0.2, 3.0, 0.9), WALL)
box("CrownBack", (0, 4.98, 4.08), (10.2, 0.06, 0.1), CREAM)
box("CrownLeft", (-5.08, 0, 4.08), (0.06, 10.2, 0.1), CREAM)
box("CrownRight", (5.08, 0, 4.08), (0.06, 10.2, 0.1), CREAM)

# ---------- octagonal rug with diamond border ----------
RC = (0, -0.3)
for i, (r, m) in enumerate([(4.6, RUG_D), (4.12, RUG_L), (4.04, RUG_D), (3.62, RUG_L), (3.54, RUG)]):
    cyl(f"Rug{i}", (RC[0], RC[1], 0.01 + i * 0.006), r, r, 0.02, m, 8, (0, 0, 22.5))
corners = [Vector((RC[0] + 4.36 * math.cos(math.radians(22.5 + 45 * k)),
                   RC[1] + 4.36 * math.sin(math.radians(22.5 + 45 * k)), 0.05)) for k in range(8)]
for k in range(8):
    a, b = corners[k], corners[(k + 1) % 8]
    for t in range(5):
        p = a.lerp(b, (t + 0.5) / 5)
        box(f"RugMotif{k}_{t}", p, (0.22, 0.22, 0.01), RUG_L, (0, 0, 45))

# ---------- majlis floor seating ----------
def majlis(name, a, b, along, wall, inward):
    L, mid = b - a, (a + b) / 2
    seat_c, back_c, front = wall + inward * 0.45, wall + inward * 0.15, wall + inward * 0.9
    def P(u, v, z):  # u = along the wall, v = away from the wall
        return (u, v, z) if along == "x" else (v, u, z)
    def SZ(u, v, z):
        return (u, v, z) if along == "x" else (v, u, z)
    rot = (0, 45, 0) if along == "x" else (45, 0, 0)
    box(name + "Seat", P(mid, seat_c, 0.18), SZ(L, 0.9, 0.36), RED)
    box(name + "Back", P(mid, back_c, 0.78), SZ(L, 0.3, 0.84), RED)
    box(name + "TrimSeat", P(mid, front, 0.32), SZ(L, 0.04, 0.05), CREAM)
    box(name + "TrimBack", P(mid, back_c, 1.21), SZ(L, 0.32, 0.04), CREAM)
    n = max(1, round(L / 0.95))
    for i in range(n):
        u = a + (i + 0.5) * L / n
        box(f"{name}Dia{i}", P(u, wall + inward * 0.31, 0.8), SZ(0.3, 0.03, 0.3), CREAM, rot)
        box(f"{name}DiaIn{i}", P(u, wall + inward * 0.33, 0.8), SZ(0.15, 0.03, 0.15), RED_D, rot)
    m = max(1, round(L / 0.3))
    for i in range(m):
        box(f"{name}Dot{i}", P(a + (i + 0.5) * L / m, front + inward * 0.005, 0.17), SZ(0.08, 0.02, 0.08), CREAM, rot)

def bolster(name, loc, size):
    box(name, loc, size, RED)
    box(name + "Trim", (loc[0], loc[1], loc[2] + size[2] / 2), (size[0] + 0.01, size[1] + 0.01, 0.03), CREAM)

majlis("SofaL", -3.4, 4.2, "y", -5.1, +1)
majlis("SofaBL", -2.8, -1.35, "x", 5.0, -1)
majlis("SofaBR", 2.1, 5.1, "x", 5.0, -1)
majlis("SofaR", -3.4, 4.1, "y", 5.1, -1)
bolster("BolsterL", (-4.62, -3.15, 0.54), (0.75, 0.42, 0.36))
bolster("BolsterR", (4.62, -3.15, 0.54), (0.75, 0.42, 0.36))
bolster("BolsterBL", (-1.57, 4.55, 0.54), (0.42, 0.75, 0.36))
bolster("BolsterBR", (2.32, 4.55, 0.54), (0.42, 0.75, 0.36))

# ---------- arched double door ----------
box("DoorFrame", (0, 4.97, 1.35), (2.4, 0.1, 2.7), WOOD_D)
cyl("DoorArchFrame", (0, 4.97, 2.7), 1.2, 1.2, 0.1, WOOD_D, 16, (90, 0, 0))
box("DoorTip", (0, 4.97, 3.95), (0.4, 0.1, 0.4), WOOD_D, (0, 45, 0))
cyl("DoorArch", (0, 4.9, 2.7), 1.0, 1.0, 0.08, WOOD, 16, (90, 0, 0))
for s in (-1, 1):
    x = s * 0.5
    box(f"DoorPanel{s}", (x, 4.88, 1.35), (0.96, 0.1, 2.7), WOOD)
    box(f"DoorInsetLow{s}", (x, 4.82, 0.6), (0.65, 0.04, 0.8), WOOD_D)
    cyl(f"DoorRosette{s}", (x, 4.83, 2.05), 0.26, 0.26, 0.04, GOLD, 8, (90, 0, 0))
    cyl(f"DoorRosetteIn{s}", (x, 4.81, 2.05), 0.12, 0.12, 0.04, WOOD_D, 8, (90, 22.5, 0))
    torus(f"DoorRing{s}", (s * 0.22, 4.8, 1.3), 0.12, 0.025, GOLD, (90, 0, 0))

# ---------- wall lanterns ----------
for s in (-1, 1):
    x = s * 1.8
    box(f"LanternMount{s}", (x, 4.95, 2.7), (0.12, 0.1, 0.5), GOLD)
    cyl(f"LanternGlass{s}", (x, 4.8, 2.7), 0.15, 0.15, 0.42, GLOW, 6)
    cyl(f"LanternTop{s}", (x, 4.8, 2.98), 0.19, 0.05, 0.16, GOLD, 6)
    cyl(f"LanternBottom{s}", (x, 4.8, 2.44), 0.05, 0.18, 0.12, GOLD, 6)
    light(f"LanternLight{s}", "POINT", (x, 4.55, 2.7), 60, "#ffb060", 0.15)

# ---------- TV cabinet (back-left corner) ----------
CX, CY = -3.95, 4.62
box("CabSideL", (CX - 0.95, CY, 1.4), (0.1, 0.8, 2.8), WOOD)
box("CabSideR", (CX + 0.95, CY, 1.4), (0.1, 0.8, 2.8), WOOD)
box("CabBack", (CX, CY + 0.38, 1.4), (1.9, 0.05, 2.8), WOOD_D)
for z in (0.05, 1.0, 2.0, 2.8):
    box(f"CabShelf{z}", (CX, CY, z), (2.0, 0.82, 0.08), WOOD)
for s in (-1, 1):
    box(f"CabDoor{s}", (CX + s * 0.46, CY - 0.38, 0.52), (0.86, 0.05, 0.86), WOOD)
    box(f"CabDoorInset{s}", (CX + s * 0.46, CY - 0.41, 0.52), (0.6, 0.03, 0.6), WOOD_D)
    cyl(f"CabKnob{s}", (CX + s * 0.1, CY - 0.44, 0.55), 0.04, 0.04, 0.05, GOLD, 6, (90, 0, 0))
box("TV", (CX, CY - 0.02, 1.45), (1.2, 0.7, 0.82), GREY)
box("TVScreen", (CX - 0.1, CY - 0.38, 1.47), (0.82, 0.02, 0.6), SCREEN)
cyl("TVSun", (CX + 0.12, CY - 0.4, 1.58), 0.09, 0.09, 0.02, GLOW, 8, (90, 0, 0))
box("TVKnobs", (CX + 0.45, CY - 0.38, 1.45), (0.14, 0.02, 0.5), BLACK)
box("VCR1", (CX, CY - 0.05, 2.12), (1.3, 0.6, 0.16), GREY)
box("VCR1Slot", (CX - 0.15, CY - 0.36, 2.13), (0.6, 0.02, 0.04), BLACK)
box("VCR2", (CX, CY - 0.05, 1.08), (1.4, 0.6, 0.1), GREY)
# clock + teapot on top
cyl("ClockRim", (CX - 0.45, CY - 0.1, 3.15), 0.3, 0.3, 0.12, WOOD_D, 12, (90, 0, 0))
cyl("ClockFace", (CX - 0.45, CY - 0.17, 3.15), 0.24, 0.24, 0.02, PLASTIC, 12, (90, 0, 0))
box("ClockHandH", (CX - 0.45, CY - 0.19, 3.21), (0.03, 0.01, 0.14), BLACK)
box("ClockHandM", (CX - 0.39, CY - 0.19, 3.15), (0.14, 0.01, 0.03), BLACK)
ico("TeapotBody", (CX + 0.15, CY - 0.1, 3.0), 0.15, GOLD, (1, 1, 0.8))
cyl("TeapotLid", (CX + 0.15, CY - 0.1, 3.16), 0.08, 0.0, 0.18, GOLD, 8)
cyl("TeapotSpout", (CX + 0.32, CY - 0.1, 3.06), 0.04, 0.015, 0.25, GOLD, 6, (0, 50, 0))
# hanging plant on the right of the cabinet top
cyl("HangPot", (CX + 0.7, CY - 0.1, 2.98), 0.15, 0.2, 0.28, CLAY, 8)
for i, (dx, dz) in enumerate([(0.0, 3.15), (0.2, 3.05), (0.32, 2.85), (0.38, 2.6), (0.42, 2.35),
                              (0.44, 2.1), (0.4, 1.85), (0.15, 3.2), (0.28, 2.75), (0.47, 2.45)]):
    ico(f"HangLeaf{i}", (CX + 0.7 + dx, CY - 0.25 - (i % 3) * 0.05, dz), 0.13,
        GREEN if i % 2 else GREEN_D, (1, 0.5, 1.2))

# ---------- potted palm right of the door ----------
PX, PY = 1.5, 4.45
cyl("PalmPot", (PX, PY, 0.3), 0.22, 0.32, 0.6, CLAY, 8)
cyl("PalmPotRim", (PX, PY, 0.62), 0.34, 0.34, 0.06, CLAY, 8)
for i in range(9):
    leaf(f"PalmLeaf{i}", (PX, PY, 0.62), 0.9 + 0.15 * (i % 3), 0.12,
         GREEN if i % 2 else GREEN_D, 45 + 12 * (i % 3), i * 40)

# ---------- wall AC unit ----------
box("AC", (3.4, 4.85, 3.35), (1.1, 0.28, 0.55), PLASTIC)
for i in range(4):
    box(f"ACVent{i}", (3.3, 4.7, 3.48 - i * 0.08), (0.75, 0.02, 0.03), GREY)
box("ACPanel", (3.8, 4.7, 3.3), (0.18, 0.02, 0.25), GREY)

# ---------- window with curtains (right wall) ----------
glass = box("WindowGlass", (5.2, 1.9, 2.3), (0.02, 3.0, 2.0), SUNSET)
glass.visible_shadow = False  # let the sun pass through the glass
for i, (loc, size) in enumerate([((5.13, 1.9, 1.32), (0.1, 3.1, 0.1)), ((5.13, 1.9, 3.28), (0.1, 3.1, 0.1)),
                                 ((5.13, 0.42, 2.3), (0.1, 0.1, 2.0)), ((5.13, 3.38, 2.3), (0.1, 0.1, 2.0)),
                                 ((5.13, 1.4, 2.3), (0.06, 0.06, 2.0)), ((5.13, 2.4, 2.3), (0.06, 0.06, 2.0)),
                                 ((5.13, 1.9, 2.3), (0.06, 3.0, 0.06))]):
    box(f"WindowFrame{i}", loc, size, WOOD)
box("WindowSill", (5.0, 1.9, 1.25), (0.3, 3.3, 0.06), WOOD)
cyl("CurtainRod", (4.95, 1.9, 3.7), 0.04, 0.04, 4.0, WOOD_D, 8, (90, 0, 0))
for s, y in ((-1, 0.25), (1, 3.55)):
    box(f"Curtain{s}", (4.95, y, 2.45), (0.08, 0.55, 2.5), CURTAIN)
    torus(f"CurtainTie{s}", (4.93, y, 2.0), 0.3, 0.03, GOLD, (0, 90, 0))
    for e in (-2.05, 2.05):
        ico(f"RodEnd{s}{e}", (4.95, 1.9 + e, 3.7), 0.07, GOLD)

# ---------- small wooden side table (left) ----------
def table(name, x, y, w, d, h, top_m=WOOD):
    box(name + "Top", (x, y, h - 0.06), (w, d, 0.12), top_m)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box(f"{name}Leg{sx}{sy}", (x + sx * (w / 2 - 0.08), y + sy * (d / 2 - 0.08), (h - 0.12) / 2),
                (0.12, 0.12, h - 0.12), WOOD_D)
    box(name + "ApronX", (x, y, h - 0.17), (w - 0.1, d - 0.1, 0.1), WOOD)

table("SideTable", -2.3, 1.3, 0.85, 0.85, 0.62)

# ---------- ottoman with old telephone ----------
OX, OY = -2.6, -2.6
box("Ottoman", (OX, OY, 0.34), (1.3, 1.3, 0.62), RED)
box("OttomanTop", (OX, OY, 0.6), (1.33, 1.33, 0.04), CREAM)
for sx in (-1, 1):
    for sy in (-1, 1):
        cyl(f"Tassel{sx}{sy}", (OX + sx * 0.66, OY + sy * 0.66, 0.15), 0.08, 0.02, 0.28, GOLD, 6)
for face, (loc, size, rot, off) in enumerate([((OX, OY - 0.66, 0.34), (0.3, 0.03, 0.3), (0, 45, 0), (0, -0.01, 0)),
                                              ((OX + 0.66, OY, 0.34), (0.03, 0.3, 0.3), (45, 0, 0), (0.01, 0, 0))]):
    box(f"OttomanDia{face}", loc, size, CREAM, rot)
    box(f"OttomanDiaIn{face}", tuple(a + b for a, b in zip(loc, off)), tuple(v * 0.5 if v > 0.1 else v for v in size), RED_D, rot)
box("PhoneBase", (OX, OY, 0.78), (0.55, 0.45, 0.2), PLASTIC, (8, 0, 10))
box("PhoneKeys", (OX + 0.08, OY - 0.1, 0.89), (0.25, 0.18, 0.02), GREY, (8, 0, 10))
cyl("PhoneHandset", (OX - 0.05, OY + 0.12, 0.95), 0.06, 0.06, 0.6, PLASTIC, 8, (0, 90, 10))
for s in (-1, 1):
    box(f"PhoneCup{s}", (OX - 0.05 + s * 0.27, OY + 0.17, 0.93), (0.14, 0.18, 0.1), PLASTIC, (0, 0, 10))
torus("PhoneCord", (OX + 0.35, OY + 0.2, 0.75), 0.12, 0.02, PLASTIC, (0, 90, 0), 10, 4)

# ---------- coffee table with dallah, cups and dates ----------
TX, TY = 2.7, -1.6
table("CoffeeTable", TX, TY, 1.7, 1.3, 0.58)
for i, (loc, size) in enumerate([((TX, TY - 0.63, 0.62), (1.7, 0.05, 0.08)), ((TX, TY + 0.63, 0.62), (1.7, 0.05, 0.08)),
                                 ((TX - 0.83, TY, 0.62), (0.05, 1.3, 0.08)), ((TX + 0.83, TY, 0.62), (0.05, 1.3, 0.08))]):
    box(f"TrayRim{i}", loc, size, WOOD_D)
DX, DY, Z0 = TX + 0.35, TY + 0.25, 0.58
cyl("DallahBody", (DX, DY, Z0 + 0.18), 0.22, 0.15, 0.36, GOLD, 10)
cyl("DallahShoulder", (DX, DY, Z0 + 0.43), 0.15, 0.06, 0.14, GOLD, 10)
cyl("DallahNeck", (DX, DY, Z0 + 0.58), 0.06, 0.11, 0.18, GOLD, 10)
cyl("DallahLid", (DX, DY, Z0 + 0.74), 0.11, 0.0, 0.16, GOLD, 10)
ico("DallahFinial", (DX, DY, Z0 + 0.84), 0.04, GOLD)
cyl("DallahSpout", (DX - 0.24, DY, Z0 + 0.42), 0.05, 0.02, 0.5, GOLD, 6, (0, -45, 0))
torus("DallahHandle", (DX + 0.2, DY, Z0 + 0.4), 0.16, 0.025, GOLD, (90, 0, 0), 10, 5)
for i, (x, y) in enumerate([(-0.45, -0.25), (-0.2, -0.38), (-0.5, 0.05)]):
    cyl(f"Cup{i}", (TX + x, TY + y, Z0 + 0.06), 0.06, 0.08, 0.12, PLASTIC, 8)
cyl("DateBowl", (TX + 0.15, TY - 0.3, Z0 + 0.08), 0.16, 0.28, 0.16, PLASTIC, 10)
for i in range(7):
    a = i * 2 * math.pi / 7
    ico(f"Date{i}", (TX + 0.15 + 0.12 * math.cos(a), TY - 0.3 + 0.12 * math.sin(a), Z0 + 0.19 + 0.03 * (i % 2)),
        0.07, DATES, (1.3, 0.8, 0.8))

# ---------- lighting ----------
sun_d = bpy.data.lights.new("Sun", "SUN")
sun_d.energy = 5.0
sun_d.color = lin("#ffb878")
sun_d.angle = math.radians(1.5)
sun = bpy.data.objects.new("Sun", sun_d)
COL.objects.link(sun)
sun.rotation_euler = Vector((-1, -0.25, -0.55)).normalized().to_track_quat("-Z", "Y").to_euler()
fill = light("Fill", "AREA", (0, -3, 7), 1400, "#ffc8a0", 9)
aim(fill, (0, 0.5, 0))

world = S.world or bpy.data.worlds.new("World")
S.world = world
try:
    world.use_nodes = True
except Exception:
    pass
bg = world.node_tree.nodes.get("Background")
bg.inputs[0].default_value = (*lin("#4a2236"), 1)
bg.inputs[1].default_value = 1.0

# ---------- camera (perspective, 3/4 top view like the reference) ----------
cam_d = bpy.data.cameras.new("Camera")
cam_d.lens = 36
cam = bpy.data.objects.new("Camera", cam_d)
COL.objects.link(cam)
cam.location = (0, -10.5, 9.5)
aim(cam, (0, 0.5, 1.1))
S.camera = cam

# ---------- render settings ----------
S.render.engine = "BLENDER_EEVEE"
S.render.resolution_x = S.render.resolution_y = 1080
S.render.film_transparent = False
try:
    S.eevee.use_raytracing = True
    S.eevee.taa_render_samples = 64
except Exception:
    pass
try:
    S.view_settings.view_transform = "AgX"
    S.view_settings.look = "AgX - Punchy"
except Exception:
    pass

if __name__ == "__main__" or True:
    print("Majlis room built:", len(COL.objects), "objects")
