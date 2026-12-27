"""Turns "HORSE [DRAFT HORSE]" by BlueMesh (Sketchfab, CC BY 4.0) into the horses of the adventure world.

    pip install bpy numpy pillow scipy
    curl -L -o /tmp/horse.glb https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/<folder>/725065392aad4b04b7a172f8cd965497.glb
    python adventure/horse.py /tmp/horse.glb web/adventure

Writes horse.json (shape, bones, and the mane, tail and feathers as ribbons), horse-phone.json (the same with fewer triangles), coat.webp, coat-normal.webp and strands.webp.
Metres: x to its left, y up, z the way it faces, hooves on 0, the middle between front and hind hooves on z = 0.
"""
import base64, io, json, sys
from pathlib import Path
import bpy, numpy as np
from PIL import Image, ImageFilter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

SRC, OUT = sys.argv[1], Path(sys.argv[2]); OUT.mkdir(parents=True, exist_ok=True); SIZE = 0.79
# Its bones, by our names: [bone in the file, ours, the one it hangs from]. The rest are folded into the nearest of these above them.
BONES = [('Armature_rootJoint', 'root', None), ('Bone.005', 'back1', 'root'), ('Bone.006', 'back2', 'back1'), ('Bone.007', 'back3', 'back2'), ('Bone.008', 'croup', 'back3'),
  ('Bone', 'neck1', 'root'), ('Bone.001', 'neck2', 'neck1'), ('Bone.002', 'neck3', 'neck2'), ('Bone.003', 'neck4', 'neck3'), ('Bone.004', 'neck5', 'neck4'), ('Bone.014', 'head', 'neck5'), ('Bone.021', 'jaw', 'head'),
  ('Bone.053', 'earR', 'head'), ('Bone.054', 'earL', 'head'),
  ('Bone.042', 'bladeL', 'root'), ('Bone.044', 'foreL', 'bladeL'), ('Bone.046', 'shinL', 'foreL'), ('Bone.048', 'hoofL', 'shinL'), ('Bone.041', 'bladeR', 'root'), ('Bone.043', 'foreR', 'bladeR'), ('Bone.045', 'shinR', 'foreR'), ('Bone.047', 'hoofR', 'shinR'),
  ('Bone.034', 'thighL', 'croup'), ('Bone.036', 'gaskinL', 'thighL'), ('Bone.038', 'hockL', 'gaskinL'), ('Bone.040', 'heelL', 'hockL'), ('Bone.033', 'thighR', 'croup'), ('Bone.035', 'gaskinR', 'thighR'), ('Bone.037', 'hockR', 'gaskinR'), ('Bone.039', 'heelR', 'hockR')]
TAIL = 6

bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=SRC); S = bpy.context.scene
arm = next(o for o in S.objects if o.type == 'ARMATURE'); body = next(o for o in S.objects if o.type == 'MESH' and o.name.startswith('BASE'))
full = lambda n: next(b.name for b in arm.pose.bones if b.name in (n, n + '_Armature'))
raw = np.array([body.matrix_world @ v.co for v in body.data.vertices]); feet = np.array([(arm.matrix_world @ arm.pose.bones[full(b)].head)[1] for b in ('Bone.047', 'Bone.039')]); low = raw[:, 2].min(); mid = feet.mean()
app = lambda p: np.stack([-p[..., 0], p[..., 2] - low, p[..., 1] - mid], -1) * SIZE  # their y forward, z up becomes z forward, y up
at = {ours: app(np.array(arm.matrix_world @ arm.pose.bones[full(b)].head)) for b, ours, _ in BONES}
for n in at:
    if n[-1] not in 'LR': at[n][0] = 0
for n in list(at):  # both sides the same
    if n[-1] == 'L': r = n[:-1] + 'R'; m = (at[n] + at[r] * [-1, 1, 1]) / 2; at[n], at[r] = m, m * [-1, 1, 1]
names = [b[1] for b in BONES] + [f'tail{i + 1}' for i in range(TAIL)]; parent = {b[1]: b[2] for b in BONES}
for i in range(TAIL): parent[f'tail{i + 1}'] = f'tail{i}' if i else 'croup'
mine = {full(b): ours for b, ours, _ in BONES}
def home(b):
    while b and b.name not in mine: b = b.parent
    return mine[b.name] if b else 'root'
