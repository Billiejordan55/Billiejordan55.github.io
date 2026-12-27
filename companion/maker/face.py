# Builds the face that people shape in the character creator (web/maker/face.json) from the ICT Face Model Light (MIT):
# one head, a handful of faces to start from, a field of small movements for every slider, and the expressions.
#   pip install bpy numpy scipy pillow
#   python maker/face.py <ICT-FaceKit checkout> web/character.json web/maker
# Every shape is a mix of real light-stage scans, so noses, lids and lips stay believable wherever the sliders stand, and none of them is one real person.
import base64, glob, json, os, sys, zlib
import bpy  # brings mathutils
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.spatial import cKDTree

ICT, BODY, OUT = sys.argv[1:4]; HERE = os.path.dirname(os.path.abspath(__file__)); os.makedirs(OUT, exist_ok=True)
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
SCALE, EYES = .0102, (0, 1.6127, .0296)  # centimetres to the page's metres, and where the middle of the eyes goes

# ---- reading ----
def obj(path, full=False):
    v, vt, f = [], [], []
    for l in open(path):
        if l.startswith('v '): v.append(l.split()[1:4])
        elif full and l.startswith('vt '): vt.append(l.split()[1:3])
        elif full and l.startswith('f '): f.append([tuple(int(q) - 1 for q in p.split('/')[:2]) for p in l.split()[1:]])
    return (np.array(v, float), np.array(vt, float), f) if full else np.array(v, float)
D = f'{ICT}/FaceXModel/'; V, VT, F = obj(D + 'generic_neutral_mesh.obj', True)
ID = np.array([obj(f'{D}identity{i:03d}.obj') - V for i in range(100)]) * SCALE
EX = {os.path.basename(f)[:-4]: (obj(f) - V) * SCALE for f in sorted(glob.glob(D + '*.obj')) if 'identity' not in f and 'neutral' not in f and 'Pupil' not in f}
WOMEN = np.load(f'{HERE}/women.npy')  # the mix of scans nearest to an average of sixteen women, see women.py
LM = [1225,1888,1052,367,1719,1722,2199,1447,966,3661,4390,3927,3924,2608,3272,4088,3443,268,493,1914,2044,1401,3615,4240,4114,2734,2509,978,4527,4942,4857,1140,2075,1147,4269,3360,1507,1542,1537,1528,1518,1511,3742,3751,3756,3721,3725,3732,5708,5695,2081,0,4275,6200,6213,6346,6461,5518,5957,5841,5702,5711,5533,6216,6207,6470,5517,5966]
EYEBALL = {'Left': slice(21451, 22221), 'Right': slice(23021, 23791)}

def ball(P):  # the sphere through an eyeball's white: its middle and size
    s = np.linalg.lstsq(np.c_[2 * P, np.ones(len(P))], (P ** 2).sum(1), rcond=None)[0]; return s[:3], float(np.sqrt(s[3] + s[:3] @ s[:3]))
shape = lambda x: V * SCALE + np.tensordot(x, ID, 1)
base = shape(WOMEN); MORE = {'chinLength': .70, 'cheeks': -.75, 'cheekbones': .55, 'eyeSize': -.42, 'noseLength': .35, 'faceWidth': -.60, 'noseWidth': -.4, 'mouthCorners': .5}  # and a little further from a child's proportions: longer below the nose, leaner cheeks, smaller eyes
shift = np.array(EYES) - (base[EYEBALL['Left']].mean(0) + base[EYEBALL['Right']].mean(0)) / 2; base = base + shift
x, y, z = base.T; ax = np.abs(x)

