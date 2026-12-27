# Makes her other clothes (web/wardrobe/*.json) on a body with her joints: skin and shoes from Microsoft Rocketbox (MIT), garments cut, draped and sewn here.
#   pip install bpy numpy scipy pillow
#   python wardrobe/cloth.py web/wardrobe            (the fabrics)
#   python wardrobe/build.py <Rocketbox checkout> web/character.json web/wardrobe [piece ...]
# Everything is fitted from the character file, so after her body or face changes, run it again.
# Given one of the user's own characters (web/you/man.json or woman.json) it makes only what goes over the clothes they already wear: `<piece>-<man|woman>.json`,
# which also lists the faces of theirs that end up covered.
# No piece holds skin that is always covered, and the build stops if an outfit would leave any of it bare.
import base64, contextlib, glob, io, json, math, os, sys
import bpy, bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..', 'motion'))
from convert import BONES
ROCKETBOX, CHARACTER, OUT = sys.argv[1:4]; ONLY = set(sys.argv[4:]); os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(5)
V3 = lambda a: Vector([float(x) for x in a])
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(v, float) - a) / (b - a), 0, 1))

# ---- the character she already is: joints, and the skin round her neck ----
class Character:
    def __init__(s, file):
        g = s.g = json.load(open(file)); s.data = base64.b64decode(g['buffers'][0]['uri'].split(',')[1])
        J = g['skins'][0]; ibm = s.read(J['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1); s.names = [g['nodes'][j]['name'] for j in J['joints']]
        s.joint = {n: s.back(np.linalg.inv(m)[:3, 3]) for n, m in zip(s.names, ibm)}
        s.you = next((os.path.basename(file)[:-5] for m in g['materials'] if m['name'] == 'body'), None)
        if s.you: s.whole(); return
        mat = next(i for i, m in enumerate(g['materials']) if m['name'] == 'skin'); p = next(p for m in g['meshes'] for p in m['primitives'] if p['material'] == mat); a = p['attributes']
        s.co, s.no, s.uv = s.back(s.read(a['POSITION'])), s.back(s.read(a['NORMAL'])), s.read(a['TEXCOORD_0']); s.tri = s.read(p['indices']).reshape(-1, 3).astype(int)
        t = g['textures'][g['materials'][mat]['pbrMetallicRoughness']['baseColorTexture']['index']]; src = t.get('source', t.get('extensions', {}).get('EXT_texture_webp', {}).get('source')); v = g['bufferViews'][g['images'][src]['bufferView']]
        s.map = np.asarray(Image.open(io.BytesIO(s.data[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])).convert('RGB'), np.float32) / 255
    def whole(s):
        """The user's character: all of it, clothes and head, stretched so that the joints lie where hers do. Every measure in pieces.py then fits them too."""
        p = next(p for m in s.g['meshes'] for p in m['primitives'] if s.g['materials'][p['material']]['name'] == 'body'); s.body = s.read(p['indices']).reshape(-1, 3).astype(int); P, T, W = [], [], []
        for m in s.g['meshes']:
            for p in m['primitives']:
                if s.g['materials'][p['material']]['name'] == 'opacity': continue
                a = p['attributes']; q = s.back(s.read(a['POSITION'])); w = s.read(a['WEIGHTS_0']).astype(float); w /= w.sum(1, keepdims=True); full = np.zeros((len(q), len(s.names))); np.add.at(full, (np.arange(len(q))[:, None], s.read(a['JOINTS_0']).astype(int)), w)
                if s.g['materials'][p['material']]['name'] == 'body': s.skin = q
                T.append(s.read(p['indices']).reshape(-1, 3).astype(int) + sum(map(len, P))); P.append(q); W.append(full)
        P, T, W = np.concatenate(P), np.concatenate(T), np.concatenate(W); _, first, at = np.unique(np.round(P, 5), axis=0, return_index=True, return_inverse=True); T = at.ravel()[T]; T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
        H = {'LeftArm': (.172, 1.380), 'LeftHand': (.524, 1.063), 'LeftFoot': (.118, .100), 'LeftLeg': (.104, .499), 'Hips': (0, .923), 'Neck': (0, 1.454), 'Head': (0, 1.522)}; z = sorted((s.joint[k][2], v[1]) for k, v in H.items() if k != 'LeftHand')
        s.zs = np.array([(0, 0), *z, (z[-1][0] + .4, z[-1][1] + .4)]); s.xs = np.array([(0, 0), (.1, .1), *((s.joint[k][0], H[k][0]) for k in ('LeftArm', 'LeftHand')), (s.joint['LeftHand'][0] + .5, 1.024)])
        s.bend = lambda P, a=0, b=1: np.stack([np.sign(P[:, 0]) * np.interp(np.abs(P[:, 0]), s.xs[:, a], s.xs[:, b]), P[:, 1], np.interp(P[:, 2], s.zs[:, a], s.zs[:, b])], 1)
        s.co, s.tri, s.weight = s.bend(P[first]), T, W[first]; s.skin = s.bend(s.skin); s.joint = {k: s.bend(v[None])[0] for k, v in s.joint.items()}
    back = staticmethod(lambda a: np.stack([a[..., 0], -a[..., 2], a[..., 1]], -1))  # the page is Y up, Blender is Z up
    def read(s, i):
        a = s.g['accessors'][i]; v = s.g['bufferViews'][a['bufferView']]; T = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}[a['componentType']]; n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
        size = np.dtype(T).itemsize * n; step = v.get('byteStride', size); o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        r = np.frombuffer(s.data, np.uint8, offset=o, count=step * (a['count'] - 1) + size); r = np.lib.stride_tricks.as_strided(r, (a['count'], size), (step, 1)).copy(); return r.view(T).reshape(a['count'], n) if n > 1 else r.view(T).ravel()
her = Character(CHARACTER); J = her.joint
linear = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def sample(img, uv, r=6):  # a small average, so that one freckle doesn't set the colour
    h, w = img.shape[:2]; x = (uv[:, 0] % 1 * w).astype(int); y = (uv[:, 1] % 1 * h).astype(int); return np.mean([linear(img[np.clip(y + j, 0, h - 1), np.clip(x + i, 0, w - 1)]) for i in (-r, 0, r) for j in (-r, 0, r)], 0)

# ---- Rocketbox people ----
scene = None
def select(*obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
def person(name):
    """The mesh of a Rocketbox adult, with bones named as hers are and the finger and face bones it needs."""
    before = set(bpy.data.objects); d = glob.glob(f'{ROCKETBOX}/Assets/Avatars/*/{name}')[0]
    with open(os.devnull, 'w') as quiet, contextlib.redirect_stdout(quiet): bpy.ops.import_scene.fbx(filepath=f'{d}/Export/{name}_facial.fbx')
    new = [o for o in bpy.data.objects if o not in before]; mesh = next(o for o in new if o.type == 'MESH'); mesh.shape_key_clear(); mesh.modifiers.clear(); mw = mesh.matrix_world.copy(); mesh.parent = None; mesh.matrix_world = mw
    select(mesh); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in new:
        if o is not mesh: bpy.data.objects.remove(o)
    vg = mesh.vertex_groups; short = lambda n: n.removeprefix('Bip01 '); extra = {g.index for g in vg if short(g.name) not in BONES}; head = vg['Bip01 Head'].index
    for v in mesh.data.vertices:
        add = sum(g.weight for g in v.groups if g.group in extra)
        if add: vg[head].add([v.index], add, 'ADD')
    for n in [g.name for g in vg if g.index in extra]: vg.remove(vg[n])
    for g in vg: g.name = BONES[short(g.name)]
    mesh.name = name; return mesh
def picture(name, kind): return Image.open(glob.glob(f'{ROCKETBOX}/Assets/Avatars/*/{name}/Textures/*_{kind}.tga')[0]).convert('RGB')
def arrays(o):
    me = o.data; me.calc_loop_triangles(); co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); return co.reshape(-1, 3), np.array([t.vertices[:] for t in me.loop_triangles])
def weights(o):
    W = np.zeros((len(o.data.vertices), len(her.names))); idx = {g.index: her.names.index(g.name) for g in o.vertex_groups}
    for v in o.data.vertices:
        for g in v.groups: W[v.index, idx[g.group]] += g.weight
    return W / np.maximum(W.sum(1, keepdims=True), 1e-9)
def refine(o, n=1):
    m = o.modifiers.new('s', 'SUBSURF'); m.levels = n; m.boundary_smooth = 'PRESERVE_CORNERS'; select(o); bpy.ops.object.modifier_apply(modifier='s')
def keep_faces(o, ok):
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if not ok(f)], context='FACES'); bm.to_mesh(o.data); bm.free()
def islands(bm):
    seen = set()
    for f in bm.faces:
        if f in seen: continue
        st, isl = [f], []; seen.add(f)
        while st:
            a = st.pop(); isl.append(a)
            for v in a.verts:
                for g in v.link_faces:
                    if g not in seen: seen.add(g); st.append(g)
        yield isl

bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
MODEL = 'Sports_Female_01'  # the only one with bare arms, waist and legs at once
if her.you: co, tri, BW, under = her.co, her.tri, her.weight, []
else:
    base = person(MODEL); body_mat = next(i for i, m in enumerate(base.data.materials) if 'body' in m.name); refine(base)
    co, tri = arrays(base); BW = weights(base)
    sys.path.insert(0, os.path.join(HERE, '..', 'avatar')); from shape import slim_shape
    co = slim_shape(co, J)

# Bend her neck to meet the neck of the head she has, and match its colour.
face = BVHTree.FromPolygons([V3(p) for p in her.co], her.tri.tolist())
def fit_neck(co):
    near = np.where((co[:, 2] > 1.34) & (co[:, 2] < 1.54) & (np.abs(co[:, 0]) < .16))[0]; low = her.co[:, 2].min(); move = np.zeros((len(near), 3)); sure = np.zeros(len(near))
    edge = boundary_points(her)
    et = cKDTree(edge)
    for k, i in enumerate(near):
        p, n, f, d = face.find_nearest(V3(co[i])); on = et.query(p[:])[0] > .003 and d < .025  # it lies under the head's skin rather than past its edge
        move[k] = np.array(p + n * (.0009 - .0018 * float(smooth(.024, .032, et.query(p[:])[0])))) - co[i]; sure[k] = on  # over the painted collar shadow at the edge of her own neck, under it higher up
    on = near[sure > 0]; t = cKDTree(co[on]); shift = move[sure > 0]; out = co.copy()
    d, j = t.query(co, k=24); w = 1 / (d + 1e-4) ** 2; w /= w.sum(1, keepdims=True); fade = 1 - smooth(0, .07, d[:, 0]); out += (shift[j] * w[..., None]).sum(1) * fade[:, None]; return out, on
def boundary_points(c):
    key = np.unique(np.round(c.co, 5), axis=0, return_inverse=True)[1].ravel(); t = key[c.tri]; e = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1); u, n = np.unique(e, axis=0, return_counts=True)
    first = np.zeros(key.max() + 1, int); first[key] = np.arange(len(key)); q = c.co[first[u[n == 1]]]; P = np.concatenate([q[:, 0] * (1 - k) + q[:, 1] * k for k in np.linspace(0, 1, 9)]); return P[P[:, 2] < 1.52]
if not her.you: co, under = fit_neck(co); base.data.vertices.foreach_set('co', co.ravel()); base.data.update()
BODY = BVHTree.FromPolygons([V3(p) for p in co], tri.tolist()); BT = tri

print('neck fitted at', len(under), 'points; body', len(co))

# ---- the shape clothes are cut from ----
ARM = {S: (V3(J[f'{S}Arm']), V3(J[f'{S}Hand'])) for S in ('Left', 'Right')}
LEG = {S: (V3(J[f'{S}UpLeg']), V3(J[f'{S}Leg']), V3(J[f'{S}Foot'])) for S in ('Left', 'Right')}
sideof = lambda x: 'Left' if x > 0 else 'Right'
def along_arm(P):  # 0 at the shoulder joint, 1 at the wrist
    P = np.asarray(P, float); a, b = (np.array(v) for v in ARM['Left']); d = b - a; return ((np.stack([np.abs(P[..., 0]), P[..., 1], P[..., 2]], -1) - a) @ d) / (d @ d)