I = {n: i for i, n in enumerate(names)}

def weights(o):
    group = [I[home(arm.pose.bones[g.name])] if g.name in arm.pose.bones else 0 for g in o.vertex_groups]; w = np.zeros((len(o.data.vertices), len(names)), np.float32)
    for i, v in enumerate(o.data.vertices):
        for g in v.groups: w[i, group[g.group]] += g.weight
    return w

# ---- the hair: 5,300 strands of five points each become fewer, wider ribbons ----
V, F, n = [], [], 0
for o in S.objects:
    if o.type == 'MESH' and o.name.startswith('Mesh_0'):
        v = np.array([o.matrix_world @ x.co for x in o.data.vertices]); V.append(v); F.append(np.array([list(p.vertices) for p in o.data.polygons]) + n); n += len(v)
V, F = np.concatenate(V), np.concatenate(F); _, inv = np.unique(np.round(V * 20000).astype(int), axis=0, return_inverse=True); inv = inv.ravel(); m = inv.max() + 1
k, l = connected_components(coo_matrix((np.ones(len(F) * 2), (np.r_[inv[F[:, 0]], inv[F[:, 1]]], np.r_[inv[F[:, 1]], inv[F[:, 2]]])), shape=(m, m)), directed=False)
P = np.zeros((m, 3)); P[inv] = V; P = app(P); tree = cKDTree(app(raw)); strands = {'tail': [], 'mane': [], 'feather': []}
for s in np.split(np.argsort(l, kind='stable'), np.cumsum(np.bincount(l))[:-1]):
    p = P[s]
    if len(p) != 20: continue
    p = p.reshape(5, 4, 3).mean(1) if np.linalg.norm(np.ptp(p[:4], 0)) < .02 else None
    if p is None: continue
    if tree.query(p[0])[0] > tree.query(p[-1])[0]: p = p[::-1]
    kind = 'tail' if p[:, 2].mean() < -.7 and p[:, 1].mean() > .5 else 'mane' if p[:, 1].mean() > .95 else 'feather'; strands[kind].append(p)
print({k: len(v) for k, v in strands.items()})
root = np.array([s[0] for s in strands['tail']]).mean(0); tip = np.array([s[-1] for s in strands['tail']]).mean(0); line = np.array(strands['tail']).mean(0)
arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]; joints = np.array([[np.interp(t, arc / arc[-1], line[:, k]) for k in range(3)] for t in np.linspace(0, .85, TAIL)]); joints[:, 0] = 0
for i in range(TAIL): at[f'tail{i + 1}'] = joints[i]

def ribbons(per):
    rng = np.random.default_rng(3); pos, nor, uv, sk, wt, tri, tone = [], [], [], [], [], [], []
    skin_w = weights(body); skin_at = app(raw)
    for kind, (count, wide) in per.items():
        S_ = strands[kind]; pick = rng.permutation(len(S_))[:count]
        for i in pick:
            p = S_[i]; long = np.linalg.norm(np.diff(p, axis=0), axis=1).sum()
            if long < .03: continue
            out = p.mean(0) - (np.array([0, p.mean(0)[1], p.mean(0)[2]]) if kind == 'mane' else np.array([np.sign(p[0][0]) * .16, p.mean(0)[1], .47 if p[0][2] > 0 else -.62]) if kind == 'feather' else np.array([0, p.mean(0)[1], line[:, 2].mean() + .05])); out[1] = 0
            out = out / (np.linalg.norm(out) + 1e-6) + rng.normal(0, .35, 3); b = len(pos); col = rng.integers(0, 4); shade = rng.uniform(.7, 1.25)
            near = tree.query(p[0])[1]; w0 = skin_w[near]
            for j in range(5):
                d = p[min(j + 1, 4)] - p[max(j - 1, 0)]; d /= np.linalg.norm(d) + 1e-9; side = np.cross(d, out); side /= np.linalg.norm(side) + 1e-9; nn = np.cross(side, d); t = j / 4; r = wide * (.75 + .5 * t - .75 * t ** 4) * min(1, long / .12)
                if kind == 'tail': f = np.clip(t * 1.0 * (TAIL - .5), 0, TAIL - 1); a = int(f); q = [(I[f'tail{a + 1}'], 1 - f + a), (I[f'tail{min(TAIL, a + 2)}'], f - a)]
                else: top = np.argsort(-w0)[:2]; s = w0[top].sum() or 1; q = [(int(x), float(w0[x] / s)) for x in top]
                for s_ in (-1, 1):
                    pos.append(p[j] + side * r * s_); nor.append(nn); uv.append(((col + (s_ + 1) / 2) / 4, t)); sk.append([q[0][0], q[1][0]]); wt.append([q[0][1], q[1][1]]); tone.append((shade, {'tail': 1, 'mane': .55, 'feather': .15}[kind] * t * t))
                if j: c = b + j * 2; tri += [(c - 2, c - 1, c + 1), (c - 2, c + 1, c)]
    return [np.array(a) for a in (pos, nor, uv, sk, wt, tri, tone)]

