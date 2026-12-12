# Exports potato.blend as a game-ready GLB (potato_rigged.glb).
# glTF can't carry Blender's procedural noise, so the skin's darker blotches are baked into
# vertex colours first (same noise scale and colours as the skin material).
# Usage: Blender -b potato.blend --python export_potato_glb.py
import bpy, os
from mathutils import noise, Vector

OUT = os.path.join(os.path.dirname(bpy.data.filepath), "potato_rigged.glb")
body = bpy.data.objects["PotatoBody"]
mat = body.data.materials[0]
nt = mat.node_tree
ramp = next(n for n in nt.nodes if n.type == "VALTORGB")
(lo, c_lo), (hi, c_hi) = [(e.position, Vector(e.color[:3])) for e in ramp.color_ramp.elements]

# bake: noise per vertex -> colour ramp -> vertex colour
attr = body.data.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
for v in body.data.vertices:
    f = noise.noise(v.co * 2.2) * 0.5 + 0.5                 # 0..1 like the Noise Texture's Fac
    t = min(1.0, max(0.0, (f - lo) / (hi - lo)))
    c = c_lo.lerp(c_hi, t)
    attr.data[v.index].color = (*c, 1.0)

# material: vertex colour straight into Base Color (exported as COLOR_0)
bsdf = nt.nodes["Principled BSDF"]
for n in [n for n in nt.nodes if n.type in ("TEX_NOISE", "VALTORGB")]:
    nt.nodes.remove(n)
vc = nt.nodes.new("ShaderNodeVertexColor")
vc.layer_name = "Col"
nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])

for o in bpy.data.objects:
    o.select_set(o.type in ("MESH", "ARMATURE"))
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True)
print("EXPORTED", OUT)
