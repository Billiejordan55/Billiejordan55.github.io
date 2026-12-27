# Modelling, baking and saving, shared by beach.py and cafe.py. Coordinates are the app's own: x to her left, y up, z the way she faces, in metres.
import bpy, base64, json, math, os, random
import numpy as np, cv2
from PIL import Image
from mathutils import Vector

P = lambda x, y, z: (x, -z, y)
MATS, PARTS = {}, []
rnd = random.Random(4)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.max_bounces = 5; s.cycles.diffuse_bounces = 4; s.cycles.sample_clamp_indirect = 4
    s.cycles.use_denoising = False; s.render.bake.margin = 6; s.world = bpy.data.worlds.new('w'); return s
def mat(name, a, b=None, scale=(3, 3, 3), detail=6, rough=.9, metal=0., bump=0., mid=(.3, .7), warp=0., glow=0.):
    """A surface whose colour drifts between two tones, with matching bumps. rough and metal are handed to the app."""
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; bs = t.nodes['Principled BSDF']; bs.inputs['Roughness'].default_value = 1; bs.inputs['Specular IOR Level'].default_value = 0
    co = t.nodes.new('ShaderNodeTexCoord'); mp = t.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = scale; t.links.new(co.outputs['Object'], mp.inputs[0])
    n = t.nodes.new('ShaderNodeTexNoise'); n.inputs['Detail'].default_value = detail; n.inputs['Scale'].default_value = 1; n.inputs['Distortion'].default_value = warp; t.links.new(mp.outputs[0], n.inputs[0])
    r = t.nodes.new('ShaderNodeValToRGB'); e = r.color_ramp.elements; e[0].position, e[1].position = mid; e[0].color = (*a, 1); e[1].color = (*(b or a), 1); t.links.new(n.outputs[0], r.inputs[0]); t.links.new(r.outputs[0], bs.inputs['Base Color'])
    if bump: u = t.nodes.new('ShaderNodeBump'); u.inputs['Strength'].default_value = 1; u.inputs['Distance'].default_value = bump; t.links.new(n.outputs[0], u.inputs['Height']); t.links.new(u.outputs[0], bs.inputs['Normal'])
    if glow: bs.inputs['Emission Color'].default_value = (*(b or a), 1); bs.inputs['Emission Strength'].default_value = glow
    MATS[name] = (m, rough, metal); return m

# ---- shapes ----
def finish(o, m, bevel=0, seg=2, smooth=False):
    o.data.materials.clear(); o.data.materials.append(MATS[m][0]); o['rough'], o['metal'] = MATS[m][1:]
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'
    if smooth or seg > 2:
        for p in o.data.polygons: p.use_smooth = True
    PARTS.append(o); return o
def turned(x, z, about, turn):
    a = math.radians(turn); return about[0] + x * math.cos(a) + z * math.sin(a), about[1] - x * math.sin(a) + z * math.cos(a)
def box(m, x, y, z, w, h, d, bevel=.004, seg=1, turn=0, about=None, tilt=0, lean=0):
    """Centred on x, z with its base at y."""
    bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.scale = (w, d, h); bpy.ops.object.transform_apply(scale=True, location=False, rotation=False)
    o.rotation_euler = (math.radians(tilt), math.radians(lean), math.radians(turn)); x, z = turned(x, z, about, turn) if about else (x, z); o.location = P(x, y + h / 2, z); return finish(o, m, bevel, seg)
def cushion(m, x, y, z, w, h, d, turn=0, about=None, tilt=0, puff=.12):
    o = box(m, x, y, z, w, h, d, 0, 1, turn, about, tilt); PARTS.pop(); b = o.modifiers.new('b', 'BEVEL'); b.width = min(w, h, d) * .32; b.segments = 5; b.limit_method = 'NONE'
    s = o.modifiers.new('s', 'SUBSURF'); s.levels = s.render_levels = 1; tx = bpy.data.textures.new('c', 'CLOUDS'); tx.noise_scale = .22; q = o.modifiers.new('d', 'DISPLACE'); q.texture = tx; q.strength = puff * .16; q.texture_coords = 'GLOBAL'; return finish(o, m, 0, 3, True)
def cyl(m, x, y, z, r, h, n=28, top=None, turn=0, about=None):
    if about: x, z = turned(x, z, about, turn)
    bpy.ops.mesh.primitive_cone_add(vertices=n, radius1=r, radius2=r if top is None else top, depth=h, location=P(x, y + h / 2, z)); o = finish(bpy.context.object, m)
    for p in o.data.polygons: p.use_smooth = abs(p.normal.z) < .9
    return o