b64 = lambda a: base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()
def pack(pos, nor, uv, joint, weight, tri, tone=None):
    lo, size = pos.min(0), np.ptp(pos, 0); w = np.round(np.clip(weight, 0, 1) * 255).astype(int); w[:, 0] += 255 - w.sum(1); nn = nor / (np.linalg.norm(nor, axis=1, keepdims=True) + 1e-9)
    d = {'lo': lo.round(5).tolist(), 'size': size.round(5).tolist(), 'position': b64(np.round((pos - lo) / size * 65535).astype('<u2')), 'normal': b64(np.c_[np.round(nn * 127), np.zeros(len(nn))].astype('i1')), 'uv': b64(np.round(np.clip(uv, 0, 1) * 65535).astype('<u2')), 'joint': b64(joint.astype('u1')), 'weight': b64(w.astype('u1')), 'index': b64(tri.astype('<u4').ravel())}
    if tone is not None: d['tone'] = b64(np.clip(tone * 127, 0, 255).astype('u1'))
    return d

def skin(ratio):
    o = body.copy(); o.data = body.data.copy(); S.collection.objects.link(o); o.modifiers.clear(); bpy.context.view_layer.objects.active = o
    # A stallion's underside is smoothed away: it is no part of this story.
    v = np.array([body.matrix_world @ x.co for x in o.data.vertices]); a = app(v); under = (a[:, 1] < .98) & (abs(a[:, 0]) < .12) & (a[:, 2] < .02) & (a[:, 2] > -.62) & (a[:, 1] > .60)
    g = o.vertex_groups.new(name='smooth'); g.add(np.where(under)[0].tolist(), 1, 'REPLACE'); m = o.modifiers.new('s', 'SMOOTH'); m.vertex_group = 'smooth'; m.iterations = 60; m.factor = .6; bpy.ops.object.modifier_apply(modifier='s'); o.vertex_groups.remove(o.vertex_groups['smooth'])
    if ratio < 1: m = o.modifiers.new('d', 'DECIMATE'); m.ratio = ratio; bpy.ops.object.modifier_apply(modifier='d')
    me = o.data; me.calc_loop_triangles(); L = np.array([t.loops[:] for t in me.loop_triangles]); vi = np.array([x.vertex_index for x in me.loops]); u = np.array([x.uv[:] for x in me.uv_layers[0].data]); no = np.array([(body.matrix_world.to_3x3() @ x.vector) for x in me.corner_normals])
    p = app(np.array([body.matrix_world @ x.co for x in me.vertices])); w = weights(o); no = np.stack([-no[:, 0], no[:, 2], no[:, 1]], -1)
    key = np.c_[vi, np.round(u * 8192), np.round(no / np.linalg.norm(no, axis=1, keepdims=True) * 12)].astype(int); _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True); back = back.ravel(); v = vi[first]
    best = np.argsort(-w, 1)[:, :4]; ww = np.take_along_axis(w, best, 1); ww /= ww.sum(1, keepdims=True); uvs = u[first] % 1.0001; uvs[:, 1] = 1 - uvs[:, 1]
    print('body', len(first), 'corners', len(L), 'triangles'); bpy.data.objects.remove(o); return pack(p[v], no[first], uvs, best[v], ww[v], back[L])