# ---- where the sliders may reach ----
# The scalp, the ears' roots and the neck never move, so that hair, clothes and jewellery fit every face.
face = smooth(-.045, .005, z + .35 * (1.60 - y).clip(0)) * smooth(1.690, 1.655, y) * smooth(1.478, 1.500, y)
spot = lambda px, py, pz, rx, ry, rz: np.exp(-((ax - px) / rx) ** 2 - ((y - py) / ry) ** 2 - ((z - pz) / rz) ** 2)
L = lambda i: base[LM[i]]
eyeC, noseC, mouthC = base[EYEBALL['Left']].mean(0), L(30), (L(48) + L(54)) / 2
inner = np.zeros(len(base)); inner[11248:] = 1
eyeparts = np.zeros(len(base)); eyeparts[13294:14062] = eyeparts[21451:] = 1; mouthparts = np.zeros(len(base)); mouthparts[11248:13294] = mouthparts[14062:21451] = 1
eyes = np.maximum(smooth(1.9, 1.0, np.sqrt(((ax - eyeC[0]) / .019) ** 2 + ((y - eyeC[1]) / .013) ** 2 + ((z - eyeC[2] - .008) / .03) ** 2)), eyeparts) * (1 - mouthparts)
nose = smooth(1.9, 1.0, np.sqrt((ax / .015) ** 2 + ((y - noseC[1] - .010) / .021) ** 2 + ((z - noseC[2]) / .035) ** 2)) * (1 - inner)
mouth = np.maximum(smooth(2.0, 1.0, np.sqrt((ax / .025) ** 2 + ((y - mouthC[1]) / .012) ** 2 + ((z - mouthC[2]) / .035) ** 2)) * (1 - inner), mouthparts * .0)
jaw = smooth(1.590, 1.555, y) * face; cheek = spot(.050, 1.578, .035, .026, .024, .05) * face; high = spot(.057, 1.592, .030, .022, .014, .05) * face
brow = smooth(1.612, 1.622, y) * smooth(1.665, 1.640, y) * smooth(-.01, .02, z)
wide = face * (1 - .5 * nose)
whole = np.maximum(face, inner)

# ---- what each slider changes ----
def row(*parts):  # a measurement: a weighted sum of landmark coordinates
    r = np.zeros((len(base), 3))
    for w, i, a in parts: r[LM[i], a] += w
    return r.ravel()
near = lambda p: int(np.argmin(((base[:9409] - p) ** 2).sum(1)))
def rowv(*parts):
    r = np.zeros((len(base), 3))
    for w, i, a in parts: r[i, a] += w
    return r.ravel()
cl, cr = near((.050, 1.575, .045)), near((-.050, 1.575, .045)); bl, br = near((.058, 1.594, .030)), near((-.058, 1.594, .030)); sl, sr = near((.055, 1.535, .0)), near((-.055, 1.535, .0))
MEASURE = {
    'faceWidth': row((1, 14, 0), (-1, 2, 0)), 'jawWidth': row((1, 12, 0), (-1, 4, 0)), 'chinWidth': row((1, 10, 0), (-1, 6, 0)), 'chinLength': row((1, 57, 1), (-1, 8, 1)), 'chinForward': row((1, 8, 2)),
    'cheeks': rowv((1, cl, 0), (-1, cr, 0), (.7, cl, 2), (.7, cr, 2)), 'cheekbones': rowv((1, bl, 0), (-1, br, 0), (.5, bl, 2), (.5, br, 2)),
'eyeTilt': row((1, 36, 1), (-1, 39, 1), (1, 45, 1), (-1, 42, 1)), 'eyeSpacing': row((1, 42, 0), (-1, 39, 0), (1, 45, 0), (-1, 36, 0)), 'eyeHeight': row((.25, 36, 1), (.25, 39, 1), (.25, 42, 1), (.25, 45, 1)), 'lids': row((1, 19, 1), (1, 24, 1), (-1, 37, 1), (-1, 44, 1)),
    'noseWidth': row((1, 35, 0), (-1, 31, 0)), 'noseLength': row((1, 27, 1), (-1, 33, 1)), 'noseBridge': row((1, 28, 2), (1, 27, 2), (-1, 39, 2), (-1, 42, 2)), 'noseTip': row((1, 30, 1), (-1, 33, 1)), 'noseForward': row((1, 30, 2), (-.5, 31, 2), (-.5, 35, 2)),
    'mouthWidth': row((1, 54, 0), (-1, 48, 0)), 'upperLip': row((1, 51, 1), (-1, 62, 1)), 'lowerLip': row((1, 66, 1), (-1, 57, 1)), 'mouthHeight': row((1, 62, 1), (1, 66, 1), (-2, 33, 1)), 'mouthCorners': row((1, 48, 1), (1, 54, 1), (-1, 62, 1), (-1, 66, 1)),
}
MEASURE['eyeSize'] = row(  # taller and wider
    (.5, 37, 1), (.5, 38, 1), (-.5, 40, 1), (-.5, 41, 1), (.5, 43, 1), (.5, 44, 1), (-.5, 46, 1), (-.5, 47, 1), (-.35, 36, 0), (.35, 39, 0), (-.35, 42, 0), (.35, 45, 0))
