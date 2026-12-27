# Builds the companion's body (assets/character.glb) from Microsoft Rocketbox avatars (MIT) plus our own eyes, hair and jacket.
#   pip install bpy numpy scipy pillow
#   python avatar/textures.py <Rocketbox checkout> /tmp/avatar-tex && python avatar/face.py /tmp/avatar-tex && python avatar/build.py <Rocketbox checkout> /tmp/avatar-tex assets/character.glb <MakeHuman checkout>
import bpy, bmesh, glob, math, os, random, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shape import slim_shape
from newface import Face
from hair import grow_long
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from scipy.spatial import cKDTree

ROCKETBOX, TEX, OUT, MAKEHUMAN = sys.argv[1:5]; EYE_SCALE = 1.06
rnd = random.Random(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

BONES = {'Pelvis': 'Hips', 'Spine': 'Spine', 'Spine1': 'Spine1', 'Spine2': 'Spine2', 'Neck': 'Neck', 'Head': 'Head'}
for s, S in (('L', 'Left'), ('R', 'Right')):
    BONES |= {f'{s} {a}': S + b for a, b in {'Clavicle': 'Shoulder', 'UpperArm': 'Arm', 'Forearm': 'ForeArm', 'Hand': 'Hand', 'Thigh': 'UpLeg', 'Calf': 'Leg', 'Foot': 'Foot', 'Toe0': 'ToeBase'}.items()}
    for i, f in enumerate(['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']):
        for j in range(3): BONES[f'{s} Finger{i}{j or ""}'] = f'{S}Hand{f}{j + 1}'

def select(*obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]

def load(n):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=glob.glob(f'{ROCKETBOX}/Assets/Avatars/Adults/Female_Adult_{n}/Export/*_facial.fbx')[0])
    new = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in new if o.type == 'ARMATURE'); mesh = next(o for o in new if o.type == 'MESH')
    for o in new: o.animation_data_clear()
    for m in list(mesh.modifiers): mesh.modifiers.remove(m)
    mw = mesh.matrix_world.copy(); mesh.parent = None; mesh.matrix_world = mw
    select(arm, mesh); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return arm, mesh

def flat_weights(o, name):
    o.vertex_groups.clear(); o.vertex_groups.new(name=name).add(range(len(o.data.vertices)), 1, 'REPLACE')

def finish_weights(o, limit=4):
    select(o); bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=limit); bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)

def material(name, **k):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = k.get('rough', .5); b.inputs['Metallic'].default_value = 0
    def tex(file, data=False):
        t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f'{TEX}/{file}', check_existing=True)
        if data: t.image.colorspace_settings.name = 'Non-Color'
        return t
    L = m.node_tree.links
    if 'map' in k:
        t = tex(k['map']); L.new(t.outputs[0], b.inputs['Base Color'])
        if k.get('alpha'): L.new(t.outputs[1], b.inputs['Alpha'])
    if 'normal' in k:
        n = m.node_tree.nodes.new('ShaderNodeNormalMap'); L.new(tex(k['normal'], True).outputs[0], n.inputs[1]); L.new(n.outputs[0], b.inputs['Normal'])
    if 'orm' in k:
        s = m.node_tree.nodes.new('ShaderNodeSeparateColor'); L.new(tex(k['orm'], True).outputs[0], s.inputs[0]); L.new(s.outputs[1], b.inputs['Roughness']); L.new(s.outputs[2], b.inputs['Metallic'])
    return m

# ---- skeleton and base mesh ----
arm, base = load('07')
extra = [b.name for b in arm.data.bones if b.name.removeprefix('Bip01 ') not in BONES]
eye = {s: arm.data.bones[f'Bip01 {s[0]}Eye'].head_local.copy() for s in ('Left', 'Right')}
def tidy(mesh):  # the face is driven by shapes, so its bones fold into the head
    vg = mesh.vertex_groups; head = vg['Bip01 Head'].index; names = {g.index: g.name for g in vg}
    for v in mesh.data.vertices:
        add = sum(g.weight for g in v.groups if names[g.group] in extra)
        if add: vg[head].add([v.index], add, 'ADD')
    for n in extra:
        if n in vg: vg.remove(vg[n])
    for g in vg: g.name = BONES[g.name.removeprefix('Bip01 ')]