# ---- its eyes: where the holes in the head are ----
from mathutils import Vector
from mathutils.bvhtree import BVHTree
P0 = app(raw); W0 = weights(body); quads = [tuple(p.vertices) for p in body.data.polygons]; seen = {}
for q in quads:
    for a, b in zip(q, q[1:] + q[:1]): k = (min(a, b), max(a, b)); seen[k] = seen.get(k, 0) + 1
rim = np.array(sorted({v for k, c in seen.items() if c == 1 for v in k if abs(P0[v][1] - 1.72) < .045 and abs(P0[v][2] - 1.375) < .05 and abs(P0[v][0]) > .04})); eye_at = [np.abs(P0[rim]).mean(0) * [s, 1, 1] for s in (1, -1)]; print('eyes', eye_at[0], len(rim), np.ptp(np.abs(P0[rim]), 0))

# ---- blanket, saddle and bridle, fitted to its skin ----
skin_tree = BVHTree.FromPolygons([Vector(p) for p in P0], quads); vert_tree = cKDTree(P0)
class Tack:
    def __init__(self): self.p, self.c, self.f, self.k = [], [], [], []
    def grid(self, rows, colour, near=None, closed=False):
        n, m = len(self.p), len(rows[0])
        for r in rows:
            for q in r: self.p.append(np.array(q, float)); self.c.append(colour); self.k.append(near)
        for i in range(len(rows) - 1):
            for j in range(m - (0 if closed else 1)): a, b = n + i * m + j, n + i * m + (j + 1) % m; self.f += [(a, b, b + m), (a, b + m, a + m)]
    def tube(self, pts, r, colour, near=None, sides=8, flat=1.):
        pts = [np.array(p, float) for p in pts]; rows = []
        for i, p in enumerate(pts):
            d = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]; d /= np.linalg.norm(d) + 1e-9; u = np.cross(d, [0, 1, 0] if abs(d[1]) < .9 else [1, 0, 0]); u /= np.linalg.norm(u); v = np.cross(d, u); rows.append([p + (u * np.cos(a) * flat + v * np.sin(a)) * r for a in np.arange(sides) / sides * 2 * np.pi])
        self.grid(rows, colour, near, True)
T_ = Tack(); LEATHER, DARK, IRON, CLOTH, TRIM = (.23, .095, .04), (.10, .045, .022), (.62, .60, .56), (.99, .0, .0), (.72, .52, .22)  # CLOTH is recoloured for each horse
def across(z, w, out):  # a point on the barrel at z, w metres from the spine over its side
    a = w / .42; o = Vector((0, 1.05, z)); d = Vector((np.sin(a), np.cos(a), 0)); hit = skin_tree.ray_cast(o + d * 1.2, -d)[0]; return np.array(hit) + np.array(d) * out
def sheet(z0, z1, wide, out, colour, nz=12, nw=28, thick=.012, shape=lambda t, w: (0, 0)):
    zs = np.linspace(z0, z1, nz); ws = np.linspace(-wide, wide, nw); top = [[across(z + shape(k / (nz - 1), w)[0], w, out + shape(k / (nz - 1), w)[1]) for w in ws] for k, z in enumerate(zs)]; low = [[p - (p - np.array([0, 1.05, p[2]])) / np.linalg.norm(p - np.array([0, 1.05, p[2]])) * thick for p in r] for r in top]
    T_.grid(top, colour); edge = lambda a, b: T_.grid([a, b], colour); edge(low[0], top[0]); edge(top[-1], low[-1]); edge([r[0] for r in top], [r[0] for r in low]); edge([r[-1] for r in low], [r[-1] for r in top])