def in_arm(P):
    P = np.asarray(P, float); a, b = (np.array(v) for v in ARM['Left']); q = np.stack([np.abs(P[..., 0]), P[..., 1], P[..., 2]], -1); t = np.maximum(along_arm(P), -.3); off = np.linalg.norm(q - a - (b - a) * t[..., None], axis=-1)
    return ((q[..., 0] - .155) + (1.42 - q[..., 2]) * .12 > 0) & (off < .125)
def hull(p):
    p = p[np.lexsort((p[:, 1], p[:, 0]))]; turn = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); r = []
    for q in (p, p[::-1]):
        h = []
        for x in q:
            while len(h) > 1 and turn(h[-2], h[-1], x) <= 0: h.pop()
            h.append(x)
        r += h[:-1]
    return np.array(r)
def span(bm, keep=.10):
    """Cloth spans hollows instead of following them, so each level of the body, and of each leg, is rounded out."""
    P = np.array([v.co for v in bm.verts]); arm = in_arm(P) & (along_arm(P) > -.06); out = P.copy()
    for part in ('body', 'Left', 'Right'):
        a = ~arm & (P[:, 2] > .835) & (P[:, 2] < 1.43) if part == 'body' else ~arm & (P[:, 2] <= .835) & (P[:, 2] > .12) & ((P[:, 0] > 0) == (part == 'Left'))
        for z in np.arange(.12, 1.44, .006):
            near = a & (np.abs(P[:, 2] - z) < .008); at = np.where(a & (np.abs(P[:, 2] - z) <= .003))[0]
            if near.sum() < 8 or not len(at): continue
            h = hull(P[near][:, :2]); c = h.mean(0); g = np.roll(h, -1, 0); ang = lambda q: np.arctan2(q[..., 1], q[..., 0])
            for i in at:
                d = P[i, :2] - c; r = np.linalg.norm(d); d /= max(r, 1e-9); e = g - h; den = d[0] * e[:, 1] - d[1] * e[:, 0]; w = h - c; t = (w[:, 0] * e[:, 1] - w[:, 1] * e[:, 0]) / np.where(np.abs(den) < 1e-12, 1e-12, den); u = (w[:, 0] * d[1] - w[:, 1] * d[0]) / np.where(np.abs(den) < 1e-12, 1e-12, den); ok = (t > 0) & (u >= -1e-6) & (u <= 1 + 1e-6)
                if ok.any(): out[i, :2] = c + d * (r + (t[ok].min() - r) * (1 - keep))
    for v, q in zip(bm.verts, out): v.co = V3(q)
    for _ in range(18): bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
form_cache = {}
def form(voxel=.008, rounds=6, legs=False):
    """Her body as one smooth closed shape without small detail. Bikini, fingers and toes melt into it."""
    k = (voxel, rounds, legs)
    if k not in form_cache:
        me = bpy.data.meshes.new('form'); me.from_pydata(co.tolist(), [], tri.tolist()); o = bpy.data.objects.new('form', me); scene.collection.objects.link(o); select(o)
        m = o.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = voxel; bpy.ops.object.modifier_apply(modifier='r')
        bm = bmesh.new(); bm.from_mesh(o.data); parts = sorted(islands(bm), key=len); bmesh.ops.delete(bm, geom=[f for p in parts[:-1] for f in p], context='FACES')
        for _ in range(rounds): bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        span(bm)
        if her.you:  # the ledge at the hem of their own jacket and trousers goes
            for z0, z1, n in ((.74, 1.12, 60), (.05, .22, 30)):
                vs = [v for v in bm.verts if z0 < v.co.z < z1]
                for _ in range(n): bmesh.ops.smooth_vert(bm, verts=vs, factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=False)
        bm.to_mesh(o.data); bm.free(); form_cache[k] = o.data; bpy.data.objects.remove(o)
    bm = bmesh.new(); bm.from_mesh(form_cache[k]); bm.normal_update(); return bm

def cut(bm, point, normal, only=None):
    """Cuts along a plane and drops the side the normal points to. `only` picks which vertices the cut may reach."""
    n = V3(normal).normalized(); p = V3(point); vs = [v for v in bm.verts if only is None or only(v.co)]; keep = set(vs)
    geom = vs + [e for e in bm.edges if e.verts[0] in keep and e.verts[1] in keep] + [f for f in bm.faces if all(v in keep for v in f.verts)]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=p, plane_no=n); bmesh.ops.delete(bm, geom=[v for v in bm.verts if (only is None or only(v.co)) and (v.co - p).dot(n) > 1e-5], context='VERTS')
def biggest(bm):
    parts = sorted(islands(bm), key=len)
    if len(parts) > 1: bmesh.ops.delete(bm, geom=[f for p in parts[:-1] for f in p], context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]; bmesh.ops.delete(bm, geom=loose, context='VERTS')
def puff(bm, how, rounds=3):
    P = np.array([v.co for v in bm.verts]); d = how(P); bm.normal_update()
    for v, x in zip(bm.verts, d): v.co += v.normal * float(x)
    inner = [v for v in bm.verts if not v.is_boundary]
    for _ in range(rounds): bmesh.ops.smooth_vert(bm, verts=inner, factor=.4, use_axis_x=True, use_axis_y=True, use_axis_z=True)
def neat_edges(bm, rounds=14):  # hems run smoothly instead of following the voxels
    for _ in range(rounds):
        new = {v: sum((e.other_vert(v).co for e in v.link_edges if e.is_boundary), Vector()) / 2 for v in bm.verts if v.is_boundary and sum(e.is_boundary for e in v.link_edges) == 2}
        for v, c in new.items(): v.co = v.co.lerp(c, .5)