tidy(base)
select(arm); bpy.ops.object.mode_set(mode='EDIT')
for n in extra: arm.data.edit_bones.remove(arm.data.edit_bones[n])
bpy.ops.object.mode_set(mode='OBJECT')
for b in arm.data.bones: b.name = BONES[b.name.removeprefix('Bip01 ')]
arm.name = 'Armature'

KEEP = {}
for k in base.data.shape_keys.key_blocks:
    p = k.name.split('_')
    if p[0] == 'AK': KEEP[k.name] = p[2][0].lower() + p[2][1:]
    if p[0] == 'AA' and p[3] != 'Sil': KEEP[k.name] = 'viseme_' + {'KK': 'kk'}.get(p[3], p[3])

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

def cut(src, name, keep):  # copy of src holding only the faces for which keep(face, island) is true
    o = src.copy(); o.data = src.data.copy(); o.name = name; scene.collection.objects.link(o)
    bm = bmesh.new(); bm.from_mesh(o.data)
    drop = [f for isl in islands(bm) for f in isl if not keep(f, isl)]
    bmesh.ops.delete(bm, geom=drop, context='FACES'); bm.to_mesh(o.data); bm.free(); return o

def box(isl): P = np.array([v.co for f in isl for v in f.verts]); return P.min(0), P.max(0)
head_mat, body_mat, alpha_mat = [next(i for i, m in enumerate(base.data.materials) if k in m.name) for k in ('head', 'body', 'opacity')]
big = lambda isl: len(isl) > 1000

_b = bmesh.new(); _b.from_mesh(base.data); _u = _b.loops.layers.uv.active; _b.faces.ensure_lookup_table()
TAIL = {tuple(round(x, 5) for x in f.calc_center_median()) for f in _b.faces if f.material_index == head_mat and f.calc_center_median().y > .09 and sum(l[_u].uv.y for l in f.loops) / len(f.loops) < .38}; _b.free()
head0 = cut(base, 'head0', lambda f, i: big(i) and f.material_index == head_mat and f.calc_center_median().z > 1.40 and tuple(round(x, 5) for x in f.calc_center_median()) not in TAIL)
legs = cut(base, 'legs', lambda f, i: big(i) and f.material_index == body_mat and f.calc_center_median().z < 0.90 and abs(f.calc_center_median().x) < .3)
seen = set()
def lash(f, i):
    if f.material_index != alpha_mat or box(i)[1][1] > 0: return False
    k = tuple(np.round(np.concatenate(box(i)), 4)); first = (k, id(i)) in seen or not any(s[0] == k for s in seen)
    if first: seen.add((k, id(i)))
    return first
lashes = cut(base, 'lashes', lash)
old_eyes = cut(base, 'old_eyes', lambda f, i: len(i) == 126)

# ---- smooth: one level of subdivision that carries every face shape with it ----
def refine(o, levels, keys=True):
    mod = o.modifiers.new('s', 'SUBSURF'); mod.levels = levels; mod.subdivision_type = 'CATMULL_CLARK'; mod.boundary_smooth = 'PRESERVE_CORNERS'
    kb = o.data.shape_keys.key_blocks if o.data.shape_keys else []
    def shape():
        bpy.context.view_layer.update(); e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); a = np.empty(len(e.data.vertices) * 3); e.data.vertices.foreach_get('co', a); return a
    for k in kb: k.value = 0
    rest, out = shape(), {}
    if keys:
        for k in kb:
            if k.name in KEEP: k.value = 1; out[KEEP[k.name]] = shape(); k.value = 0
    n = o.copy(); n.data = o.data.copy(); scene.collection.objects.link(n)
    if n.data.shape_keys: n.shape_key_clear()
    select(n); bpy.ops.object.modifier_apply(modifier='s')
    if out:
        n.shape_key_add(name='Basis')
        for name, a in out.items():
            if np.abs(a - rest).max() > 2e-4: n.shape_key_add(name=name).data.foreach_set('co', a)
    bpy.data.objects.remove(o); return n

