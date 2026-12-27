# Builds the user's own character from a clothed Microsoft Rocketbox adult (MIT): web/you/man.json and web/you/woman.json.
#   pip install bpy numpy pillow
#   python avatar/you.py <Rocketbox checkout> web/you man|woman
# The companions besides Mira are made the same way, with every face shape kept so that they can talk:
#   python avatar/you.py <Rocketbox checkout> web/companions astrid|naomi|elena|vivian|rowan   (then avatar/pack-phone.py on the results)
# Same bone names as the companion, so renderer/body.js can move it. The recordings to go with it come from motion/you.py.
import base64, glob, io, json, os, struct, sys
import bpy
from PIL import Image
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'motion'))
from convert import BONES

SRC, OUT, WHO = sys.argv[1:4]; COMPANIONS = {'astrid': 'Female_Adult_04', 'naomi': 'Business_Female_01', 'elena': 'Female_Adult_11', 'vivian': 'Business_Female_02', 'rowan': 'Female_Adult_13'}
AVATAR = {'man': 'Male_Adult_07', 'woman': 'Female_Adult_14', **COMPANIONS}[WHO]; DIR = glob.glob(f'{SRC}/Assets/Avatars/*/{AVATAR}')[0]; TALKS = WHO in COMPANIONS
FACE = {'EyeBlinkLeft', 'EyeBlinkRight', 'MouthSmileLeft', 'MouthSmileRight', 'JawOpen', 'BrowInnerUp', 'BrowDownLeft', 'BrowDownRight', 'BrowOuterUpLeft', 'BrowOuterUpRight', 'CheekSquintLeft', 'CheekSquintRight', 'EyeSquintLeft', 'EyeSquintRight', 'MouthFrownLeft', 'MouthFrownRight', 'EyeWideLeft', 'EyeWideRight'}
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=f'{DIR}/Export/{AVATAR}_facial.fbx')
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); mesh = next(o for o in bpy.data.objects if o.type == 'MESH')
for o in list(bpy.data.objects):
    o.animation_data_clear()
    if o not in (arm, mesh): bpy.data.objects.remove(o)
for m in list(mesh.modifiers): mesh.modifiers.remove(m)
def select(*obs):
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in obs]; bpy.context.view_layer.objects.active = obs[0]
w = mesh.matrix_world.copy(); mesh.parent = None; mesh.matrix_world = w; arm.parent = None; select(arm, mesh); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# The face is moved by shapes, so its bones fold into the head. The eyes keep theirs.
NAME = {**BONES, 'LEye': 'LeftEye', 'REye': 'RightEye'}; short = lambda n: n.removeprefix('Bip01 ')
extra = [b.name for b in arm.data.bones if short(b.name) not in NAME]; vg = mesh.vertex_groups; names = {g.index: g.name for g in vg}; head = vg['Bip01 Head'].index
for v in mesh.data.vertices:
    add = sum(g.weight for g in v.groups if names[g.group] in extra)
    if add: vg[head].add([v.index], add, 'ADD')
for n in extra:
    if n in vg: vg.remove(vg[n])
for g in vg: g.name = NAME[short(g.name)]
select(arm); bpy.ops.object.mode_set(mode='EDIT')
for n in extra: arm.data.edit_bones.remove(arm.data.edit_bones[n])
bpy.ops.object.mode_set(mode='OBJECT')
for b in arm.data.bones: b.name = NAME[short(b.name)]
for k in list(mesh.data.shape_keys.key_blocks)[1:]:
    p = k.name.split('_')
    if TALKS and p[0] == 'AA' and p[3] != 'Sil': k.name = 'viseme_' + {'KK': 'kk'}.get(p[3], p[3])
    elif p[0] == 'AK' and (TALKS or p[2] in FACE): k.name = p[2][0].lower() + p[2][1:]
    else: mesh.shape_key_remove(k)
select(mesh); bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4); bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)