REACH = {'faceWidth': wide * (1 - jaw * .4), 'jawWidth': jaw, 'chinWidth': jaw * smooth(1.548, 1.530, y), 'chinLength': jaw * smooth(1.560, 1.538, y), 'chinForward': jaw * smooth(1.548, 1.530, y), 'cheeks': cheek, 'cheekbones': high,
         'eyeSize': eyes, 'eyeTilt': eyes, 'eyeSpacing': eyes, 'eyeHeight': eyes, 'lids': np.maximum(brow, eyes * .6) * (1 - eyeparts), 'noseWidth': nose, 'noseLength': nose, 'noseBridge': nose, 'noseTip': nose, 'noseForward': nose,
         'mouthWidth': mouth, 'upperLip': mouth, 'lowerLip': mouth, 'mouthHeight': mouth, 'mouthCorners': mouth}
names = list(MEASURE); J = np.array([MEASURE[n] for n in names]) @ ID.reshape(100, -1).T; spread = np.linalg.norm(J, axis=1)  # how much each measurement differs from person to person
Jn = J / spread[:, None]
SLIDERS = {}
for k, n in enumerate(names):
    # The likeliest change of face that moves this one measurement by a person's worth and leaves the others mostly alone.
    want = np.zeros(len(names)); want[k] = 1; mix = Jn.T @ np.linalg.solve(Jn @ Jn.T + .15 * np.eye(len(names)), want)
    SLIDERS[n] = np.tensordot(mix, ID, 1) * REACH[n][:, None]

# Both halves alike: pair every vertex with the one across the middle.
half = V * [-1, 1, 1]; pair = cKDTree(V).query(half)[1]
sym = lambda d: (d + d[pair] * [-1, 1, 1]) / 2
SLIDERS = {n: sym(d) for n, d in SLIDERS.items()}; base = sym(base) + sum(SLIDERS[n] * k for n, k in MORE.items())

# How far the sliders go, in person's worths. Adult proportions hold at every end, see test/maker.test.js.
RANGE = {n: (-2.2, 2.2) for n in names} | {'eyeSize': (-1.8, 1.3), 'chinLength': (-1.0, 2.4), 'cheeks': (-2.2, 1.6), 'noseLength': (-1.4, 2.2), 'eyeHeight': (-1.0, 1.5), 'mouthHeight': (-1.2, 1.6), 'eyeSpacing': (-1.8, 1.5), 'noseTip': (-1.8, 1.6), 'jawWidth': (-2.0, 2.2), 'mouthCorners': (-1.5, 1.5)}