old = np.array([v.co for v in old_eyes.data.vertices])
head = refine(head0, 1); head.name = 'face'
lashes = refine(lashes, 1); legs = refine(legs, 1, False)

# ---- her own shape (shape.py) ----
JOINTS = {n: arm.data.bones[n].head_local[:] for n in ('LeftArm', 'LeftForeArm', 'LeftHand', 'LeftUpLeg', 'LeftLeg')}
def ball(P): c = np.linalg.lstsq(np.c_[2 * P, np.ones(len(P))], (P ** 2).sum(1), rcond=None)[0]; return c[:3]
EYES = [ball(old[old[:, 0] * k > 0]) for k in (1, -1)]
def co(data): a = np.empty(len(data) * 3); data.foreach_get('co', a); return a.reshape(-1, 3)
def reshape(o, fn, lids=False):
    rest = co(o.data.vertices); new = fn(rest); keys = o.data.shape_keys.key_blocks if o.data.shape_keys else []
    # Expressions keep their own movement; near the eyes they follow the new shape, so that the lids still close.
    by_eye = sum(np.exp(-((np.linalg.norm(rest - e, axis=1) / .024) ** 4)) for e in EYES)[:, None]
    for k in keys:
        p = co(k.data); far = p - rest; p = new + far * (1 - by_eye) + (fn(p) - new) * by_eye
        for e in EYES if 'Blink' in k.name else ():  # a closed lid clears the bulge of the iris
            v = p - e; r = np.linalg.norm(v, axis=1); on = (r < ROUND * 1.065) & (r > ROUND * .7) & (v[:, 1] < -ROUND * .35); p[on] = e + v[on] / r[on][:, None] * ROUND * 1.065
        k.data.foreach_set('co', p.ravel())
    o.data.vertices.foreach_set('co', new.ravel()); o.data.update()
head.data.calc_loop_triangles(); ROUND = np.mean([np.linalg.norm(old[old[:, 0] * k > 0] - e, axis=1).mean() for k, e in zip((1, -1), EYES)]) * EYE_SCALE
new_face = Face(co(head.data.vertices), np.array([t.vertices[:] for t in head.data.loop_triangles]), EYES, ROUND, f'{MAKEHUMAN}/makehuman/data')
for o in (head, lashes): reshape(o, new_face)
inward = np.array([v.normal * -.0045 * min(1, max(0, (1.462 - v.co.z) / .030)) for v in head.data.vertices])  # the foot of her neck stays under any collar
for d in [head.data.vertices] + [k.data for k in head.data.shape_keys.key_blocks]: d.foreach_set('co', (co(d) + inward).ravel())
reshape(legs, lambda P: slim_shape(P, JOINTS))
for v, n in [(v, v.normal.copy()) for v in legs.data.vertices]: v.co -= n * .007 * min(1, max(0, (v.co.z - .900) / .025))  # tucked in where the jacket covers them