def top(neck, sleeve, hem, loose, rounds=8, voxel=.008, tilt=.55, arm_loose=None):
    """A top. neck: height of the neckline at the shoulder line; sleeve: how far down the arm, or None for no sleeves; hem: height of the bottom edge."""
    bm = form(voxel, rounds)
    if callable(neck):
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > neck(v.co.x, v.co.y) + .012 and abs(v.co.x) < .20], context='VERTS')
    else: cut(bm, (0, .03, neck), (0, -tilt, 1), lambda c: abs(c.x) < .25 and c.z > 1.2)
    cut(bm, (0, 0, hem), (0, 0, -1), lambda c: not in_arm(np.array(c)))
    for S in ARM:
        a, b = ARM[S]; s = 1 if S == 'Left' else -1; cut(bm, a + (b - a) * sleeve, b - a, lambda c, s=s: c.x * s > .10 and in_arm(np.array(c)))
    biggest(bm); al = arm_loose if arm_loose is not None else loose
    def how(P):
        arm = np.clip(along_arm(P) * 3, 0, 1) * in_arm(P); return loose(P) * (1 - arm) + (al(P) if callable(al) else al) * arm
    puff(bm, how); neat_edges(bm); return bm
def bottoms(waist, hem, loose, rounds=5, voxel=.008):
    bm = form(voxel, rounds); cut(bm, (0, 0, waist), (0, 0, 1)); cut(bm, (0, 0, hem), (0, 0, -1), lambda c: abs(c.x) < .34)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if abs(v.co.x) > .30 or in_arm(np.array(v.co)) and v.co.z > .86 and abs(v.co.x) > .22], context='VERTS'); biggest(bm); puff(bm, loose); neat_edges(bm); return bm

def skirt(bm, end, flare, rings=36):  # carries the open bottom edge down to `end`, wider as it goes
    loop = [e for e in bm.edges if e.is_boundary and all(v.co.z < 1.1 for v in e.verts)]; z0 = np.mean([v.co.z for e in loop for v in e.verts]); start = {}
    for k in range(1, rings + 1):
        r = bmesh.ops.extrude_edge_only(bm, edges=loop)['geom']; loop = [g for g in r if isinstance(g, bmesh.types.BMEdge) and g.is_boundary]; u = k / rings
        for v in {v for e in loop for v in e.verts}:
            c = v.co; a = math.atan2(c.y - .02, c.x); c.z += (end - z0) / rings; g = flare / rings * (.4 + 1.2 * u) * (1 + .5 * u * math.sin(a * 9)); c.x += math.cos(a) * g; c.y += math.sin(a) * g
    return bm
def drape(bm, frames=32, pin=None, stiff=10, heavy=.2, shrink=0., gap=.004):
    """Lets the cloth fall on her, so its folds come from gravity and her shape."""
    me = bpy.data.meshes.new('cloth'); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('cloth', me); scene.collection.objects.link(o)
    under = form(.010, 10); bme = bpy.data.meshes.new('body'); under.to_mesh(bme); under.free(); b = bpy.data.objects.new('body', bme); scene.collection.objects.link(b)
    select(b); d = b.modifiers.new('d', 'DECIMATE'); d.ratio = .5; bpy.ops.object.modifier_apply(modifier='d'); b.modifiers.new('c', 'COLLISION'); b.collision.thickness_outer = gap; b.collision.cloth_friction = 12
    select(o); m = o.modifiers.new('c', 'CLOTH'); s = m.settings; s.quality = 6; s.mass = heavy; s.tension_stiffness = s.compression_stiffness = 20; s.shear_stiffness = 12; s.bending_stiffness = stiff; s.air_damping = 3; s.shrink_min = shrink
    m.collision_settings.distance_min = gap; m.collision_settings.collision_quality = 3; m.collision_settings.use_self_collision = False
    if pin is not None:
        g = o.vertex_groups.new(name='pin'); P = np.array([v.co for v in me.vertices])
        for i, x in enumerate(pin(P)):
            if x > 0: g.add([i], float(x), 'REPLACE')
        s.vertex_group_mass = 'pin'; s.pin_stiffness = 1
    m.point_cache.frame_start = 1; m.point_cache.frame_end = frames
    for f in range(1, frames + 1): scene.frame_set(f)
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); bm = bmesh.new(); bm.from_mesh(e.to_mesh()); bpy.data.objects.remove(o); bpy.data.objects.remove(b); scene.frame_set(1)
    for _ in range(3): bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    return bm

def clear_of(bm, gap, under=None):  # nothing pokes through: push any point that is too close to the body, or to the layer below it
    for t in ([] if her.you and under else [BODY]) + ([under] if under else []):  # the user's own jacket will be hidden, so nothing has to follow its pockets and flaps
        for v in bm.verts:
            p, n, i, d = t.find_nearest(v.co)
            if p is not None and d < .08 and (v.co - p).dot(n) < gap: v.co += n * (gap - (v.co - p).dot(n))

# ---- turning a sewn shape into numbers for the page ----
class Part:
    """One surface: points, faces, texture coordinates in metres, bone weights, and how far each point is from an edge or a seam."""
def lap(n, T, rounds, W, hold=None):
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr(); A = A + A.T; A.data[:] = 1; deg = np.asarray(A.sum(1)); X = W
    for _ in range(rounds):
        Y = .5 * X + .5 * (A @ X) / np.maximum(deg, 1); X = Y if hold is None else X * (1 - hold[:, None]) + Y * hold[:, None]
    return X
def borrow(P, rounds, T, hold=None, legs_only=False):  # bone weights from the body underneath, evened out over the cloth
    W = np.zeros((len(P), BW.shape[1])); B = [V3(p) for p in co]
    for i, p in enumerate(P):
        q, n, f, d = BODY.find_nearest(V3(p)); a, b, c = tri[f]; A, Bb, C = co[a], co[b], co[c]; v0, v1, v2 = Bb - A, C - A, np.array(q) - A
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1; den = max(d00 * d11 - d01 * d01, 1e-14); v = (d11 * d20 - d01 * d21) / den; w = (d00 * d21 - d01 * d20) / den; W[i] = BW[a] * (1 - v - w) + BW[b] * v + BW[c] * w
    fingers = [i for i, n in enumerate(her.names) if 'Hand' in n and n[-1].isdigit()]; hand = {S: her.names.index(S + 'Hand') for S in ARM}
    for i in fingers: W[:, hand['Left' if her.names[i].startswith('Left') else 'Right']] += W[:, i]; W[:, i] = 0
    return lap(len(P), T, rounds, W, hold)