# ---- faces to start from ----
rng = np.random.default_rng(int(os.environ.get('SEED', 5))); STARTS = []
# What makes each of them someone else, in person's worths: found by eye, so that no two could be sisters.
TYPES = [{}, dict(faceWidth=1.0, jawWidth=.9, noseWidth=1.9, upperLip=1.5, lowerLip=1.6, noseBridge=-1.0, cheekbones=.8), dict(faceWidth=-1.1, chinLength=1.0, noseLength=1.1, noseBridge=1.5, upperLip=-.8, noseWidth=-.9, eyeSpacing=-.5),
         dict(cheekbones=1.7, eyeTilt=1.7, noseBridge=-1.4, chinWidth=-.9, lids=.8, noseWidth=.4, eyeSpacing=.6), dict(jawWidth=.9, chinWidth=.7, noseForward=1.4, noseLength=.9, eyeSpacing=-.6, chinForward=.8, mouthWidth=.7), dict(mouthWidth=1.5, cheekbones=1.0, chinWidth=-.8, noseTip=.9, eyeSpacing=.7, upperLip=.4),
         dict(faceWidth=-.6, cheekbones=1.4, noseWidth=1.6, upperLip=1.8, lowerLip=1.8, noseBridge=-.7, chinLength=.9, eyeTilt=.8, mouthWidth=.8), dict(chinForward=-.4, noseForward=.8, noseTip=-.9, lowerLip=1.1, eyeTilt=-1.1, jawWidth=.5, noseBridge=1.0), dict(jawWidth=-.7, chinLength=1.3, cheekbones=1.2, noseWidth=-1.2, upperLip=-.6, noseLength=.7, eyeTilt=.6)]
for i in range(9):
    mix = rng.standard_normal(100) * np.r_[np.full(30, 1.0), np.full(70, .6)] * .75 if i else np.zeros(100); mix[0] *= .45  # the first number is mostly size and sex
    d = sym(np.tensordot(mix, ID, 1)) * whole[:, None] + sum((SLIDERS[n] * k for n, k in TYPES[i].items()), 0 * base)
    # Eyes that stay calm, and cheeks and chins of grown women, whatever the dice say.
    for n, least, most in (('eyeSize', -.7, .25), ('chinLength', -.3, 1.6), ('cheeks', -1.6, .3), ('lids', -.8, .8), ('mouthHeight', -.8, .8), ('noseLength', -.6, 1.6), ('mouthCorners', -.5, .5)):
        m = MEASURE[n]; own = m @ d.ravel() / (m @ SLIDERS[n].ravel()); d = d + SLIDERS[n] * (np.clip(own, least, most) - own)
    STARTS.append(d)

# ---- eyes stay round ----
# Each eyeball is drawn as its own ball that follows its middle; lids, lashes and corners follow it too.
def eyeball(d): return [ball(base[EYEBALL[s]] + d[EYEBALL[s]])[0] - ball(base[EYEBALL[s]])[0] for s in ('Left', 'Right')]

# ---- the neck lies on her body's own neck ----
g = json.load(open(BODY)); buf = base64.b64decode(g['buffers'][0]['uri'].split(',')[1])
def acc(i):
    a, T = g['accessors'][i], {5126: np.float32, 5123: np.uint16, 5121: np.uint8, 5125: np.uint32}; b, t = g['bufferViews'][a['bufferView']], T[a['componentType']]; n = {'VEC4': 4, 'VEC3': 3, 'VEC2': 2, 'SCALAR': 1}[a['type']]
    return np.frombuffer(buf, t, a['count'] * n, b.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n)