# ---- eyes ----
eyes = []
for S, side in (('Left', 1), ('Right', -1)):
    P = old[old[:, 0] * side > 0]
    A = np.c_[2 * P, np.ones(len(P))]; c = np.linalg.lstsq(A, (P ** 2).sum(1), rcond=None)[0]; r = math.sqrt(c[3] + c[:3] @ c[:3]) * EYE_SCALE; C = Vector(c[:3])
    print('eye', S, C[:], r)
    bm = bmesh.new(); seg, rings = 48, 32; uvl = bm.loops.layers.uv.new('UVMap'); V = []
    for i in range(rings + 1):
        t = math.pi * (i / rings) ** 1.35  # more rings near the iris
        bulge = 1 + .035 * max(0, 1 - (t / .52) ** 2)
        V.append([bm.verts.new(C + Vector((math.sin(t) * math.cos(a), -math.cos(t) * bulge, math.sin(t) * math.sin(a))) * r) for a in (2 * math.pi * j / seg for j in range(seg))] if i else [bm.verts.new(C + Vector((0, -r * bulge, 0)))])
    def uv(i, j): t = math.pi * (i / rings) ** 1.35 / math.pi * .5; a = 2 * math.pi * j / seg; return (.5 + t * math.cos(a), .5 + t * math.sin(a))
    for i in range(rings):
        for j in range(seg):
            q = [(0, 0), (1, j + 1), (1, j)] if i == 0 else [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)]
            f = bm.faces.new([V[a][b % len(V[a])] for a, b in q][::-1]); f.smooth = True
            for l, (a, b) in zip(f.loops, q[::-1]): l[uvl].uv = uv(a, b)
    me = bpy.data.meshes.new(f'eye{S}'); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(f'eye{S}', me); scene.collection.objects.link(o); flat_weights(o, f'{S}Eye'); eyes.append(o); eye[S] = C
bpy.data.objects.remove(old_eyes)
select(arm); bpy.ops.object.mode_set(mode='EDIT')
for S in eye:
    b = arm.data.edit_bones.new(f'{S}Eye'); b.head = eye[S]; b.tail = eye[S] + Vector((0, 0, .03)); b.parent = arm.data.edit_bones['Head']
bpy.ops.object.mode_set(mode='OBJECT')

# ---- jacket: a smooth shell grown from a slimmer body, cut at hem, wrists and collar ----
arm2, slim = load('17')
for b in arm2.data.bones: pass
tidy(slim)
slim_body = next(i for i, m in enumerate(slim.data.materials) if 'body' in m.name)
hands = refine(cut(slim, 'hands', lambda f, i: big(i) and f.material_index == slim_body and abs(f.calc_center_median().x) > .475), 1, False)
shell = cut(slim, 'jacket', lambda f, i: big(i))
if shell.data.shape_keys: shell.shape_key_clear()
reshape(shell, lambda P: slim_shape(P, JOINTS))
P0 = np.array([v.co for v in shell.data.vertices]); W0 = {}
gname = {g.index: g.name for g in shell.vertex_groups}
Wsrc = [{gname[g.group]: g.weight for g in v.groups if g.weight > 0} for v in shell.data.vertices]
tree0 = cKDTree(P0)
select(shell); mod = shell.modifiers.new('r', 'REMESH'); mod.mode = 'VOXEL'; mod.voxel_size = .009; bpy.ops.object.modifier_apply(modifier='r')
bm = bmesh.new(); bm.from_mesh(shell.data)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > 1.56 or v.co.z < .78 or abs(v.co.x) > .62], context='VERTS')
parts = sorted(islands(bm), key=len); bmesh.ops.delete(bm, geom=[f for p in parts[:-1] for f in p], context='FACES')
A = {S: (arm.data.bones[f'{S}Arm'].head_local, arm.data.bones[f'{S}Hand'].head_local) for S in ('Left', 'Right')}
for k in range(30): bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
bm.normal_update()
me = bpy.data.meshes.new('waist'); bm.to_mesh(me); waist = bpy.data.objects.new('waist', me); scene.collection.objects.link(waist)  # the same body, closer, for the top of the trousers
def along(co):
    a, b = A['Left' if co.x > 0 else 'Right']; d = b - a; return (co - a).dot(d) / d.dot(d)
for v in bm.verts:
    t = along(v.co); hem = max(0, (1.12 - v.co.z) / .2); arm_part = min(1, max(0, t * 3))
    v.co += v.normal * (.0095 + .019 * hem * (1 - arm_part) - .003 * arm_part + .017 * max(0, t - .7) * 3 * arm_part)
