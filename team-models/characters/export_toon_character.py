# Colour + export one of Team Potato's toon characters (eggplant.blend / cauliflower.blend) for the game.
# Usage: Blender -b file.blend --python export_char.py -- out.glb
import bpy, bmesh, sys, re

out = sys.argv[sys.argv.index('--') + 1]
scene = bpy.context.scene

def srgb_to_lin(c):
    return tuple(v for v in c[:3])  # ramp / emission colours are already linear in Blender

# 1) Bake each toon material into a plain Principled material the glTF exporter understands.
for m in bpy.data.materials:
    if not m.users or not m.node_tree:
        continue
    nt = m.node_tree
    ramp = next((n for n in nt.nodes if n.type == 'VALTORGB'), None)
    emit = next((n for n in nt.nodes if n.type == 'EMISSION'), None)
    flat = ramp is None   # emission-only: ink, creases, glints, flat eye whites
    if ramp:
        els = ramp.color_ramp.elements
        col = tuple((els[1] if len(els) > 1 else els[0]).color)   # the lit middle tone (copied: nodes are deleted below)
    else:
        col = tuple(emit.inputs['Color'].default_value)
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    outn = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(bsdf.outputs['BSDF'], outn.inputs['Surface'])
    bsdf.inputs['Base Color'].default_value = (col[0], col[1], col[2], 1)
    bsdf.inputs['Roughness'].default_value = 0.75
    bsdf.inputs['Metallic'].default_value = 0.0
    if flat:   # keep flat colours flat in the game: self-lit at their own colour
        bsdf.inputs['Emission Color'].default_value = (col[0], col[1], col[2], 1)
        bsdf.inputs['Emission Strength'].default_value = 1.0
    m.diffuse_color = (col[0], col[1], col[2], 1)

# 2) Drop the outline shells (Solidify with flipped normals); the game draws its own ink outlines.
for o in scene.objects:
    for md in list(o.modifiers):
        if md.type == 'SOLIDIFY' and md.use_flip_normals:
            o.modifiers.remove(md)

# 3) Curves (brows, mouth, face lines) -> meshes.
bpy.ops.object.select_all(action='DESELECT')
curves = [o for o in scene.objects if o.type == 'CURVE']
for c in curves:
    c.select_set(True)
if curves:
    bpy.context.view_layer.objects.active = curves[0]
    bpy.ops.object.convert(target='MESH')

# 4) Slim very heavy meshes.
for o in scene.objects:
    if o.type == 'MESH':
        n = len(o.data.polygons)
        if n > 6000:
            d = o.modifiers.new('slim', 'DECIMATE'); d.ratio = max(0.06, 6000 / n)

# 5) Apply modifiers + transforms and unparent, so every mesh sits in world space with an identity transform.
meshes = [o for o in scene.objects if o.type == 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
for o in meshes:
    bpy.context.view_layer.objects.active = o
    for md in list(o.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=md.name)
        except Exception as e:
            print('MODFAIL', o.name, md.name, e)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# 6) The cauliflower's legs are one mesh: cut it down the middle (x = 0) into a left and a right leg.
legs = scene.objects.get('Cauli_Legs')
if legs:
    right = legs.copy(); right.data = legs.data.copy(); scene.collection.objects.link(right)
    for o, keep_left in ((legs, True), (right, False)):
        bm = bmesh.new(); bm.from_mesh(o.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if (v.co.x >= 0) == keep_left], context='VERTS')
        bm.to_mesh(o.data); bm.free()
        o.name = 'Cauli_Leg_' + ('L' if keep_left else 'R')
    print('LEGS', len(legs.data.vertices), len(right.data.vertices))

# 6b) Cap triangle counts so the browser stays fast: more detail for the big silhouette parts.
for o in [o for o in scene.objects if o.type == 'MESH']:
    o.data.calc_loop_triangles(); t = len(o.data.loop_triangles)
    cap = 9000 if re.search(r'_(Head|Body)$', o.name) else 2500
    if t > cap:
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        d = o.modifiers.new('cap', 'DECIMATE'); d.ratio = cap / t
        bpy.ops.object.modifier_apply(modifier=d.name)

# 7) Rename parts to the game's convention: Left_/Right_ + Arm/Finger/Leg/Knee/Foot, Body, Eye, Heavy_Upper_Lid.
def game_name(n):
    m = re.match(r'(?:Egg|Cauli)_(\w+?)_([LR])(\d*)$', n)
    if m:
        part, side, idx = m.groups()
        part = {'Cuff': 'Knee', 'Iris': 'Eye_Iris', 'Eye': 'Eye', 'Lid': 'Heavy_Upper_Lid', 'Blush': 'Blush', 'Glint': 'Eye_Glint',
                'Pupil': 'Eye_Pupil', 'Brow': 'Brow', 'Bag': 'Eye_Bag', 'Furrow': 'Brow_Furrow'}.get(part, part)
        if part in ('Arm', 'Finger', 'Leg', 'Knee', 'Foot'):
            return ('Left_' if side == 'L' else 'Right_') + part + idx
        return f'{part}_{side}{idx}'
    base = re.sub(r'^(Egg|Cauli)_', '', n)
    return {'Body': 'Body', 'Stalk': 'Stalk_Body', 'Head': 'Head', 'Lids': 'Heavy_Upper_Lid'}.get(base, base)

for o in scene.objects:
    if o.type == 'MESH':
        o.name = game_name(o.name)
        o.data.name = o.name

tris = 0
for o in scene.objects:
    if o.type == 'MESH':
        o.data.calc_loop_triangles(); tris += len(o.data.loop_triangles)
        print('PART', o.name, len(o.data.loop_triangles))
print('TRIS', tris)

bpy.ops.object.select_all(action='DESELECT')
for o in scene.objects:
    if o.type == 'MESH':
        o.select_set(True)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                          export_cameras=False, export_lights=False)
print('EXPORTED', out)