def quad_uv(kind, c, P, a0=None):
    """Texture coordinates in metres: (round, along)."""
    x, y, z = P
    if kind == 'arm':
        S = sideof(c[0]); a, b = ARM[S]; d = (b - a).normalized(); r = V3(P) - a; up = Vector((0, 0, 1)); up = (up - d * up.dot(d)).normalized(); fw = d.cross(up); ang = math.atan2(r.dot(fw), r.dot(up)); ref = a0; rad, v = .055, r.dot(d)
    elif kind == 'leg':
        S = sideof(c[0]); h, k, f = LEG[S]; t = k if z < k.z else h; e = f if z < k.z else k; u = (t.z - z) / (t.z - e.z); m = t.lerp(e, u); ang = math.atan2(x - m.x, -(y - m.y)); ref = a0; rad, v = .085, z
    else: ang = math.atan2(x, -(y - .03)); ref = a0; rad, v = .145 if kind == 'body' else .19, z
    if ref is not None: ang += 2 * math.pi * round((ref - ang) / (2 * math.pi))
    if kind == 'body' and z > 1.29:  # round the waist, then laid flat over the chest and back
        front = math.cos(c_ang(c)) > 0; turn = 0 if front else math.copysign(math.pi, c_ang(c)); k = float(smooth(1.30, 1.40, z)); side = min(1, max(-1, x / .1)); deep = (y + .07) if front else (.12 - y); flat = (x + .7 * side * deep) * (1 if front else -1) + turn * rad
        return ang, (ang * rad * (1 - k) + flat * k, v + .7 * k * deep)
    return ang, (ang * rad, v)
c_ang = lambda c: math.atan2(c[0], -(c[1] - .03))
def seam_of(kind, c, P):
    """Metres from the nearest place where two pieces of cloth are sewn together."""
    x, y, z = P; ang = quad_uv(kind, c, P)[0]
    if kind == 'arm': return min(abs(math.pi - abs(ang)) * .05, abs(float(along_arm(np.array(P))) - .02) * .29)
    if kind == 'leg': return min(abs(abs(ang) - math.pi / 2) * .08, .5)
    return abs(abs(ang) - math.pi / 2) * .15
def sew(bm, name, fabric, uvkind, bands, target=9000, thick=.0026, even=6, hold=None, seams=True, gap=.003, under=None):
    """bands: how wide the finished edge is at each opening, by name: neck, hem, sleeve, waist."""
    clear_of(bm, gap, under); me = bpy.data.meshes.new(name); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    if len(me.polygons) > target: select(o); d = o.modifiers.new('d', 'DECIMATE'); d.ratio = target / len(me.polygons); bpy.ops.object.modifier_apply(modifier='d')
    bm = bmesh.new(); bm.from_mesh(o.data); bpy.data.objects.remove(o); neat_edges(bm, 2); clear_of(bm, gap, under); bm.normal_update(); bm.verts.ensure_lookup_table(); bm.verts.index_update()
    P = np.array([v.co for v in bm.verts]); T = np.array([[v.index for v in f.verts] for f in bm.faces]); n = len(P)
    # Distance from each opening, along the cloth.
    e = np.array([[v.index for v in x.verts] for x in bm.edges]); L = np.linalg.norm(P[e[:, 0]] - P[e[:, 1]], axis=1); G = coo_matrix((L, (e[:, 0], e[:, 1])), (n, n)).tocsr(); trim = np.full(n, 9.); edges = {}
    for v in bm.verts:
        if v.is_boundary: edges.setdefault(opening(v.co, uvkind), []).append(v.index)
    dist = np.full(n, 9.)
    for k, vs in edges.items():
        near = cKDTree(np.concatenate([P[vs]] + [np.array([(a.co + b.co) / 2 for a, b in [x.verts for x in bm.edges if x.is_boundary] if opening(a.co, uvkind) == k])])); d = np.minimum(dijkstra(G, directed=False, indices=vs, min_only=True, limit=.12), 9.); straight = near.query(P)[0]; d = np.where(d < .12, np.maximum(straight, 0), 9.); dist = np.minimum(dist, d); trim = np.minimum(trim, d / bands.get(k, .02))
    W = borrow(P, even, T, None if hold is None else hold(P)); part = Part(); part.name, part.fabric, part.edges, part.skirt = name, fabric, edges, uvkind == 'skirt'; part.P0, part.T0, part.dist = P, T, dist; no = np.array([v.normal for v in bm.verts])
    # The cloth turns under at every opening, which gives it a thickness.
    P2, W2, N2, tr2, extra = [P], [W], [no], [trim], []; m = n; at = {}
    rim = [v for v in bm.verts if v.is_boundary]; into = {}
    for v in rim: d = sum(((x.other_vert(v).co - v.co).normalized() for x in v.link_edges if not x.is_boundary), Vector()); into[v] = d
    for _ in range(6): into = {v: sum((into[x.other_vert(v)] for x in v.link_edges if x.is_boundary), into[v] * 1.0) for v in rim}; into = {v: d.normalized() if d.length > 1e-6 else -v.normal for v, d in into.items()}
    for step, (inn, back) in enumerate(((thick * .6, 0), (thick, 0))):
        for v in rim:
            d = into[v] - v.normal * into[v].dot(v.normal); d = d.normalized() if d.length > 1e-6 else -v.normal; at[(v.index, step)] = m; m += 1; P2.append([np.array(v.co - v.normal * inn + d * back)]); W2.append(W[v.index:v.index + 1]); N2.append([np.array(-d if step == 0 else -v.normal)]); tr2.append([0.])
    for x in bm.edges:
        if not x.is_boundary: continue
        l = x.link_loops[0]; a, b = l.vert.index, l.link_loop_next.vert.index; pa, pb = a, b
        for step in range(2): qa, qb = at[(a, step)], at[(b, step)]; extra += [(pb, pa, qa), (pb, qa, qb)]; pa, pb = qa, qb
    P, W, no, trim = np.concatenate(P2), np.concatenate(W2), np.concatenate(N2), np.concatenate(tr2); T = np.concatenate([T, np.array(extra, int).reshape(-1, 3)]); bm.free()
    # Points on a texture seam are doubled, one for each side.
    ids, V, F = {}, [], []
    for t in T:
        c = P[t].mean(0); kind = 'arm' if uvkind in ('top', 'skirt') and in_arm(c) and along_arm(c) > .02 else 'leg' if uvkind == 'legs' and c[2] < .90 else 'skirt' if uvkind == 'skirt' and c[2] < .98 else 'body'; a0 = quad_uv(kind, c, c)[0]; f = []
        for i in t:
            _, uv = quad_uv(kind, c, P[i], a0); s = seam_of(kind, c, P[i]) if seams else 1.; k = (int(i), kind, round(uv[0], 3), round(uv[1], 3)); f.append(ids.setdefault(k, len(V)))
            if f[-1] == len(V): V.append((i, uv[0], uv[1], s))
        F.append(f)
    V = np.array(V); i = V[:, 0].astype(int); part.P, part.N, part.W, part.trim, part.uv, part.seam, part.T = P[i], no[i], W[i], trim[i], V[:, 1:3], V[:, 3], np.array(F); part.color = None
    part.tree = BVHTree.FromPolygons([V3(p) for p in part.P0], part.T0.tolist()); print(f'  {name}: {len(part.P)} points, {len(F)} faces, openings', {k: len(v) for k, v in edges.items()}, flush=True); return part