for k in range(4): bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=.4, use_axis_x=True, use_axis_y=True, use_axis_z=True)
neck = arm.data.bones['Neck'].head_local; print('neck', neck[:], 'head', arm.data.bones['Head'].head_local[:])
COL = lambda co: 1.468 + .55 * (co.y - .03)  # the neckline is lower in front
def planecut(point, normal): bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=point, plane_no=normal, clear_outer=True)
planecut(Vector((0, .03, 1.468)), Vector((0, -.55, 1)).normalized())
planecut(Vector((0, 0, .985)), Vector((0, 0, -1)))
for S in A:
    a, b = A[S]; planecut(a + (b - a) * .985, (b - a).normalized())
bm.to_mesh(shell.data); bm.free()
mod = shell.modifiers.new('d', 'DECIMATE'); mod.ratio = min(1, 16000 / max(1, 2 * len(shell.data.polygons))); select(shell); bpy.ops.object.modifier_apply(modifier='d')
print('jacket faces', len(shell.data.polygons))

# Collar: a stand collar that follows the neckline and opens at the throat.
bm = bmesh.new(); bm.from_mesh(shell.data)
edge = [v.co.copy() for v in bm.verts if v.is_boundary and abs(v.co.z - COL(v.co)) < .004]; bm.free()
cx = Vector((0, sum(p.y for p in edge) / len(edge), 0)); ring = sorted((math.atan2(p.x, -(p.y - cx.y)) % (2 * math.pi), p) for p in edge)
def rim(a):
    a %= 2 * math.pi; w = [(math.exp(-((min(abs(a - b), 2 * math.pi - abs(a - b))) / .12) ** 2), p) for b, p in ring]; s = sum(x for x, _ in w)
    return sum((p * (x / s) for x, p in w), Vector())
bm = bmesh.new(); uvl = bm.loops.layers.uv.new('UVMap'); N, M = 72, 8; G = []
for side in (0, 1):
    row = []
    for i in range(N + 1):
        u = i / N; a = .06 + u * (2 * math.pi - .12); p = rim(a); back = (1 - math.cos(a)) / 2; col = []
        for j in range(M + 1):
            h = j / M; H = .030 + .006 * back; out = Vector((p.x, p.y - cx.y, 0)).normalized()
            gap = .02 * h * max(0, 1 - min(u, 1 - u) / .06)  # the two front corners lean apart
            q = p + Vector((0, .006 * h, 0)) + Vector((0, 0, (H - .012 * max(0, 1 - min(u, 1 - u) / .03) ** 2) * h - .006)) - out * (.010 * math.sin(h * 1.6) * (1 - .4 * back) * (1 - 1.5 * min(1, 1.6 * max(0, 1 - min(u, 1 - u) / .34))) + .003 * side - .001)
            q.x += gap * (1 if u < .5 else -1); col.append(bm.verts.new(q))
        row.append(col)
    G.append(row)
def quad(vs, uvs, flip):
    if flip: vs, uvs = vs[::-1], uvs[::-1]
    f = bm.faces.new(vs); f.smooth = True
    for l, t in zip(f.loops, uvs): l[uvl].uv = t
UV = lambda i, j: (i / N * .38 / .34, j / M * .055 / .34 + .3)
for side in (0, 1):
    for i in range(N):
        for j in range(M): quad([G[side][i][j], G[side][i + 1][j], G[side][i + 1][j + 1], G[side][i][j + 1]], [UV(i, j), UV(i + 1, j), UV(i + 1, j + 1), UV(i, j + 1)], side == 1)
for i in range(N): quad([G[0][i][M], G[0][i + 1][M], G[1][i + 1][M], G[1][i][M]], [UV(i, M), UV(i + 1, M), UV(i + 1, M), UV(i, M)], False)
for i, fl in ((0, True), (N, False)):
    for j in range(M): quad([G[0][i][j], G[0][i][j + 1], G[1][i][j + 1], G[1][i][j]], [UV(i, j), UV(i, j + 1), UV(i, j + 1), UV(i, j)], not fl)