SIZE = {'head_color': (2048 if TALKS else 1024, 88), 'head_normal': (1024, 82), 'body_color': (2048, 84), 'body_normal': (1024, 82), 'opacity_color': (1024 if TALKS else 512, 88), 'glasses_opacity_color': (256, 88)}
def picture(kind, m, slot):
    f = glob.glob(f'{DIR}/Textures/f[0-9][0-9][0-9]_{kind}.tga')[0] if TALKS else glob.glob(f'{DIR}/Textures/*_{kind}.tga')[0]; t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f); t.image.name = kind
    if slot == 'normal': t.image.colorspace_settings.name = 'Non-Color'
    return t
for s in mesh.material_slots:
    part = next(p for p in ('head', 'body', 'glasses', 'opacity') if s.material.name.endswith(p) or p in s.material.name); m = bpy.data.materials.new(part); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; L = m.node_tree.links
    b.inputs['Roughness'].default_value = .62 if part == 'head' else .82; b.inputs['Metallic'].default_value = 0; see = part in ('opacity', 'glasses'); t = picture('glasses_opacity_color' if part == 'glasses' else f'{part}_color', m, 'colour'); L.new(t.outputs[0], b.inputs['Base Color'])
    if see: L.new(t.outputs[1], b.inputs['Alpha'])
    else: n = m.node_tree.nodes.new('ShaderNodeNormalMap'); L.new(picture(f'{part}_normal', m, 'normal').outputs[0], n.inputs[1]); L.new(n.outputs[0], b.inputs['Normal'])
    s.material = m
for p in mesh.data.polygons: p.use_smooth = True
mesh.name = 'you'; mesh.parent = arm; mesh.modifiers.new('Armature', 'ARMATURE').object = arm; select(arm, mesh); tmp = f'/tmp/you-{WHO}.glb'
bpy.ops.export_scene.gltf(filepath=tmp, export_format='GLB', use_selection=True, export_morph=True, export_morph_normal=False, export_tangents=False, export_try_sparse_sk=True, export_animations=False, export_skins=True, export_def_bones=False, export_image_format='AUTO', export_influence_nb=4)

# Pictures become WebP, and the file becomes the JSON the page loads.
b = open(tmp, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; g = json.loads(b[20:20 + n]); data = b[28 + n:]
views = [data[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in g['bufferViews']]
for im in g['images']:
    size, q = SIZE[im['name']]; p = Image.open(io.BytesIO(views[im['bufferView']])); p = p if 'opacity' in im['name'] else p.convert('RGB')
    if p.width > size: p = p.resize((size, round(size * p.height / p.width)), Image.LANCZOS)
    o = io.BytesIO(); p.save(o, 'WEBP', quality=q, method=6); views[im['bufferView']] = o.getvalue(); im['mimeType'] = 'image/webp'
for t in g['textures']: t.setdefault('extensions', {})['EXT_texture_webp'] = {'source': t.pop('source')} if 'source' in t else t['extensions']['EXT_texture_webp']
for k in ('extensionsUsed', 'extensionsRequired'): g[k] = sorted({*g.get(k, []), 'EXT_texture_webp'})
out = bytearray()
for v, d in zip(g['bufferViews'], views): out += b'\0' * (-len(out) % 4); v['byteOffset'] = len(out); v['byteLength'] = len(d); out += d
g['buffers'] = [{'byteLength': len(out), 'uri': 'data:application/octet-stream;base64,' + base64.b64encode(out).decode()}]
os.makedirs(OUT, exist_ok=True); json.dump(g, open(f'{OUT}/{WHO}.json', 'w'), separators=(',', ':'))
print(WHO, len(mesh.data.vertices), 'points', [k.name for k in mesh.data.shape_keys.key_blocks], os.path.getsize(f'{OUT}/{WHO}.json') // 1000, 'KB', [(i['name'], len(views[i['bufferView']]) // 1000) for i in g['images']], 'top', max(v.co.z for v in mesh.data.vertices))