def opening(c, uvkind):
    if uvkind == 'top': return 'sleeve' if in_arm(np.array(c)) and abs(c.x) > .15 else 'neck' if c.z > 1.27 else 'hem'
    if uvkind == 'skirt': return ('sleeve' if abs(c.x) > .135 and c.z > 1.2 else 'neck') if c.z > 1.15 else 'hem'
    return 'waist' if c.z > .88 else 'hem'

# ---- shoes ----
def shoes(name, who, below, tone=lambda c: c, rough=.6, only=None):
    o = person(who); ok = [i for i, m in enumerate(o.data.materials) if 'body' in m.name]; keep_faces(o, lambda f: f.material_index in ok and f.calc_center_median().z < below)
    if only: bm = bmesh.new(); bm.from_mesh(o.data); u = bm.loops.layers.uv.active; bmesh.ops.delete(bm, geom=[f for f in bm.faces if not only(sum((l[u].uv for l in f.loops), Vector((0, 0))) / len(f.loops), f.calc_center_median().z)], context='FACES'); bm.to_mesh(o.data); bm.free()
    refine(o); me = o.data; me.calc_loop_triangles(); uvl = me.uv_layers[0].data; P = np.array([v.co for v in me.vertices]); N = np.array([v.normal for v in me.vertices]); W = weights(o)
    ids, V, F = {}, [], []
    for t in me.loop_triangles:
        f = []
        for l, i in zip(t.loops, t.vertices): u = uvl[l].uv; k = (i, round(u.x, 5), round(u.y, 5)); f.append(ids.setdefault(k, len(V))); len(V) == f[-1] and V.append((i, u.x, u.y))
        F.append(f)
    V = np.array(V); i = V[:, 0].astype(int); uv = V[:, 1:].copy(); uv[:, 1] = 1 - uv[:, 1]; p = Part(); p.name, p.fabric, p.P, p.N, p.W, p.T = name, 'shoe', P[i], N[i], W[i], np.array(F); p.trim = p.seam = p.color = None; p.rough = rough
    pics = {k: np.asarray(picture(who, k), np.float32) / 255 for k in ('body_color', 'body_normal')}; tiles = {k: [] for k in pics}  # keep only the part of the picture the shoes use, left and right side by side
    for s, side in enumerate((p.P[:, 0] > 0, p.P[:, 0] <= 0)):
        lo, hi = uv[side].min(0) - .004, uv[side].max(0) + .004; lo, hi = np.clip(lo, 0, 1), np.clip(hi, 0, 1); q = (uv[side] - lo) / (hi - lo); uv[side] = np.c_[(q[:, 0] + s) / 2, q[:, 1]]
        for k, a in pics.items(): h, w = a.shape[:2]; tiles[k].append(np.asarray(Image.fromarray((a[int(lo[1] * h):int(hi[1] * h), int(lo[0] * w):int(hi[0] * w)] * 255).astype(np.uint8)).resize((512, 1024), Image.LANCZOS)))
    c = np.concatenate(tiles['body_color'], 1).astype(np.float32) / 255; c = np.clip(tone(c), 0, 1); p.uv = uv; p.pics = {'map': c, 'normal': np.concatenate(tiles['body_normal'], 1) / 255.}
    p.tree = BVHTree.FromPolygons([V3(q) for q in P], [t.vertices[:] for t in me.loop_triangles]); bpy.data.objects.remove(o); print(f'  {name}: {len(p.P)} points'); return p

# ---- her own skin where clothes leave it bare ----
def filled(pic, edge=3):  # colour runs on past the edge of each painted area, so no black creeps in
    from scipy.ndimage import distance_transform_edt, binary_erosion
    a = np.asarray(pic, np.float32) / 255; ok = binary_erosion(a.sum(2) > .25, iterations=edge); i = distance_transform_edt(~ok, return_distances=False, return_indices=True); r = a[i[0], i[1]]
    if edge > 3: from scipy.ndimage import gaussian_filter; soft = gaussian_filter(r, (6, 6, 0)); r = np.where(ok[..., None], r, soft)
    return r