def ball(m, x, y, z, r, flat=1, seg=24):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=max(6, seg // 2 + 2), radius=r, location=P(x, y, z)); o = bpy.context.object; o.scale.z = flat; bpy.ops.object.transform_apply(scale=True, location=False); return finish(o, m, smooth=True)
def grid(m, f, nu, nv):
    v = [P(*f(i / nu, j / nv)) for j in range(nv + 1) for i in range(nu + 1)]; q = [(j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i) for j in range(nv) for i in range(nu)]
    me = bpy.data.meshes.new('g'); me.from_pydata(v, [], q); o = bpy.data.objects.new('g', me); bpy.context.scene.collection.objects.link(o); return finish(o, m, smooth=True)
def tube(m, points, r, n=10, wobble=None, caps=True):
    """A round bar through some points. r is one radius, or one for each point."""
    p = np.array(points, float); rs = np.broadcast_to(r, len(p)); v, q = [], []; up = np.array([0., 1, 0]); side = None
    for i in range(len(p)):
        d = p[min(i + 1, len(p) - 1)] - p[max(i - 1, 0)]; d /= np.linalg.norm(d)
        side = np.cross(up if abs(d[1]) < .95 else [1., 0, 0], d) if side is None else side - d * (side @ d); side /= np.linalg.norm(side); o = np.cross(d, side)
        for k in range(n): a = 2 * math.pi * k / n; w = rs[i] * (wobble(i, a) if wobble else 1); v.append(P(*(p[i] + (side * math.cos(a) + o * math.sin(a)) * w)))
    for i in range(len(p) - 1):
        for k in range(n): q.append((i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k))
    if caps: q += [tuple(range(n))[::-1], tuple((len(p) - 1) * n + k for k in range(n))]
    me = bpy.data.meshes.new('t'); me.from_pydata(v, [], q); o = bpy.data.objects.new('t', me); bpy.context.scene.collection.objects.link(o); finish(o, m, smooth=True)
    for f in me.polygons: f.use_smooth = len(f.vertices) == 4
    return o
def rough_up(o, amount, size, levels=2, seed=0):
    s = o.modifiers.new('s', 'SUBSURF'); s.levels = s.render_levels = levels; t = bpy.data.textures.new('r', 'CLOUDS'); t.noise_scale = size; t.noise_depth = 4; q = o.modifiers.new('d', 'DISPLACE'); q.texture = t; q.strength = amount; q.texture_coords = 'GLOBAL'; return o
def rock(m, x, y, z, r, seed=0, levels=3):
    r0 = random.Random(seed); bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=levels, radius=r, location=P(x, y, z)); o = bpy.context.object; o.scale = (r0.uniform(.8, 1.35), r0.uniform(.75, 1.2), r0.uniform(.55, .85)); o.rotation_euler = (r0.uniform(-.3, .3), r0.uniform(-.3, .3), r0.uniform(0, 6)); bpy.ops.object.transform_apply(scale=True, rotation=True, location=False)
    for s, a in ((r * 1.1, .55), (r * .35, .16)): t = bpy.data.textures.new('k', 'VORONOI'); t.noise_scale = s; q = o.modifiers.new('d', 'DISPLACE'); q.texture = t; q.strength = r * a; q.mid_level = .5; q.texture_coords = 'GLOBAL'
    return finish(o, m, smooth=True)
def lamp(x, y, z, r, colour, watts):
    l = bpy.data.lights.new('l', 'POINT'); l.shadow_soft_size = r; l.color = colour; l.energy = watts; o = bpy.data.objects.new('l', l); o.location = P(x, y, z); bpy.context.scene.collection.objects.link(o); return o