me = bpy.data.meshes.new('collar'); bm.normal_update(); bm.to_mesh(me); bm.free(); collar = bpy.data.objects.new('collar', me); scene.collection.objects.link(collar)

# Jacket texture coordinates in real size: wrapped round the body, and along each sleeve.
bm = bmesh.new(); bm.from_mesh(shell.data); uvl = bm.loops.layers.uv.verify()
def uv_body(co, a0):  # wrapped round the waist, then laid flat over the chest and back with a seam along the shoulder
    a = math.atan2(co.x, -(co.y - .03)); a += 2 * math.pi * round((a0 - a) / (2 * math.pi)); front = math.cos(a0) > 0; turn = 0 if front else math.copysign(math.pi, a0)
    k = min(1, max(0, (co.z - 1.18) / .16)); k = k * k * (3 - 2 * k); side = min(1, max(-1, co.x / .1)); depth = (co.y + .07) if front else (.12 - co.y)
    flat = (co.x + .7 * side * depth) * (1 if front else -1) + turn * .15  # leaning the pattern keeps it from smearing where cloth faces sideways or up
    return ((a * .15 * (1 - k) + flat * k) / .34 + .5, (co.z + .7 * k * depth) / .34)
def uv_arm(co, S, a0):
    p, q = A[S]; d = (q - p).normalized(); r = co - p; up = Vector((0, 0, 1)); up = (up - d * up.dot(d)).normalized(); fw = d.cross(up)
    a = math.atan2(r.dot(fw), r.dot(up)); a += 2 * math.pi * round((a0 - a) / (2 * math.pi)); return a, (a * .052 / .34, r.dot(d) / .34)
for f in bm.faces:
    f.smooth = True; c = f.calc_center_median(); S = 'Left' if c.x > 0 else 'Right'
    sleeve = (abs(c.x) - .155) + (1.42 - c.z) * .12 > 0 and abs(c.x) > .13 and along(c) > .20
    f.material_index = 0
    if sleeve: a0 = uv_arm(c, S, 0)[0]
    else: a0 = math.atan2(c.x, -(c.y - .03))
    for l in f.loops: l[uvl].uv = uv_arm(l.vert.co, S, a0)[1] if sleeve else uv_body(l.vert.co, a0)
bm.to_mesh(shell.data); bm.free()

def weigh(o, tweak=None):  # weights borrowed from the slim body underneath
    o.vertex_groups.clear(); G = {}
    for v in o.data.vertices:
        d, idx = tree0.query(v.co, k=6); w = {}
        for x, i in zip(d, idx):
            for n, g in Wsrc[i].items(): w[n] = w.get(n, 0) + g / (x + .004)
        if tweak: w = tweak(v.co, w)
        s = sum(w.values())
        for n, g in w.items(): (G.get(n) or G.setdefault(n, o.vertex_groups.new(name=n))).add([v.index], g / s, 'REPLACE')
    finish_weights(o)
def high(co, w):
    for n in ('Head', 'Neck'):
        if n in w: w['Spine2'] = w.get('Spine2', 0) + w.pop(n) * .85
    return w
w = bmesh.new(); w.from_mesh(waist.data); w.normal_update()
legs.data.calc_loop_triangles(); print('legs up to', max(v.co.z for v in legs.data.vertices)); under = BVHTree.FromPolygons([v.co[:] for v in legs.data.vertices], [t.vertices[:] for t in legs.data.loop_triangles])
for v in w.verts:  # it settles onto the legs and slips just inside them, so that no edge shows
    p = v.co + v.normal * .0035; q, n, _, d = under.find_nearest(v.co, .05); k = min(1, max(0, (.935 - v.co.z) / .035)); k = k * k * (3 - 2 * k)
    v.co = p.lerp(q + n * (.0030 - .0050 * min(1, max(0, (.910 - v.co.z) / .050))), k) if q and k else p