sheet(-.20, .56, .64, .016, CLOTH, 16, 34); [T_.tube([across(z, w, .018) for w in np.linspace(-.64, .64, 34)], .009, TRIM) for z in (-.195, .555)]; [T_.tube([across(z, s * .635, .018) for z in np.linspace(-.195, .555, 16)], .009, TRIM) for s in (-1, 1)]
# The seat dips between a raised front and a higher back, and thins toward the flaps.
def seat(t, w): r = abs(w) / .40; rise = .030 + .085 * np.exp(-((t - 1) / .16) ** 2) + .100 * np.exp(-(t / .20) ** 2); return 0, max(.020, rise * max(0, 1 - r ** 1.6) + .024)
sheet(-.10, .44, .36, 0, LEATHER, 26, 30, .03, seat); sheet(.10, .44, .58, .030, LEATHER, 12, 34, .012); T_.tube([across(.30, w, .046) for w in np.linspace(-.70, .70, 40)], .020, DARK, flat=1.)
T_.tube([across(.44 - .0, w, seat(1, w)[1] + .004) for w in np.linspace(-.20, .20, 16)], .016, DARK); T_.tube([across(-.10, w, seat(0, w)[1] + .004) for w in np.linspace(-.24, .24, 16)], .016, DARK)
under = [(x, y, .30) for x, y in ((.302, .93), (.24, .83), (.12, .775), (0, .768), (-.12, .775), (-.24, .83), (-.302, .93))]; T_.tube([np.array(skin_tree.find_nearest(Vector(q))[0]) + np.array([q[0], q[1] - 1.05, 0]) / np.hypot(q[0], q[1] - 1.05) * .012 for q in under], .020, DARK)
stirrup = np.array([.375, .74, .20])
for s in (-1, 1):
    top = across(.24, s * .30, .045); foot = stirrup * [s, 1, 1]; mid_ = np.array([s * .372, 1.0, .22]); T_.tube([top, mid_ + [s * .012, .1, 0], mid_, foot + [0, .15, 0]], .013, DARK, 'back2')
    T_.tube([foot + [0, .15 * np.sin(a) if a < np.pi else 0, 0] + np.array([0, 0, 0]) + np.array([.058 * np.cos(a) * 1, 0, 0]) for a in np.linspace(0, np.pi, 11)], .007, IRON, 'back2', 6); T_.grid([[foot + [-.06, .0, -.022], foot + [.06, .0, -.022]], [foot + [-.06, .0, .022], foot + [.06, .0, .022]]], IRON, 'back2'); T_.grid([[foot + [.06, -.01, -.022], foot + [-.06, -.01, -.022]], [foot + [.06, -.01, .022], foot + [-.06, -.01, .022]]], IRON, 'back2')
def ring(mid, e1, e2, a0, a1, r, n=30, out=.007):  # a strap round the head: rays come in from outside, in the plane of e1 and e2
    mid, e1, e2 = (np.array(v, float) for v in (mid, e1, e2)); pts = []
    for a in np.linspace(a0, a1, n):
        d = e1 * np.cos(a) + e2 * np.sin(a); h = skin_tree.ray_cast(Vector(mid + d * .5), Vector(-d))[0]
        if h: pts.append(np.array(h) + d * out)
    T_.tube(pts, r, DARK, 'head'); return pts
X_, U_, N_ = (1, 0, 0), (0, .80, .60), (0, -.60, .80)  # across the face, out of its brow, and down along its nose
TAU = 2 * np.pi; poll, bit = np.array([0, 1.80, 1.215]), np.array([.066, 1.435, 1.478]); ring((0, 1.55, 1.44), X_, U_, 0, TAU, .0095); ring((0, 1.70, 1.27), X_, (0, .5, .85), .0, np.pi, .0095)
cheek = [np.array(skin_tree.find_nearest(Vector((s * a[0], a[1], a[2])))[0]) + [s * .008, 0, 0] for s in (1,) for a in ((.09, 1.83, 1.21), (.105, 1.74, 1.25), (.11, 1.64, 1.33), (.09, 1.55, 1.41), (.066, 1.45, 1.475))]
for s in (1, -1): T_.tube([p * [s, 1, 1] for p in cheek], .0095, DARK, 'head'); T_.tube([(p * [s, 1, 1]) for p in [cheek[-1] + [.008, .035 * np.sin(a), .035 * np.cos(a)] for a in np.linspace(0, TAU, 15)]], .005, IRON, 'head', 6)
ring((0, 1.76, 1.19), X_, (0, .96, -.28), .25, np.pi - .25, .0095)
def tack():
    p, f = np.array(T_.p), np.array(T_.f); a, b, c = p[f[:, 0]], p[f[:, 1]], p[f[:, 2]]; fn = np.cross(b - a, c - a); n = np.zeros_like(p); [np.add.at(n, f[:, i], fn) for i in range(3)]; core = np.where((p[:, 2] > .95)[:, None], np.c_[0 * p[:, 0], p[:, 1], p[:, 2]], np.c_[0 * p[:, 0], np.full(len(p), 1.1), p[:, 2]])
    w = np.zeros((len(p), len(names))); near = vert_tree.query(p)[1]; w[:] = W0[near]; low = p[:, 2] < .7; neck = [I[n] for n in names if n.startswith('neck')]; w[np.ix_(low, [I['back1']])] += w[np.ix_(low, neck)].sum(1, keepdims=True); w[np.ix_(low, neck)] = 0  # the saddle stays put when the neck goes down
    for i, k in enumerate(T_.k):
        if k: w[i] = 0; w[i, I[k]] = 1
    best = np.argsort(-w, 1)[:, :4]; ww = np.take_along_axis(w, best, 1); ww /= ww.sum(1, keepdims=True); d = pack(p, n, np.zeros((len(p), 2)), best, ww, f); d['colour'] = b64(np.round(np.c_[np.array(T_.c), np.ones(len(p))] * 255).astype('u1')); return d
