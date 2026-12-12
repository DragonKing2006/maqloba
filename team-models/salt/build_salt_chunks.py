# Game-ready salt chunks that fall on the player in the Maqlouba salt storm.
# Builds 4 low-poly variants (SaltChunk_0..3), each centred on its origin and about 1.2 units wide
# (the size of the old placeholder crystal in src/world/Hazards.ts), then exports salt_chunks.glb.
# Run inside Blender. It CLEARS the current scene first.
import bpy, bmesh, math, os, random
from mathutils import Vector, Matrix, Euler

OUT = os.path.expanduser("~/Desktop/game2/salt")
random.seed(21)
S = bpy.context.scene

for coll in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras,
             bpy.data.armatures, bpy.data.images, bpy.data.collections):
    for d in list(coll):
        coll.remove(d)

def lin(h):
    h = h.lstrip("#")
    return tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))

SALT = bpy.data.materials.new("SaltCrystal")
b = SALT.node_tree.nodes["Principled BSDF"]
b.inputs["Base Color"].default_value = (*lin("#f3f7fa"), 1)   # white with a cool icy tint
b.inputs["Roughness"].default_value = 0.2
b.inputs["Coat Weight"].default_value = 0.5

CHUNKS = bpy.data.collections.new("SaltChunks")
S.collection.children.link(CHUNKS)

def cube(bm, center, size, rot):
    """A bevelled box: crisp crystal look in ~26 faces."""
    m = Matrix.Translation(center) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Diagonal((*size, 1))
    new = bmesh.ops.create_cube(bm, size=1.0, matrix=m)["verts"]
    edges = list({e for v in new for e in v.link_edges})
    bmesh.ops.bevel(bm, geom=new + edges, offset=0.07, segments=1, affect="EDGES", profile=0.5)

def chunk(name, parts, x):
    bm = bmesh.new()
    for center, size, rot in parts:
        cube(bm, Vector(center), size, rot)
    # centre the chunk on its origin and scale it to ~1.2 units across
    lo = Vector([min(v.co[i] for v in bm.verts) for i in range(3)])
    hi = Vector([max(v.co[i] for v in bm.verts) for i in range(3)])
    bmesh.ops.translate(bm, vec=-(lo + hi) / 2, verts=bm.verts)
    bmesh.ops.scale(bm, vec=Vector((1.2, 1.2, 1.2)) / max(hi - lo), verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(SALT)
    o = bpy.data.objects.new(name, me)
    CHUNKS.objects.link(o)
    o.location = (x, 0, 0.75)          # spread out for the preview only; export resets this
    return o

r = lambda: random.uniform(-0.25, 0.25)
chunk("SaltChunk_0", [((0, 0, 0), (1.0, 0.92, 0.85), (0.1, 0.05, 0.3))], -3.3)                      # single cube
chunk("SaltChunk_1", [((0, 0, 0), (1.0, 0.9, 0.9), (0, 0, 0.2)),                                    # cube + grown-in small one
                      ((0.45, -0.25, 0.35), (0.5, 0.5, 0.5), (0.5, 0.3, 0.7))], -1.1)
chunk("SaltChunk_2", [((-0.3, 0, -0.1), (0.75, 0.7, 0.7), (0.2, 0.1, 0.4)),                         # two cubes stuck together
                      ((0.35, 0.1, 0.2), (0.65, 0.6, 0.65), (0.6, -0.3, -0.2))], 1.1)
chunk("SaltChunk_3", [((0, 0, 0), (0.7, 0.7, 0.7), (r(), r(), r())),                                # small cluster of three
                      ((0.42, 0.15, -0.2), (0.5, 0.45, 0.5), (0.8, 0.2, 0.5)),
                      ((-0.3, -0.3, 0.3), (0.45, 0.45, 0.45), (0.3, 0.9, 0.1))], 3.3)

# ---------- export GLB (chunks only, placed at the origin) ----------
saved = {}
for o in CHUNKS.objects:
    saved[o.name] = o.location.copy()
    o.location = (0, 0, 0)
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "salt_chunks.glb"), export_format="GLB",
                          use_selection=True, export_apply=True)
for o in CHUNKS.objects:
    o.location = saved[o.name]
    o.select_set(False)

# ---------- preview: ground, lights, camera ----------
prev = bpy.data.collections.new("Preview")
S.collection.children.link(prev)
ground_m = bpy.data.materials.new("Ground")
ground_m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*lin("#6b4a3a"), 1)
bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=20)
me = bpy.data.meshes.new("Ground"); bm.to_mesh(me); bm.free(); me.materials.append(ground_m)
prev.objects.link(bpy.data.objects.new("Ground", me))

def light(name, loc, energy, size):
    d = bpy.data.lights.new(name, "AREA")
    d.energy, d.size = energy, size
    o = bpy.data.objects.new(name, d)
    prev.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector((0, 0, 0.6)) - o.location).to_track_quat("-Z", "Y").to_euler()

light("Key", (-4, -6, 7), 2500, 3)
light("Fill", (6, -4, 2), 600, 5)
light("Rim", (2, 6, 5), 1500, 3)
cam_d = bpy.data.cameras.new("Camera")
cam_d.lens = 50
cam = bpy.data.objects.new("Camera", cam_d)
prev.objects.link(cam)
cam.location = (0, -10, 4.5)
cam.rotation_euler = (Vector((0, 0, 0.7)) - cam.location).to_track_quat("-Z", "Y").to_euler()
S.camera = cam
world = S.world or bpy.data.worlds.new("World")
S.world = world
world.node_tree.nodes["Background"].inputs[0].default_value = (*lin("#3a2a24"), 1)
S.render.engine = "BLENDER_EEVEE"
S.render.resolution_x, S.render.resolution_y = 1400, 700

print("Salt chunks:", {o.name: len(o.data.polygons) for o in CHUNKS.objects})