def lose_straps():
    """The model wears painted swimwear with raised ties. Where a neckline could show the ties, turn them back into skin."""
    global co
    uvl = base.data.uv_layers[0].data; tie = [p for p in base.data.polygons if p.material_index == body_mat and all(.27 < uvl[l].uv.x < .73 and uvl[l].uv.y < .24 for l in p.loop_indices)]
    vs = np.array(sorted({v for p in tie for v in p.vertices})); low = [p for p in base.data.polygons if p.material_index != body_mat and p.center.z < 1.47]  # and the part of the neck picture with a painted collar shadow
    for p in low: p.material_index = body_mat
    tie += low
    for p in tie:  # a clean stretch of back stands in for the skin under them
        for v, l in zip(p.vertices, p.loop_indices): q = co[v]; uvl[l].uv = (.5 + .55 * q[0], .80 + .5 * (q[2] - 1.42) + .5 * (q[1] - .05) * (1 if q[1] > .05 else -1))
    hold = np.zeros(len(co)); hold[vs] = 1; hold = lap(len(co), tri, 2, hold[:, None])[:, 0] * 1.6; hold = np.clip(hold, 0, 1) * (co[:, 2] > 1.30); co = lap(len(co), tri, 14, co, hold); base.data.vertices.foreach_set('co', co.ravel()); base.data.update(); return {p.index for p in tie}
if not her.you:
    TIES = lose_straps(); BODY = BVHTree.FromPolygons([V3(p) for p in co], tri.tolist())
    me = base.data; me.calc_loop_triangles(); uvl = me.uv_layers[0].data; bodypic = filled(picture(MODEL, 'body_color')); TRI, TUV, TMAT, TPOLY = tri, np.array([[uvl[l].uv[:] for l in t.loops] for t in me.loop_triangles]), np.array([t.material_index for t in me.loop_triangles]), np.array([t.polygon_index for t in me.loop_triangles])
    TC = co[TRI].mean(1); TN = np.cross(co[TRI[:, 1]] - co[TRI[:, 0]], co[TRI[:, 2]] - co[TRI[:, 0]]); TN /= np.maximum(np.linalg.norm(TN, axis=1, keepdims=True), 1e-12)
    _c = bodypic[np.clip(((1 - TUV.mean(1)[:, 1]) * 2048).astype(int), 0, 2047), np.clip((TUV.mean(1)[:, 0] * 2048).astype(int), 0, 2047)]
    swim = _c[:, 0] - _c[:, 1] > .30; swim &= (_c[:, 2] > _c[:, 1]) & (TMAT == body_mat)  # the painted swimsuit
    arm_ = in_arm(TC) & (along_arm(TC) > -.12)
    NEVER = swim | (~arm_ & (TC[:, 2] > .80) & (TC[:, 2] < 1.02)) | (~arm_ & (TC[:, 2] > 1.155) & (TC[:, 2] < 1.315))
def bare(parts, shoes_):
    """The faces of her body that no garment covers. A little is kept under each edge, so nothing opens when she moves."""
    hidden = np.zeros(len(TRI), bool)
    for i, (c, n) in enumerate(zip(TC, TN)):
        for p in parts:
            if p.skirt and c[2] < .97: continue  # a skirt moves away from the legs, so it hides nothing
            hit = p.tree.ray_cast(V3(c - n * .002), V3(n), .11)
            if hit[0] is None: near = p.tree.find_nearest(V3(c)); hit = near if near[0] is not None and near[3] < (.075 if NEVER[i] else .012) else (None,)
            if hit[0] is not None and p.dist[p.T0[hit[2]]].mean() > (.012 if NEVER[i] else .03): hidden[i] = True; break
    for p in shoes_: z = p.P[:, 2].max(); hidden |= (TC[:, 2] < z - .035)
    show = ~hidden & (TC[:, 2] < 1.52); bad = show & NEVER
    if bad.sum(): raise SystemExit(f'{bad.sum()} faces would be bare that must be covered, near {TC[bad].mean(0).round(3)}, from {TC[bad].min(0).round(3)} to {TC[bad].max(0).round(3)}')
    return show & (face_out(TC))
def tuck(parts):
    """Skin that runs on under an edge sinks a little, so it never shows through the cloth above it."""
    out = co.copy()
    for i in np.unique(TRI[TC[:, 2] < 1.52]):
        for p in parts:
            hit = p.tree.ray_cast(V3(co[i] - VN[i] * .014), V3(VN[i]), .05)
            if hit[0] is not None: out[i] = co[i] + VN[i] * min(0., hit[3] - .014 - .0035) * float(smooth(.0, .008, p.dist[p.T0[hit[2]]].mean())); break
    return out
def face_out(P):  # leave out what lies well under the skin of her own head and neck
    r = np.ones(len(P), bool)
    for i in np.where(P[:, 2] > 1.38)[0]:
        q, n, f, d = face.find_nearest(V3(P[i])); r[i] = d > .006 or ET.query(np.array(q))[0] < .040
    return r
if not her.you:
    ET = cKDTree(boundary_points(her)); VN = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('normal', VN); VN = VN.reshape(-1, 3)
    neckpic = filled(picture(MODEL, 'head_color'), 30)  # its edge has a painted shadow
def colours():
    """How to tint the model's two pictures, neck and body, so that the colour carries on from her own neck and from one to the other."""
    own, has = {}, {}
    for m, pic in ((0, bodypic), (1, neckpic)): f = np.where((TMAT == body_mat) == (m == 0))[0]; f = f[np.argsort(np.isin(TPOLY[f], list(TIES)), kind='stable')]; at = np.zeros((len(co), 2)); at[TRI[f].ravel()] = TUV[f].reshape(-1, 2); at[:, 1] = 1 - at[:, 1]; own[m] = np.maximum(sample(pic, at), .01); has[m] = np.zeros(len(co), bool); has[m][TRI[f].ravel()] = True
    def spread(at, ratio, reach):
        mid = np.median(ratio, 0); ratio = np.clip(ratio, mid * .7, mid * 1.4); d, j = cKDTree(co[at]).query(co, k=30); w = 1 / (d + .003) ** 2; w /= w.sum(1, keepdims=True); f = np.exp(-(d[:, 0] / reach) ** 2)[:, None]; return (ratio[j] * w[..., None]).sum(1) * f + mid * (1 - f)
    at = np.array([i for i in under if ET.query(np.array(face.find_nearest(V3(co[i]))[0]))[0] > .024]); h = []
    for i in at:
        p, n, f, d = face.find_nearest(V3(co[i])); a, b, c = her.tri[f]; w = 1 / (np.linalg.norm(her.co[[a, b, c]] - np.array(p), axis=1) + 1e-5); w /= w.sum(); h.append((her.uv[[a, b, c]] * w[:, None]).sum(0))
    goal = sample(her.map, np.array(h)); neck, body = (spread(at[has[m][at]], (goal / own[m][at])[has[m][at]], .09) for m in (1, 0)); print('skin tint', body.mean(0).round(3), neck[at].mean(0).round(3)); return body, neck