for z, n in ((1.06, 1), (.850, -1)): bmesh.ops.bisect_plane(w, geom=w.verts[:] + w.edges[:] + w.faces[:], plane_co=(0, 0, z), plane_no=(0, 0, n), clear_outer=True)
bmesh.ops.delete(w, geom=[f for p in sorted(islands(w), key=len)[:-1] for f in p], context='FACES'); uvl = w.loops.layers.uv.new('UVMap')
for f in w.faces:
    f.smooth = True
    for l in f.loops: l[uvl].uv = (.17 + l.vert.co.x * .5, .30 + (l.vert.co.z - .95) * .5)
w.to_mesh(waist.data); w.free(); weigh(waist)
weigh(shell, high); collar_w = lambda co, w: {'Spine2': 1 - .35 * max(0, min(1, (co.z - 1.45) / .06)), 'Neck': .35 * max(0, min(1, (co.z - 1.45) / .06)) + 1e-4}
weigh(collar, collar_w)
for o in (arm2, slim): bpy.data.objects.remove(o)

# Buttons down the front.
bvh_j = BVHTree.FromObject(shell, bpy.context.evaluated_depsgraph_get())
bm = bmesh.new()
for z in np.linspace(1.03, 1.41, 6):
    hit = bvh_j.ray_cast(Vector((.012, -1, z)), Vector((0, 1, 0)))
    bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=8, radius=.0065, matrix=Matrix.Translation(hit[0] + hit[1] * .001) @ hit[1].to_track_quat('Z', 'Y').to_matrix().to_4x4() @ Matrix.Diagonal((1, 1, .55, 1)))
for f in bm.faces: f.smooth = True
me = bpy.data.meshes.new('buttons'); bm.to_mesh(me); bm.free(); buttons = bpy.data.objects.new('buttons', me); scene.collection.objects.link(buttons); weigh(buttons)

# ---- hair (hair.py) ----
hair = grow_long(head, [shell, collar], tied=True)

# ---- materials, binding, export ----
sets = [(head, material('skin', map='face.png', normal='face_normal.png', rough=.5)), (hands, material('hands', map='hands.png', normal='hands_normal.png', rough=.5)),
        (legs, material('trousers', map='legs.png', normal='body_normal.png', rough=.6)), (waist, None), (lashes, material('lashes', map='lashes.png', alpha=True, rough=.8)),
        (hair, material('hair', map='hair.png', alpha=True, rough=.4)), (buttons, material('buttons', rough=.25))]
eyem, brocade = material('eyes', map='eye.png', rough=.1), material('brocade', map='brocade.png', normal='brocade_normal.png', orm='brocade_orm.png')
sets += [(o, eyem) for o in eyes] + [(shell, brocade), (collar, brocade)]
sets = [(o, m or next(x for y, x in sets if y is legs)) for o, m in sets]
for o, m in sets:
    o.data.materials.clear(); o.data.materials.append(m)
    for p in o.data.polygons: p.material_index = 0; p.use_smooth = True
    while len(o.data.uv_layers) > 1: o.data.uv_layers.remove(o.data.uv_layers[-1])
    if o is not hair:
        for a in list(o.data.color_attributes): o.data.color_attributes.remove(a)
    if o in (head, hands, legs, lashes): finish_weights(o)
    o.parent = arm; o.modifiers.new('Armature', 'ARMATURE').object = arm
bpy.data.objects.remove(base)
print({o.name: (len(o.data.vertices), len(o.data.shape_keys.key_blocks) if o.data.shape_keys else 0) for o, _ in sets})
z = np.array([v.co for v in head.data.vertices]); print('nose', z[np.argmin(z[:, 1])], 'top', z[:, 2].max())
select(arm, *[o for o, _ in sets])
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_morph=True, export_morph_normal=False, export_tangents=False, export_try_sparse_sk=True, export_animations=False, export_skins=True, export_def_bones=False, export_image_format='AUTO', export_influence_nb=4, export_vertex_color='ACTIVE')