def world(panorama, strength=1.):
    """Lights the scene with one of the painted skies: a linear picture, top row straight up, the middle column looking along -z."""
    small = cv2.resize(panorama.astype(np.float32), (1024, 512), interpolation=cv2.INTER_AREA); im = bpy.data.images.new('sky', 1024, 512, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(np.dstack([small, np.ones((512, 1024), np.float32)])[::-1].astype(np.float32).ravel())
    w = bpy.context.scene.world; w.use_nodes = True; t = w.node_tree; e = t.nodes.new('ShaderNodeTexEnvironment'); e.image = im; m = t.nodes.new('ShaderNodeMapping'); c = t.nodes.new('ShaderNodeTexCoord'); m.vector_type = 'POINT'; m.inputs['Rotation'].default_value = (0, 0, -math.pi / 2)
    t.links.new(c.outputs['Generated'], m.inputs[0]); t.links.new(m.outputs[0], e.inputs[0]); t.links.new(e.outputs[0], t.nodes['Background'].inputs[0]); t.nodes['Background'].inputs[1].default_value = strength; return w

# ---- baking ----
def select(*obs):
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in obs]; bpy.context.view_layer.objects.active = obs[0]
def join(parts, unwrap=True):
    for o in parts:
        select(o); bpy.ops.object.convert(target='MESH'); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        for k in ('rough', 'metal'): a = o.data.attributes.new(k, 'FLOAT', 'POINT'); a.data.foreach_set('value', [o[k]] * len(o.data.vertices))
        [o.data.uv_layers.remove(l) for l in list(o.data.uv_layers)]
    select(*parts); bpy.ops.object.join(); o = bpy.context.object
    if unwrap:
        o.data.uv_layers.new(name='uv'); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=.0008, scale_to_bounds=False)
        bpy.ops.uv.average_islands_scale(); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(margin=.0009, rotate=True, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT')
    return o
def bake(o, kind, size, spp):
    """kind: colour, light (what falls on the surface, without its colour) or normal."""
    s = bpy.context.scene; img = bpy.data.images.new('b', size, size, float_buffer=True); img.colorspace_settings.name = 'Non-Color'
    for sl in o.material_slots: n = sl.material.node_tree.nodes.new('ShaderNodeTexImage'); n.image = img; sl.material.node_tree.nodes.active = n
    s.cycles.samples = spp; select(o); b = s.render.bake; b.use_pass_direct = b.use_pass_indirect = kind == 'light'; b.use_pass_color = kind == 'colour'
    if kind == 'normal': b.normal_space = 'OBJECT'; b.normal_r, b.normal_g, b.normal_b = 'POS_X', 'POS_Z', 'NEG_Y'; bpy.ops.object.bake(type='NORMAL')
    else: bpy.ops.object.bake(type='DIFFUSE')
    a = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(a); return a.reshape(size, size, 4)[::-1, :, :3].copy()
def calm(light):
    """Removes speckle from baked light while keeping its edges."""
    a = np.log1p(np.maximum(light, 0) * 8).astype(np.float32); a = cv2.medianBlur(a, 3)
    for sc, ss in ((.25, 4), (.15, 3)): a = cv2.bilateralFilter(a, 0, sc, ss)
    return np.expm1(a) / 8
def encode(a, top): a = np.clip(a / top, 0, 1); return np.where(a < .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)
def save(a, path, top=None, q=88):
    """top: the brightest value kept, for linear light. Without it the numbers are stored as they are."""
    s = a if top is None else encode(a, top); s = s + (np.random.default_rng(1).random(s.shape) - .5) / 255
    Image.fromarray((np.clip(s, 0, 1) * 255 + .5).astype(np.uint8)).save(path, quality=q, method=5); print(path, os.path.getsize(path) // 1024, 'KB')

b64 = lambda a: base64.b64encode(a.tobytes()).decode()
def shape(o, colour=None):
    """Packs a mesh for the app. colour: a vertex attribute to send along (r, g, b, a)."""
    m = o.data; m.calc_loop_triangles(); n = len(m.loops); co = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get('co', co); lv = np.empty(n, np.int32); m.loops.foreach_get('vertex_index', lv)
    no = np.empty(n * 3, np.float32); m.corner_normals.foreach_get('vector', no); no = no.reshape(-1, 3); p = co.reshape(-1, 3)[lv]; uv = np.zeros(n * 2, np.float32); m.uv_layers and m.uv_layers[0].data.foreach_get('uv', uv)
    tri = np.empty(len(m.loop_triangles) * 3, np.int32); m.loop_triangles.foreach_get('loops', tri); at = []
    for k in ('rough', 'metal'): v = np.zeros(len(m.vertices), np.float32); k in m.attributes and m.attributes[k].data.foreach_get('value', v); at.append(v[lv])
    swap = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1); p, no, uv, at = swap(p), swap(no), uv.reshape(-1, 2), np.stack(at, 1); c = np.ones((n, 4), np.float32) if colour is None else colour[lv]
    _, first, inv = np.unique(np.concatenate([np.round(p, 4), np.round(no, 2), np.round(uv, 5), at], 1), axis=0, return_index=True, return_inverse=True); p, no, uv, at, c = p[first], no[first], uv[first], at[first], c[first]; tri = inv.ravel()[tri].astype(np.uint32)
    lo, hi = p.min(0), p.max(0); print('vertices', len(p), 'triangles', len(tri) // 3); q8 = lambda a: np.round(a.clip(-1, 1) * 127).astype(np.int8)
    return {'lo': lo.tolist(), 'size': (hi - lo).tolist(), 'position': b64(np.round((p - lo) / (hi - lo) * 65535).astype(np.uint16)), 'normal': b64(q8(np.c_[no, np.zeros(len(no))])), 'uv': b64(np.round(uv.clip(0, 1) * 65535).astype(np.uint16)),
            'surface': b64(np.round(at.clip(0, 1) * 255).astype(np.uint8)), 'index': b64(tri), **({} if colour is None else {'colour': b64(np.round(c.clip(0, 1) * 255).astype(np.uint8))})}
def look(tmp, name, views, spp=24, size=(800, 450), fov=60):
    s = bpy.context.scene; cd = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', cd); s.collection.objects.link(cam); s.camera = cam; cd.lens_unit = 'FOV'; cd.angle = math.radians(fov); s.render.resolution_x, s.render.resolution_y = size; s.cycles.samples = spp; s.cycles.use_denoising = True; s.view_settings.view_transform = 'AgX'
    for i, (a, b) in enumerate(views): cam.location = P(*a); cam.rotation_euler = (Vector(P(*b)) - cam.location).to_track_quat('-Z', 'Y').to_euler(); s.render.filepath = f'{tmp}/{name}{i}.png'; bpy.ops.render.render(write_still=True)
    s.cycles.use_denoising = False