node = next(n for n in g['nodes'] if n.get('name') == 'face'); prim = g['meshes'][node['mesh']]['primitives'][0]; at = prim['attributes']
hP, hN, hJ, hW = (acc(at[k]) for k in ('POSITION', 'NORMAL', 'JOINTS_0', 'WEIGHTS_0')); hW = hW.astype(float); hI = acc(prim['indices']).reshape(-1, 3)
if hW.max() > 1.5: hW = hW / hW.max()
BONES = [g['nodes'][j]['name'] for j in g['skins'][node['skin']]['joints']]
low = hI[(hP[hI][:, :, 1] < 1.545).all(1)]; body = BVHTree.FromPolygons([Vector(p) for p in hP.tolist()], [tuple(map(int, t)) for t in low]); SEAM = 1.474
skinV = np.zeros(len(base), bool); skinV[:11248] = True
lay, laid = np.zeros(len(base)), np.zeros((len(base), 3))  # how closely each vertex lies on it, and which way the body faces there
def conform(P):
    was = P; P = P.copy(); w = smooth(1.523, 1.488, P[:, 1] + .30 * np.clip(P[:, 2] + .012, -.2, .06)) * skinV  # under the chin the head keeps its own shape for longer
    for i in np.where(w > 0)[0]:
        q, m = body.find_nearest(Vector(P[i]))[:2]
        if q: lay[i] = w[i]; laid[i] = m; P[i] += (np.array(q) - P[i]) * w[i]
    move = P - was  # smoothed over neighbours, so that the neck stays free of dents
    for _ in range(8): total = np.zeros_like(move); np.add.at(total, EDGES[:, 0], move[EDGES[:, 1]]); np.add.at(total, EDGES[:, 1], move[EDGES[:, 0]]); move += (total / DEGREE[:, None] - move) * (.7 * smooth(.02, .3, w) * smooth(1.0, .8, w))[:, None]
    return was + move
EDGES = np.unique(np.sort(np.array([(q[i][0], q[(i + 1) % len(q)][0]) for q in F[:11144] for i in range(len(q))]), axis=1), axis=0); DEGREE = np.bincount(EDGES.ravel(), minlength=len(base)).clip(1)
base = conform(base); y = base[:, 1]

# ---- pieces ----
def piece(a, b, keep=lambda q: True):
    key, vs, uv, idx = {}, [], [], []
    for q in F[a:b]:
        if not keep([i for i, _ in q]): continue
        c = [key.setdefault(p, len(key)) for p in q]
        idx += [c[0], c[1], c[2]] + ([c[0], c[2], c[3]] if len(c) == 4 else [])
    for i, t in key: vs.append(i); uv.append(VT[t])
    return np.array(vs), np.array(uv), np.array(idx).reshape(-1, 3)
PIECES = {'face': piece(0, 11144, lambda q: y[q].min() > SEAM - .006), 'mouth': piece(11144, 13226), 'sockets': piece(13226, 14034), 'gums': piece(14034, 17006), 'teeth': piece(17006, 21496), 'lashes': piece(25304, 26384, lambda q: abs(base[q][:, 0].mean()) < abs(base[LM[45], 0]) + .0012)}

# Lashes: the layout is replaced by one that runs along the lid and from root (0) to tip (1), the lower ones in the other half of the picture.
vs, uv, idx = PIECES['lashes']; reach = cKDTree(base[:9409]).query(base[vs])[0]; root = np.arange(len(vs))
def find(i):
    while root[i] != i: root[i] = root[root[i]]; i = root[i]
    return i
for a, b, c in idx: root[find(b)] = find(a); root[find(c)] = find(a)
group = np.array([find(i) for i in range(len(vs))]); new = np.zeros((len(vs), 2)); new[:, 0] = np.abs(base[vs, 0]) * 34
for eye in ('Left', 'Right'): k = (vs < 26035) == (eye == 'Left'); new[k, 1] = np.where([base[vs[group == q], 1].mean() < base[EYEBALL[eye]][:, 1].mean() - .001 for q in group[k]], .5, 0)
for q in np.unique(group): k = group == q; new[k, 1] += reach[k] / reach[k].max() * .5
PIECES['lashes'] = (vs, new, idx)