if not her.you:
    TINTS = colours()
    for i in under:  # light has to carry on across the join too
        p, n, f, d = face.find_nearest(V3(co[i])); VN[i] = np.array(n)
def skin_part(show, tucked, neck=False):
    show = show & ((TMAT == body_mat) != neck); TINT = TINTS[int(neck)]
    ids, V, F = {}, [], []
    for t, u in zip(TRI[show], TUV[show]):
        f = []
        for i, q in zip(t, u): k = (i, round(q[0], 5), round(q[1], 5)); f.append(ids.setdefault(k, len(V))); len(V) == f[-1] and V.append((i, q[0], 1 - q[1]))
        F.append(f)
    V = np.array(V); i = V[:, 0].astype(int); p = Part(); p.name, p.fabric, p.P, p.N, p.W, p.uv, p.T, p.color, p.trim, p.seam = 'neck' if neck else 'skin', 'skin', tucked[i], VN[i], BW[i], V[:, 1:], np.array(F), TINT[i], None, None; return p

# ---- writing it down ----
def covered(parts):
    """Which faces of the user's own clothes lie under what was made here, so they needn't be drawn and can't show through."""
    C = her.skin[her.body].mean(1); N = np.cross(her.skin[her.body[:, 1]] - her.skin[her.body[:, 0]], her.skin[her.body[:, 2]] - her.skin[her.body[:, 0]]); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12); r = []
    for i, (c, n) in enumerate(zip(C, N)):
        for p in parts:
            q, _, f, d = p.tree.find_nearest(V3(c)); hit = p.tree.ray_cast(V3(c - n * .004), V3(n), .12)
            if (hit[0] is not None and p.dist[p.T0[hit[2]]].mean() > .03) or (d < .02 and p.dist[p.T0[f]].mean() > .03): r.append(i); break
    return r
def pack(parts, file, **about):
    if her.you:  # back to their own size
        for p in parts:
            p.P = her.bend(p.P, 1, 0); f = np.cross(p.P[p.T[:, 1]] - p.P[p.T[:, 0]], p.P[p.T[:, 2]] - p.P[p.T[:, 0]]); key = np.unique(np.round(p.P, 6), axis=0, return_inverse=True)[1].ravel(); n = np.zeros((key.max() + 1, 3))
            for k in range(3): np.add.at(n, key[p.T[:, k]], f)
            p.N = n[key]
    blob = bytearray(); out = []
    def put(a, t): a = np.asarray(a).astype(t); blob.extend(b'\0' * (-len(blob) % 4)); o = len(blob); blob.extend(a.tobytes()); return [o, a.size, t]
    fwd = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
    for p in parts:
        P = fwd(p.P); lo, size = P.min(0), np.ptp(P, 0).max(); n = fwd(p.N); n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9); top4 = np.argsort(-p.W, 1)[:, :4]; w = np.take_along_axis(p.W, top4, 1); w = w / w.sum(1, keepdims=True); q = np.round(w * 255).astype(int); q[:, 0] += 255 - q.sum(1)
        ulo, us = p.uv.min(0), max(np.ptp(p.uv, 0).max(), 1e-6)
        d = {'name': p.name, 'fabric': p.fabric, 'at': lo.round(6).tolist(), 'size': round(float(size), 6), 'position': put(np.round((P - lo) / size * 65535), 'uint16'), 'normal': put(np.round(np.c_[n, np.zeros(len(n))] * 127), 'int8'), 'uvAt': ulo.round(6).tolist(), 'uvSize': round(float(us), 6), 'uv': put(np.round((p.uv - ulo) / us * 65535), 'uint16'),
             'joints': put(top4, 'uint8'), 'weights': put(q, 'uint8'), 'index': put(p.T.ravel(), 'uint16' if len(p.P) < 65536 else 'uint32')}
        if p.trim is not None: d['edge'] = put(np.round(np.c_[np.clip(p.trim / 4, 0, 1), np.clip(p.seam / .06, 0, 1)] * 65535), 'uint16')
        if p.color is not None: d['colorSize'] = round(float(p.color.max()), 5); d['color'] = put(np.round(np.c_[p.color / p.color.max(), np.ones(len(p.color))] * 255), 'uint8')
        out.append(d)
    json.dump({'bones': her.names, **about, 'parts': out, 'data': base64.b64encode(bytes(blob)).decode()}, open(f'{OUT}/{file}.json', 'w'), separators=(',', ':')); print(file, os.path.getsize(f'{OUT}/{file}.json') // 1000, 'KB,', sum(len(p.T) for p in parts), 'triangles', flush=True)
def save_pic(a, name, size, q=86): im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)); im = im.resize(size, Image.LANCZOS) if im.size != tuple(size) else im; im.save(f'{OUT}/{name}.webp', 'WEBP', quality=q, method=6)
def body_pictures():  # the parts always under clothes are painted over in grey
    from scipy.ndimage import binary_dilation, zoom
    a = bodypic.copy(); m = (a[..., 0] - a[..., 1] > .28) & (a[..., 2] > a[..., 1]); a[binary_dilation(m, iterations=6)] = (.5, .45, .42); save_pic(a, 'skin', (2048, 2048), 84); save_pic(np.asarray(picture(MODEL, 'body_normal'), np.float32) / 255, 'skin_normal', (1024, 1024), 84)
    for k, n in (('head_color', 'neck'), ('head_normal', 'neck_normal')): save_pic(neckpic if n == 'neck' else np.asarray(picture(MODEL, k), np.float32) / 255, n, (1024, 1024), 84)

exec(compile(open(os.path.join(HERE, 'pieces.py')).read(), 'pieces.py', 'exec'))