gear = tack(); print('tack', len(T_.p), 'corners', len(T_.f), 'triangles')
bones = [{'name': n, 'parent': I[parent[n]] if parent[n] else -1, 'at': at[n].round(5).tolist()} for n in names]
for name, ratio, per in (('horse', 1, {'mane': (1500, .015), 'tail': (800, .017), 'feather': (420, .009)}), ('horse-phone', .38, {'mane': (420, .024), 'tail': (220, .030), 'feather': (120, .014)})):
    d = {'bones': bones, 'body': skin(ratio), 'hair': pack(*ribbons(per)), 'eye': {'r': .027, 'at': eye_at[0].round(4).tolist()}, 'tack': gear, 'bit': cheek[-1].round(4).tolist(), 'stirrup': stirrup.tolist()}; json.dump(d, open(OUT / f'{name}.json', 'w'), separators=(',', ':')); print(name, (OUT / f'{name}.json').stat().st_size // 1024, 'KB')

# ---- pictures ----
import struct
g = open(SRC, 'rb').read(); n = struct.unpack('<I', g[12:16])[0]; j = json.loads(g[20:20 + n]); start = 20 + n + 8
def picture(i): v = j['bufferViews'][j['images'][j['textures'][i]['source']]['bufferView']]; o = start + v.get('byteOffset', 0); return Image.open(io.BytesIO(g[o:o + v['byteLength']])).convert('RGB')
m = next(x for x in j['materials'] if x['name'] == 'BASE_BODY'); c, nm = picture(m['pbrMetallicRoughness']['baseColorTexture']['index']), picture(m['normalTexture']['index']); print(c.size)
c.save(OUT / 'coat.webp', quality=84); nm.save(OUT / 'coat-normal.webp', quality=84)
rng = np.random.default_rng(1); W, H = 512, 256; a = np.zeros((H, W), np.float32); y = np.arange(H) / H
for i in range(4 * 70):
    col = i % 4; x0 = rng.uniform(6, 122); bend = rng.uniform(-14, 14); end = rng.uniform(.6, 1.08); r = rng.uniform(.9, 1.9); x = col * 128 + np.clip(x0 + bend * y ** 1.5 + 2 * np.sin(y * rng.uniform(3, 9) + i), 4, 124)
    for yy in range(H):
        if y[yy] > end: break
        q = np.arange(max(0, int(x[yy]) - 3), min(W, int(x[yy]) + 4)); a[yy, q] = np.maximum(a[yy, q], np.clip(1.2 - abs(q - x[yy]) / r, 0, 1) * (.62 + .38 * ((i * 7) % 11) / 10) * min(1, (end - y[yy]) * 6))
Image.fromarray((np.clip(a, 0, 1) * 255).astype('u1')).convert('RGB').save(OUT / 'strands.webp', quality=88)
for f in sorted(OUT.glob('*')): print(f.name, f.stat().st_size // 1024, 'KB')