# ---- expressions ----
ARKIT = lambda n: n.replace('_L', 'Left').replace('_R', 'Right')
SHAPES = {ARKIT(n): d for n, d in EX.items() if n[:-2] != 'cheekRaiser'}
SHAPES['browInnerUp'] = SHAPES.pop('browInnerUpLeft') + SHAPES.pop('browInnerUpRight'); SHAPES['cheekPuff'] = SHAPES.pop('cheekPuffLeft') + SHAPES.pop('cheekPuffRight')
# Speech, as mixes of the shapes above. lips.js measures the result and adds whatever is missing between the lips.
MIX = {'viseme_PP': dict(mouthClose=.0, mouthPressLeft=.55, mouthPressRight=.55, mouthRollLower=.25, mouthRollUpper=.25), 'viseme_FF': dict(mouthRollLower=.75, mouthUpperUpLeft=.30, mouthUpperUpRight=.30, jawOpen=.03), 'viseme_TH': dict(jawOpen=.12, mouthUpperUpLeft=.15, mouthUpperUpRight=.15, mouthLowerDownLeft=.25, mouthLowerDownRight=.25),
       'viseme_DD': dict(jawOpen=.10, mouthLowerDownLeft=.30, mouthLowerDownRight=.30, mouthUpperUpLeft=.10, mouthUpperUpRight=.10), 'viseme_kk': dict(jawOpen=.16, mouthLowerDownLeft=.15, mouthLowerDownRight=.15), 'viseme_CH': dict(mouthFunnel=.45, mouthPucker=.20, jawOpen=.05), 'viseme_SS': dict(mouthStretchLeft=.25, mouthStretchRight=.25, mouthLowerDownLeft=.30, mouthLowerDownRight=.30, mouthUpperUpLeft=.12, mouthUpperUpRight=.12, jawOpen=.03),
       'viseme_nn': dict(jawOpen=.09, mouthLowerDownLeft=.22, mouthLowerDownRight=.22), 'viseme_RR': dict(mouthFunnel=.30, jawOpen=.09, mouthPucker=.15), 'viseme_aa': dict(jawOpen=.42, mouthLowerDownLeft=.20, mouthLowerDownRight=.20, mouthUpperUpLeft=.12, mouthUpperUpRight=.12), 'viseme_E': dict(jawOpen=.20, mouthStretchLeft=.30, mouthStretchRight=.30, mouthLowerDownLeft=.25, mouthLowerDownRight=.25),
       'viseme_I': dict(jawOpen=.10, mouthStretchLeft=.38, mouthStretchRight=.38, mouthLowerDownLeft=.25, mouthLowerDownRight=.25, mouthUpperUpLeft=.12, mouthUpperUpRight=.12), 'viseme_O': dict(jawOpen=.28, mouthFunnel=.45, mouthPucker=.25), 'viseme_U': dict(jawOpen=.08, mouthPucker=.65, mouthFunnel=.25)}

# ---- weights: the head follows the head, the neck does what her own neck does ----
tree = cKDTree(hP); dist, idx = tree.query(base[PIECES['face'][0]], k=4); J4 = np.zeros((len(idx), 4), np.uint8); W4 = np.zeros((len(idx), 4), np.uint8); head = BONES.index('Head')
for i, (d, k) in enumerate(zip(dist, idx)):
    s = {}; n = smooth(1.545, 1.505, base[PIECES['face'][0][i], 1] + .30 * max(-.2, min(.06, base[PIECES['face'][0][i], 2] + .012))); w = 1 / (d + 1e-5); w /= w.sum()
    for a, q in zip(w, k):
        for b, u in zip(hJ[q], hW[q]): s[int(b)] = s.get(int(b), 0) + a * u * n
    s[head] = s.get(head, 0) + 1 - n; top = sorted(s.items(), key=lambda t: -t[1])[:4]; tot = sum(u for _, u in top)
    v = np.round(np.array([u / tot for _, u in top]) * 255).astype(int); v[0] += 255 - v.sum()
    for j, (b, _) in enumerate(top): J4[i, j] = b; W4[i, j] = v[j]
# her own neck and chest, from just above the seam down
nk = hI[(hP[hI][:, :, 1] < SEAM + .001).any(1) & (hP[hI][:, :, 1] < SEAM + .02).all(1)]; use = np.unique(nk); re = np.zeros(len(hP), int); re[use] = np.arange(len(use))

# ---- writing ----
blob, files = bytearray(), {}
def put(a, dtype):
    a = np.ascontiguousarray(a, dtype); blob.extend(b'\0' * (-len(blob) % 4)); o = len(blob); blob.extend(a.tobytes()); return [o, a.size, a.dtype.name]
def planes(a): q = np.diff(a.astype(np.int64), axis=0, prepend=0).T.reshape(-1) & 65535; return np.r_[q & 255, q >> 8]
def field(d, vs, floor):  # movements in up to 32767 steps, only for the vertices that move; high and low bytes apart, because that packs better
    d = d[vs]; on = np.where(np.abs(d).max(1) > floor)[0]
    if not len(on): return None
    m = float(np.abs(d).max()); return {'at': put(on, np.uint16), 'by': put(planes(np.round(d[on] / m * 32767)), np.uint8), 'size': m}
out = {'pieces': {}, 'sliders': {n: list(RANGE[n]) for n in names}, 'starts': len(STARTS), 'mix': MIX, 'bones': BONES, 'eyes': {'at': [ball(base[EYEBALL[s]])[0].round(6).tolist() for s in ('Left', 'Right')], 'size': ball(base[EYEBALL['Left']])[1]}, 'eyesBy': {}}
for n, d in {**SLIDERS, **{f'start{i}': s for i, s in enumerate(STARTS)}}.items(): out['eyesBy'][n] = [e.round(6).tolist() for e in eyeball(d)]
for n, (vs, uv, idx) in PIECES.items():
    p = {'n': len(vs), 'position': put(base[vs], np.float32), 'uv': put(uv, np.float32), 'index': put(idx, np.uint16), 'same': put([np.where(vs == v)[0][0] for v in vs] if n != 'face' else (lambda first: [first.setdefault(v, i) for i, v in enumerate(vs.tolist())])({}), np.uint16)}
    p['shape'] = {k: f for k, d in {**SLIDERS, **{f'start{i}': s for i, s in enumerate(STARTS)}}.items() if (f := field(d, vs, 2e-5))}
    p['moves'] = {k: f for k, d in SHAPES.items() if (f := field(d, vs, 4e-5))}
    if n == 'face': p['lay'] = put(lay[vs], np.float32); p['laid'] = put(laid[vs], np.float32); p['joints'] = put(J4, np.uint8); p['weights'] = put(W4, np.uint8)
    out['pieces'][n] = p
out['pieces']['neck'] = {'n': len(use), 'position': put(hP[use], np.float32), 'normal': put(hN[use], np.float32), 'index': put(re[nk], np.uint16), 'joints': put(hJ[use], np.uint8), 'weights': put(np.round(hW[use] * 255), np.uint8)}
out['lids'] = [[int(np.where(PIECES['face'][0] == LM[i])[0][0]) for i in q] for q in ((43, 44, 46, 47), (37, 38, 40, 41))]; out['lips'] = [int(np.where(PIECES['face'][0] == LM[i])[0][0]) for i in (62, 66)]; out['measures'] = {str(i): int(np.where(PIECES['face'][0] == LM[i])[0][0]) for i in range(68) if LM[i] in PIECES['face'][0]}
c = zlib.compressobj(9, zlib.DEFLATED, -15); out['data'] = base64.b64encode(c.compress(bytes(blob)) + c.flush()).decode(); json.dump(out, open(f'{OUT}/face.json', 'w'), separators=(',', ':'))
np.savez('/tmp/maker-face.npz', base=base, F=np.array([[a for a, _ in q] + [-1] * (4 - len(q)) for q in F]), hP=hP, hI=hI, VT=VT)
print('eye', ball(base[EYEBALL['Left']])); print('face.json', round(os.path.getsize(f'{OUT}/face.json') / 1e6, 2), 'MB', {n: p['n'] for n, p in out['pieces'].items()}, 'spread mm', dict(zip(names, (spread * 1000).round(1))))
