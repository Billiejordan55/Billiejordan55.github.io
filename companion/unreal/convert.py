# Turns a MetaHuman (Export > DCC Export in Unreal 5.8) into the character file the page loads.
#   python unreal/convert.py head.dna body.dna assets/character-web.glb out.glb [--lod 1] [--body-lod 1] [--textures textures.json] [--keep hair]
# Needs numpy, scipy, pillow and Epic's `dna` and `riglogic` Python modules (MIT), built from github.com/EpicGames/OpenRigLogic with swig 4.2.1:
#   cmake -S OpenRigLogic -B build -DRL_BUILD_PYTHON_WRAPPER=3.13 -DCMAKE_BUILD_TYPE=Release && cmake --build build --target py3dna py3riglogic
# The third file is the present character. Its skeleton is used (names, parents and the pose she rests in), and the parts named after --keep.
#
# 1. The face: Epic's RigLogic works out each expression, and the result is baked into the page's own shape names (shapes.json).
# 2. The skeleton: hundreds of joints fold into the ones the page moves. The loss is Epic's extra shoulder, elbow and hip corrections.
# 3. The rest pose: she is posed like the present character, at her own proportions, so recorded and described moves carry over.
# A real export (27 December 2026, Unreal 5.8.4) has about 24,000, 12,000, 6,000 and 2,500 points in the face at --lod 0 to 3, and 30,000, 7,600, 3,300 and 1,000 in the body.
# textures.json: {"skin": {"map": "Head_Basecolor.png", "normal": "Head_Normal.png", "rough": "Head_SRMF.png", "size": 2048}, ...}, with the names in MATERIAL below.
# Optional there: "tint" (red, green, blue, applied to light) and "rich" (1 leaves the colour as strong) for skin; "full" below 1 for thicker lashes; "iris" for eyes.
# Epic's SRMF picture holds roughness in green and metal in blue, which is where the page's file format wants them.
# --brows paints eyebrows drawn as curves (12 points a hair) onto the skin picture: Epic's export has none. --strips takes finished hair instead of curves (an .npz of position, normal, uv, color and index, in metres in the head file's space) and --scalp darkens the skin under it. --clothes takes the --keep parts, already refitted to this body, from another .glb. --under-clothes leaves out the shoulders, trunk and legs, for use with --keep clothes.
# --shapes swaps in another head made on the same points: an .npz in the head file's units, axes and finest point order, with names (the shapes), and for each of head, teeth, eyelashes,
# eyeLeft and eyeRight that differs, X_rest (points, 3) and X_move (shapes, points, 3), plus eyeLeft_centre and eyeRight_centre. Joints, weights and picture layout stay the head file's, so its neck must still meet the body.
# Hair and clothes aren't in Epic's export. --curves adds hair drawn as curves (hair.py). --keep takes parts by material name from the present character and moves them to her new proportions;
# it doesn't refit them to a new head or body shape.
import argparse, io, json, os, struct, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
BONES = {'pelvis': 'Hips', 'spine_01': 'Spine', 'spine_03': 'Spine1', 'spine_05': 'Spine2', 'neck_01': 'Neck', 'head': 'Head', 'FACIAL_L_Eye': 'LeftEye', 'FACIAL_R_Eye': 'RightEye'}
for s, S in (('l', 'Left'), ('r', 'Right')):
    BONES |= {f'{a}_{s}': S + b for a, b in {'clavicle': 'Shoulder', 'upperarm': 'Arm', 'lowerarm': 'ForeArm', 'hand': 'Hand', 'thigh': 'UpLeg', 'calf': 'Leg', 'foot': 'Foot', 'ball': 'ToeBase'}.items()}
    BONES |= {f'{f}_0{i}_{s}': f'{S}Hand{f.capitalize()}{i}' for f in ('thumb', 'index', 'middle', 'ring', 'pinky') for i in (1, 2, 3)}
MATERIAL = [('eyelashes', 'lashes'), ('eyeleft', 'eyes'), ('eyeright', 'eyes'), ('teeth', 'teeth'), ('head', 'skin'), ('body', 'hands')]  # other parts (eye shell, tear line, saliva) are skipped: the page draws its own wet eyes

# ---- reading ----
def load(path):
    import dna
    r = dna.BinaryStreamReader(dna.FileStream(path, dna.FileStream.AccessMode_Read, dna.FileStream.OpenMode_Binary), dna.DataLayer_All); r.read()
    if not dna.Status.isOk(): raise SystemExit(f'{path}: {dna.Status.get().message}')
    return r

def euler(d):  # degrees, turned about x, then y, then z
    x, y, z = np.radians(np.asarray(d, float)).T; c, s = np.cos, np.sin; o, i = np.zeros_like(x), np.ones_like(x)
    m = lambda *v: np.stack(v, -1).reshape(*x.shape, 3, 3)
    return m(c(z), -s(z), o, s(z), c(z), o, o, o, i) @ m(c(y), o, s(y), o, i, o, -s(y), o, c(y)) @ m(i, o, o, o, c(x), -s(x), o, s(x), c(x))

class Rig:
    def __init__(self, path):
        self.r = r = load(path); n = r.getJointCount(); self.names = [r.getJointName(i) for i in range(n)]; self.parent = [r.getJointParentIndex(i) for i in range(n)]
        xyz = lambda k: np.stack([np.array(getattr(r, f'getNeutralJoint{k}{a}s')(), float) for a in 'XYZ'], 1)
        self.t, self.rot = xyz('Translation'), euler(xyz('Rotation')); self.rest = self.world(np.zeros((n, 9)))
        unit = r.getTranslationUnit(); self.scale = 0.01 if unit == __import__('dna').TranslationUnit_cm else 1.0
        for i in range(n):
            if self.parent[i] != i and self.parent[i] > i: raise SystemExit(f'{path}: joint {self.names[i]} comes before its parent')
    def world(self, d):  # joint changes (move, turn, stretch) to world matrices
        L = np.zeros((len(self.names), 4, 4)); L[:, 3, 3] = 1; L[:, :3, 3] = self.t + d[:, :3]; L[:, :3, :3] = self.rot @ euler(d[:, 3:6]) * (1 + d[:, None, 6:9])
        for i, p in enumerate(self.parent):
            if p != i: L[i] = L[p] @ L[i]
        return L
    def meshes(self, lod):
        r = self.r
        for m in r.getMeshIndicesForLOD(lod):
            name = r.getMeshName(m); kind = next((k for part, k in MATERIAL if name.lower().startswith(part)), None)
            if kind: yield m, name, kind
    def mesh(self, m):
        r = self.r; P = np.stack([np.array(getattr(r, f'getVertexPosition{a}s')(m), float) for a in 'XYZ'], 1); UV = np.stack([r.getVertexTextureCoordinateUs(m), r.getVertexTextureCoordinateVs(m)], 1).astype(float)
        lp, lt = np.array(r.getVertexLayoutPositionIndices(m)), np.array(r.getVertexLayoutTextureCoordinateIndices(m)); tri = []
        for f in range(r.getFaceCount(m)):
            v = r.getFaceVertexLayoutIndices(m, f); tri += [(v[0], v[i], v[i + 1]) for i in range(1, len(v) - 1)]
        W = [(r.getSkinWeightsJointIndices(m, v), r.getSkinWeightsValues(m, v)) for v in range(len(P))]; k = max(len(j) for j, _ in W); J = np.zeros((len(P), k), int); w = np.zeros((len(P), k))
        for v, (j, x) in enumerate(W): J[v, :len(j)] = j; w[v, :len(x)] = x
        return P, UV, lp, lt, np.array(tri), J, w / w.sum(1, keepdims=True)

# ---- the face ----
def recipes(rig):
    raw = {rig.r.getRawControlName(i).split('.')[-1]: i for i in range(rig.r.getRawControlCount())}; out, missing = {}, set()
    for name, parts in json.load(open(f'{HERE}/shapes.json')).items():
        for S in (('Left', 'Right') if '?' in name else ('',)):
            mix = {k.replace('@', S[:1]): v for k, v in parts.items()}; missing |= {k for k in mix if k not in raw}
            out[name.replace('?', S)] = {raw[k]: v for k, v in mix.items() if k in raw}
    if missing: print('These controls are not in this character, so parts of some expressions are missing. Fix shapes.json. Missing:', ', '.join(sorted(missing)), '\nPresent:', ', '.join(sorted(raw)), file=sys.stderr)
    return out

def expressions(rig, lod):  # yields (shape name, joint changes, blend shape weights)
    import riglogic
    rl = riglogic.RigLogic(rig.r); ri = riglogic.RigInstance(rl); ri.setLOD(lod); rl.calculate(ri); n = len(rig.names)
    still = np.array(ri.getJointOutputs(), float).reshape(n, 9).copy(), np.array(ri.getBlendShapeOutputs(), float).copy()
    for name, mix in recipes(rig).items():
        for i in range(ri.getRawControlCount()): ri.setRawControl(i, mix.get(i, 0.0))
        rl.calculate(ri); yield name, np.array(ri.getJointOutputs(), float).reshape(n, 9) - still[0], np.array(ri.getBlendShapeOutputs(), float) - still[1]

def shaped(rig, moves, worlds, m, P, J, w):  # how far each expression moves each point
    out = {}; shapes = {rig.r.getBlendShapeChannelIndex(m, t): t for t in range(rig.r.getBlendShapeTargetCount(m))}
    for n, _, weights in moves:
        Q = P.copy()
        for c, t in shapes.items():
            if abs(weights[c]) > 1e-5: d = np.stack([getattr(rig.r, f'getBlendShapeTargetDelta{x}s')(m, t) for x in 'XYZ'], 1); Q[np.array(rig.r.getBlendShapeTargetVertexIndices(m, t))] += weights[c] * d
        out[n] = np.einsum('vk,vkij,vj->vi', w, worlds[n][J], np.c_[Q, np.ones(len(Q))])[:, :3] - P
    return out

def carried(target, src, UV, lp, lt, count):  # Epic only shapes its finest face, so a lighter one takes its movement from the same spot on the picture
    from scipy.spatial import cKDTree
    _, _, _, P, uv, slp, slt, *_ = src; far, at = cKDTree(uv[slt]).query(UV[lt], k=3); k = 1 / np.maximum(far, 1e-7) ** 2; k /= k.sum(1, keepdims=True); many = np.maximum(np.bincount(lp, minlength=count), 1)[:, None]; out = {}
    for n, d in target.items(): sums = np.zeros((count, 3)); np.add.at(sums, lp, np.einsum('vk,vki->vi', k, d[slp[at]])); out[n] = sums / many
    return out

# ---- the skeleton ----
def folded(rig, names):  # each joint's nearest ancestor that the page has; the head file starts part way up the spine, so its first joint has none
    out = []
    for i, n in enumerate(rig.names):
        k = i
        while rig.names[k] not in BONES and rig.parent[k] != k: k = rig.parent[k]
        out.append(names.index(BONES.get(rig.names[k], {'spine_04': 'Spine1', 'spine_02': 'Spine'}.get(rig.names[k], 'Hips'))))
    return np.array(out)

def between(a, b):  # the smallest turn that takes direction a to direction b
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); v, c = np.cross(a, b), a @ b; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + c)

def frame(a, b):  # axes from a main direction and a rough second one
    a = a / np.linalg.norm(a); c = np.cross(a, b); c /= np.linalg.norm(c); return np.stack([a, np.cross(c, a), c], 1)

def repose(names, parent, old, new):  # how each bone turns and where its joint goes, to rest the way `new` does at the proportions of `old`
    at = names.index; R = {n: np.eye(3) for n in names}; o, w = (lambda n: old[at(n)]), (lambda n: new[at(n)])
    for S in ('Left', 'Right'):
        for a, b in (('UpLeg', 'Leg'), ('Leg', 'Foot'), ('Foot', 'ToeBase'), ('Arm', 'ForeArm'), ('ForeArm', 'Hand')): R[S + a] = between(o(S + b) - o(S + a), w(S + b) - w(S + a))
        R[S + 'ToeBase'] = R[S + 'Foot']; wide = lambda f: frame(f(S + 'HandMiddle1') - f(S + 'Hand'), f(S + 'HandIndex1') - f(S + 'HandPinky1')); R[S + 'Hand'] = wide(w) @ wide(o).T
        for f in ('Thumb', 'Index', 'Middle', 'Ring', 'Pinky'):
            for i in (1, 2): a, b = f'{S}Hand{f}{i}', f'{S}Hand{f}{i + 1}'; q = R[S + 'Hand']; R[a] = between(q @ (o(b) - o(a)), w(b) - w(a)) @ q
            R[f'{S}Hand{f}3'] = R[f'{S}Hand{f}2']
    pos = {}
    def place(n):
        if n not in pos: p = parent[n]; pos[n] = o(n).copy() if p is None else place(p) + R[p] @ (o(n) - o(p))
        return pos[n]
    P = np.array([place(n) for n in names]); return np.array([R[n] for n in names]), P

# ---- writing ----
class Glb:
    def __init__(self): self.g = {'asset': {'version': '2.0', 'generator': 'companion/unreal'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [], 'meshes': [], 'skins': [], 'materials': [], 'accessors': [], 'bufferViews': []}; self.bin = bytearray()
    def view(self, b, **k): self.bin += b'\0' * (-len(self.bin) % 4); self.g['bufferViews'].append({'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': len(b), **k}); self.bin += b; return len(self.g['bufferViews']) - 1
    def acc(self, a, kind, target=None, norm=False):
        a = np.ascontiguousarray(a); T = {'float32': 5126, 'uint32': 5125, 'uint16': 5123, 'int16': 5122, 'uint8': 5121, 'int8': 5120}[a.dtype.name]
        x = {'bufferView': self.view(a.tobytes(), **({'target': target} if target else {})), 'componentType': T, 'count': len(a), 'type': kind}
        if norm: x['normalized'] = True
        if kind == 'VEC3' and a.dtype == np.float32: x |= {'min': a.min(0).tolist(), 'max': a.max(0).tolist()}
        self.g['accessors'].append(x); return len(self.g['accessors']) - 1
    def sparse(self, d, eps):  # a shape that only lists the points it moves
        i = np.flatnonzero(np.abs(d).max(1) > eps); x = {'componentType': 5126, 'count': len(d), 'type': 'VEC3', 'min': np.minimum(d.min(0), 0).tolist(), 'max': np.maximum(d.max(0), 0).tolist()}
        if len(i): x['sparse'] = {'count': len(i), 'indices': {'bufferView': self.view(i.astype('<u4').tobytes()), 'componentType': 5125}, 'values': {'bufferView': self.view(d[i].astype('<f4').tobytes())}}
        self.g['accessors'].append(x); return len(self.g['accessors']) - 1
    def save(self, path):
        self.g['buffers'] = [{'byteLength': len(self.bin)}]; self.g = {k: v for k, v in self.g.items() if v != []}; j = json.dumps(self.g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); b = bytes(self.bin) + b'\0' * (-len(self.bin) % 4)
        open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(b)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(b), 0x004E4942) + b)

def normals(P, tri):
    n = np.zeros_like(P); f = np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]])
    for k in range(3): np.add.at(n, tri[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

def skeleton(path):  # names, parents and rest positions of the present character
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; g = json.loads(b[20:20 + n]); N = g['nodes']; up = {c: p for p, x in enumerate(N) for c in x.get('children', [])}; joints = g['skins'][0]['joints']; W = {}
    def world(i):
        if i not in W:
            x = N[i]; q = x.get('rotation', [0, 0, 0, 1]); a, b_, c, d = q; L = np.eye(4); L[:3, 3] = x.get('translation', [0, 0, 0])
            L[:3, :3] = np.array([[1 - 2 * (b_ * b_ + c * c), 2 * (a * b_ - c * d), 2 * (a * c + b_ * d)], [2 * (a * b_ + c * d), 1 - 2 * (a * a + c * c), 2 * (b_ * c - a * d)], [2 * (a * c - b_ * d), 2 * (b_ * c + a * d), 1 - 2 * (a * a + b_ * b_)]]) * np.array(x.get('scale', [1, 1, 1]))
            W[i] = world(up[i]) @ L if i in up else L
        return W[i]
    order = []
    def add(i):
        if up.get(i) in joints and up[i] not in order: add(up[i])
        if i not in order: order.append(i)
    for i in joints: add(i)
    return [N[i]['name'] for i in order], {N[i]['name']: N[up[i]]['name'] if up.get(i) in joints else None for i in order}, np.array([world(i)[:3, 3] for i in order])

def curls(out, a, names, shift, report):  # hair from curves drawn on her resting head, in the picture and colour of the present hair
    if a.strips: P, N, UV, C, I = (np.load(a.strips)[k] for k in ('position', 'normal', 'uv', 'color', 'index'))
    else: import hair; P, N, UV, C, I = hair.strips(a.curves, a.curves_share, a.curves_to)
    h = names.index('Head'); g = out.g; keep(out, a.present, ['hair'], names, np.zeros((len(names), 3)), [], paint_only=True)
    J = np.zeros((len(P), 4), 'u1'); J[:, 0] = h; W = np.zeros((len(P), 4), 'f4'); W[:, 0] = 1
    prim = {'attributes': {'POSITION': out.acc((P + shift[h]).astype('f4'), 'VEC3', 34962), 'NORMAL': out.acc(N.astype('f4'), 'VEC3', 34962), 'TEXCOORD_0': out.acc(UV.astype('f4'), 'VEC2', 34962), 'COLOR_0': out.acc(C.astype('f4'), 'VEC3', 34962) if C.max() > 1 else out.acc(np.c_[(C * 255).round(), np.full(len(C), 255)].astype('u1'), 'VEC4', 34962, True),
            'JOINTS_0': out.acc(J, 'VEC4', 34962), 'WEIGHTS_0': out.acc(W, 'VEC4', 34962)}, 'indices': out.acc(I.ravel().astype('u4'), 'SCALAR', 34963), 'material': len(g['materials']) - 1}
    g['meshes'].append({'name': 'hair', 'primitives': [prim]}); g['nodes'].append({'name': 'hair', 'mesh': len(g['meshes']) - 1, 'skin': 0}); g['nodes'][0]['children'].append(len(g['nodes']) - 1); report.append(f'hair from curves: {len(P)} points, {len(I)} triangles')

def keep(out, path, wanted, names, shift, report, paint_only=False, lower={}):  # copies parts of the present character, moved with their joints
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; old = json.loads(b[20:20 + n]); data = b[28 + n:]; g = out.g; remap = np.array([names.index(old['nodes'][j]['name']) for j in old['skins'][0]['joints']]); done = {}
    def read(i):
        x = old['accessors'][i]; v = old['bufferViews'][x['bufferView']]; t = {5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}[x['componentType']]; k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[x['type']]
        r = np.frombuffer(data, t, x['count'] * k, v.get('byteOffset', 0) + x.get('byteOffset', 0)); return (r.reshape(-1, k) if k > 1 else r), x['type'], x.get('normalized', False)
    def paint(i):
        m = json.loads(json.dumps(old['materials'][i]))
        for holder, key in ((m, 'normalTexture'), (m['pbrMetallicRoughness'], 'baseColorTexture'), (m['pbrMetallicRoughness'], 'metallicRoughnessTexture')):
            if key not in holder: continue
            t = old['textures'][holder[key]['index']]; src = t.get('source', t.get('extensions', {}).get('EXT_texture_webp', {}).get('source')); im = old['images'][src]; v = old['bufferViews'][im['bufferView']]; at = v.get('byteOffset', 0)
            g.setdefault('samplers', [{}]); g.setdefault('images', []).append({'bufferView': out.view(data[at:at + v['byteLength']]), 'mimeType': im['mimeType']}); webp = im['mimeType'] == 'image/webp'
            g.setdefault('textures', []).append({'sampler': 0, **({'extensions': {'EXT_texture_webp': {'source': len(g['images']) - 1}}} if webp else {'source': len(g['images']) - 1})}); holder[key]['index'] = len(g['textures']) - 1
            if webp: g['extensionsUsed'] = g['extensionsRequired'] = ['EXT_texture_webp']
        g['materials'].append(m); return len(g['materials']) - 1
    for mesh in old['meshes']:
        for p in mesh['primitives']:
            name = old['materials'][p['material']]['name']
            if name not in wanted: continue
            if paint_only: paint(p['material']); return
            at = {}; J, w = read(p['attributes']['JOINTS_0'])[0], read(p['attributes']['WEIGHTS_0'])[0].astype(float); w = w / w.sum(1, keepdims=True); J = remap[J]
            for k, i in p['attributes'].items():
                v, kind, norm = read(i); v = np.where(w > 0, J, 0).astype('u1') if k == 'JOINTS_0' else (v + np.einsum('vk,vki->vi', w, shift[J])).astype('f4') if k == 'POSITION' else v
                if k == 'POSITION' and mesh['name'] in lower: v = (v + lower[mesh['name']]).astype('f4')  # a part moved as it is: a collar let down into the neckline
                at[k] = out.acc(v, kind, 34962, norm)
            if p['material'] not in done: done[p['material']] = paint(p['material'])
            i, kind, _ = read(p['indices']); g['meshes'].append({'name': mesh['name'], 'primitives': [{'attributes': at, 'indices': out.acc(i, kind, 34963), 'material': done[p['material']]}]})
            g['nodes'].append({'name': name, 'mesh': len(g['meshes']) - 1, 'skin': 0}); g['nodes'][0]['children'].append(len(g['nodes']) - 1); report.append(f'{name}: {len(J)} points, kept from the present character')

def painted(path, skin, image):  # eyebrows from curves, drawn hair by hair onto the skin picture
    import hair; from PIL import Image, ImageDraw; from scipy.spatial import cKDTree
    _, H = hair.read(path); P, UV, lp, lt, tri = skin; n, k, _ = H.shape
    # the skin as a dense cloud of points, each knowing its place on the picture
    near = np.flatnonzero((np.abs(P[lp[tri[:, 0]]] - H.reshape(-1, 3).mean(0) * [0, 1, 1]) < [.08, .04, .06]).all(1)); t = tri[near]; g = np.array([(i / 10, j / 10, 1 - (i + j) / 10) for i in range(11) for j in range(11 - i)])
    cloud = np.einsum('gk,tkx->tgx', g, P[lp[t]]).reshape(-1, 3); where = np.einsum('gk,tkx->tgx', g, UV[lt[t]]).reshape(-1, 2); far, i = cKDTree(cloud).query(H.reshape(-1, 3), k=4); w = 1 / np.maximum(far, 1e-6); w /= w.sum(1, keepdims=True)
    print(f'brows: {n} hairs, typically {np.median(far[:, 0]) * 1000:.1f} mm from the skin'); uv = np.einsum('vk,vkx->vx', w, where[i]).reshape(n, k, 2); big = 4; W, h = image.size; x = uv * [W * big, h * big]; x[..., 1] = h * big - x[..., 1]
    lo = np.maximum(np.floor(x.min((0, 1)) / big).astype(int) - 4, 0); hi = np.ceil(x.max((0, 1)) / big).astype(int) + 4; ink = Image.new('L', tuple((hi - lo) * big)); d = ImageDraw.Draw(ink); mm = big * W / 330  # picture points in a millimetre of face, roughly
    for c in x - lo * big:
        for a in range(k - 1): d.line([tuple(c[a]), tuple(c[a + 1])], fill=round(215 * (1 - .75 * (a / k) ** 2)), width=max(1, round(.11 * mm * (1 - .6 * a / k))))
    ink = ink.resize(tuple(hi - lo), Image.LANCZOS); image.paste(Image.new('RGB', ink.size, (46, 30, 22)), tuple(lo), ink); return image

def shaded(path, skin, image):  # hair colour under the hair, so that the skin doesn't shine through between the strips
    import hair; from PIL import Image, ImageFilter; from scipy.spatial import cKDTree
    group, H = hair.read(path); P, UV, lp, lt, tri = skin; roots = H[group == 0][:, 0]; t = tri[P[lp[tri]].mean(1)[:, 1] > roots[:, 1].min() - .01]; n = 512
    g = np.array([(i / 8, j / 8, 1 - (i + j) / 8) for i in range(9) for j in range(9 - i)]); cloud = np.einsum('gk,tkx->tgx', g, P[lp[t]]).reshape(-1, 3); where = np.einsum('gk,tkx->tgx', g, UV[lt[t]]).reshape(-1, 2)
    many = cKDTree(roots).query_ball_point(cloud, .004, return_length=True); full = np.median(many[many > 0]); at = np.clip((where * [n, -n] + [0, n]).astype(int), 0, n - 1); ink = np.zeros((n, n)); np.maximum.at(ink, (at[:, 1], at[:, 0]), np.clip(many / full, 0, 1))
    ink = Image.fromarray((ink * 235).astype('u1')).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(1.5)).resize(image.size, Image.BICUBIC); image.paste(Image.new('RGB', image.size, (38, 26, 20)), (0, 0), ink); return image

def seen(path, name, count):  # the faces of her body that show beside clothes fitted to it, from a file with the same points
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; g = json.loads(b[20:20 + n]); p = next(m['primitives'][0] for m in g['meshes'] if m['name'] == name); at = lambda i: g['accessors'][i]
    if at(p['attributes']['POSITION'])['count'] != count: raise SystemExit(f'{path}: {name} has other points, so it was fitted at another --lod')
    x = at(p['indices']); return np.frombuffer(b, {5123: '<u2', 5125: '<u4'}[x['componentType']], x['count'], 28 + n + g['bufferViews'][x['bufferView']].get('byteOffset', 0) + x.get('byteOffset', 0)).reshape(-1, 3).astype(int)

def under(shade, UV, lp, lt, tri, image):  # hair colour on the scalp, from one number per point of the finest head: 0 bare, 1 under hair
    from PIL import Image, ImageFilter; n = 1024; ink = np.zeros((n, n), 'f4'); xy = UV[lt[tri]] * [n, -n] + [0, n]; v = shade[lp[tri]]
    for t, k in zip(xy[v.max(1) > 0], v[v.max(1) > 0]):
        x0, y0 = np.maximum(np.floor(t.min(0)).astype(int) - 1, 0); x1, y1 = np.minimum(np.ceil(t.max(0)).astype(int) + 2, n); X, Y = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5); (ax, ay), (bx, by), (cx, cy) = t; d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(d) < 1e-9: continue
        a = ((by - cy) * (X - cx) + (cx - bx) * (Y - cy)) / d; b = ((cy - ay) * (X - cx) + (ax - cx) * (Y - cy)) / d; c = 1 - a - b; hit = np.minimum(np.minimum(a, b), c) > -.35; box = ink[y0:y1, x0:x1]; box[hit] = np.maximum(box[hit], (a * k[0] + b * k[1] + c * k[2])[hit])
    m = np.asarray(Image.fromarray((ink.clip(0, 1) * 255).astype('u1')).filter(ImageFilter.GaussianBlur(1)).resize(image.size, Image.BICUBIC), 'f4')[..., None] / 255; p = np.asarray(image, 'f4') / 255
    lin = p ** 2.2; return Image.fromarray(((lin * (1 - m + m * np.array([.10, .078, .068]))) ** (1 / 2.2) * 255).round().clip(0, 255).astype('u1'))

def picture(out, spec, key):
    from PIL import Image
    p = spec[key] if isinstance(spec[key], Image.Image) else Image.open(spec[key]); size = spec.get('size', 2048); p = p.convert('RGBA' if p.mode in ('RGBA', 'LA') and key == 'map' and p.getchannel('A').getextrema()[0] < 255 else 'RGB')
    if spec.get('shrink'): small = p.resize((round(p.width * spec['shrink']), round(p.height * spec['shrink'])), Image.LANCZOS); p.paste(p.getpixel((2, 2)), (0, 0, p.width, p.height)); p.paste(small, ((p.width - small.width) // 2, (p.height - small.height) // 2))
    if key == 'map' and 'tint' in spec: a = np.asarray(p, float) / 255; rgb = np.clip(a[..., :3] ** 2.2 * spec['tint'], 0, 1); grey = rgb.mean(2, keepdims=True); a[..., :3] = np.clip(grey + (rgb - grey) * spec.get('rich', 1), 0, 1) ** (1 / 2.2); p = Image.fromarray((a * 255).round().astype('u1'), p.mode)
    if key == 'map' and 'full' in spec: a = p.getchannel('A'); p.putalpha(a.point([min(255, round(255 * (x / 255) ** spec['full'])) for x in range(256)]))  # lashes: thicker hairs
    p = p.resize((size, round(size * p.height / p.width)), Image.LANCZOS) if p.width > size else p
    o = io.BytesIO(); p.save(o, 'WEBP', exact=True, quality={'map': 90, 'normal': 88, 'rough': 80}[key], method=6); g = out.g; g.setdefault('images', []).append({'bufferView': out.view(o.getvalue()), 'mimeType': 'image/webp'}); g.setdefault('samplers', [{}])
    g.setdefault('textures', []).append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': len(g['images']) - 1}}}); g['extensionsUsed'] = g['extensionsRequired'] = ['EXT_texture_webp']; return {'index': len(g['textures']) - 1}

def whole(out, a, names, rigs, spec, kinds, joints, report):
    # A finished head in place of Epic's: a scan with its own hair, ears and neck (`st`), and Epic's moving face, eyes and teeth laid into it. The folder holds shapes (m.json, m.bin) and movements
    # (mm.json, mm.bin), in centimetres in the head file's space. The scan's clothes and shoulders are cut away, and what is left of its neck bends like Epic's.
    from scipy.spatial import cKDTree
    from PIL import Image
    turn, at, have = joints; path = lambda f: os.path.join(a.whole, f); man, mm = json.load(open(path('m.json'))), json.load(open(path('mm.json'))); buf, mbuf = open(path('m.bin'), 'rb').read(), open(path('mm.bin'), 'rb').read(); g = out.g
    get = lambda b, x, t, k=1: np.frombuffer(b, t, x[1], x[0]).reshape(-1, k) if k > 1 else np.frombuffer(b, t, x[1], x[0]); near, how, out_ = [], [], []
    for rig in rigs.values():
        fold = folded(rig, names)
        for m, n, kind in rig.meshes(0):
            if kind not in ('skin', 'hands'): continue
            P, _, lp, _, t, J, w = rig.mesh(m); W = np.zeros((len(P), len(names))); np.add.at(W, (np.repeat(np.arange(len(P)), J.shape[1]), fold[J].ravel()), w.ravel()); near.append(P); how.append(W); out_.append(normals(P, lp[t]))
    # For the page's shading inside the mouth and under the lids: the head file's space as a matrix (columns first), the middle of each lip and upper lid, and the middle of each eye
    F = np.eye(4); F[:3, :3] = turn[names.index('Head')] * .01; F[:3, 3] = at[names.index('Head')] - turn[names.index('Head')] @ have[names.index('Head')]; v = get(mbuf, mm['head']['v'], 'u4').ravel(); first = lambda i: int(np.where(v == i)[0][0])
    guide = {'space': F.T.ravel().round(7).tolist(), 'lips': [first(12415), first(12742)], 'lids': [first(9124), first(15104)], 'eyes': [mm['eyes'][k]['c'] for k in ('Left', 'Right')]}
    near, how, out_ = np.concatenate(near), np.concatenate(how), np.concatenate(out_); tree = cKDTree(near); H = names.index('Head'); cut = spec.get('cut', {}); below = lambda p: p[..., 1] < cut.get('base', 137.5) + (4.5 - p[..., 2].clip(-5.5, 4.5)) * cut.get('tilt', .85)  # under the neckline, which rises toward the back
    def add(name, kind, P, N, UV, tri, W, moves, extra=None, color=None):
        top = np.argsort(-W, 1)[:, :4]; tw = np.take_along_axis(W, top, 1); tw = tw / tw.sum(1, keepdims=True); spin = lambda v: np.einsum('vk,vkij,vj->vi', tw, turn[top], v)
        Y = np.einsum('vk,vkij,vkj->vi', tw, turn[top], (P * .01)[:, None] - have[top]) + np.einsum('vk,vki->vi', tw, at[top]); f = lambda x, k: out.acc(np.ascontiguousarray(x).astype('f4'), k, 34962)
        prim = {'attributes': {'POSITION': f(Y, 'VEC3'), 'NORMAL': f(spin(N), 'VEC3'), 'TEXCOORD_0': f(np.c_[UV[:, 0], 1 - UV[:, 1]], 'VEC2'), 'JOINTS_0': out.acc(np.where(tw > 0, top, 0).astype('u1'), 'VEC4', 34962), 'WEIGHTS_0': f(tw, 'VEC4')}, 'indices': out.acc(tri.ravel().astype('u2' if len(P) < 65535 else 'u4'), 'SCALAR', 34963)}
        if color is not None: prim['attributes']['COLOR_0' if kind in ('backing', 'nape') else '_MOUTH'] = f(color, 'VEC3')
        if moves: prim['targets'] = [{'POSITION': out.sparse(spin(d * .01), 2e-5), 'NORMAL': out.sparse(spin(n), .03)} for d, n in moves.values()]
        if kind not in kinds:
            kinds.append(kind); mat = {'name': kind, 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 1 if kind == 'skin' else .5}, 'extras': {'whole': guide}, **({'alphaMode': 'BLEND'} if kind in ('skin', 'lashes') else {})}; s = spec.get(kind, {})
            if 'map' in s: mat['pbrMetallicRoughness']['baseColorTexture'] = picture(out, s, 'map')
            if 'normal' in s: mat['normalTexture'] = picture(out, s, 'normal')
            if 'rough' in s: mat['pbrMetallicRoughness']['metallicRoughnessTexture'] = picture(out, s, 'rough')
            g['materials'].append(mat)
        prim['material'] = kinds.index(kind); g['meshes'].append({'name': name, 'primitives': [prim], **({'extras': {'targetNames': list(moves), 'natural': True}} if moves else {})}); g['nodes'].append({'name': name, 'mesh': len(g['meshes']) - 1, 'skin': 0}); g['nodes'][0]['children'].append(len(g['nodes']) - 1); report.append(f'{name}: {len(P)} points, {len(tri)} triangles, {len(moves)} shapes')
    for name, m in man.items():
        P, N, UV, tri = get(buf, m['p'], 'f4', 3).astype(float), get(buf, m['n'], 'f4', 3), get(buf, m['uv'], 'f4', 2), get(buf, m['i'], 'u4', 3); full = (tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2]); tri = tri if name == 'teeth' else tri[full]; moves, color, use = {}, None, np.arange(len(P)); kind = {'st': 'shell', 'head': 'skin', 'eyelashes': 'lashes', 'teeth': 'teeth'}.get(name, 'eyes' if name.startswith('eye') else name)
        if kind == 'eyes': W = np.zeros((len(P), len(names))); W[:, names.index(name[3:] + 'Eye')] = 1
        elif kind in ('teeth', 'lashes'): W = how[tree.query(P)[1]]; W[:] = 0; W[:, H] = 1
        else:
            far, i = tree.query(P); W = how[i].copy(); W[:, [k for k, n in enumerate(names) if n.endswith('Eye')]] = 0; W[W.sum(1) == 0, H] = 1; W /= W.sum(1, keepdims=True)
        if kind == 'shell':  # hair is dark, skin and shirt are light. Hair hangs from the head; the light part is kept down to the collar
            pic = np.asarray(Image.open(path('t1c.jpg')).convert('RGB'), float) / 255; h, w_ = pic.shape[:2]; mid = UV[tri].mean(1); c = pic[((1 - mid[:, 1]) * h).astype(int).clip(0, h - 1), (mid[:, 0] * w_).astype(int).clip(0, w_ - 1)]; at_ = P[tri].mean(1)
            skin = (c[:, 0] > .42) & (c[:, 0] - c[:, 2] > .13); cloth = (c.min(1) > .45) & (c[:, 0] - c[:, 2] < .12); low = at_[:, 1] < cut.get('from', 143)
            weld = np.unique(P.round(3), axis=0, return_inverse=True)[1].ravel()
            def even(x, rounds=6):  # each face takes the view of those round it, so that a pale lock or a dark fold leaves no hole
                v = x.astype(float)
                for _ in range(rounds): n = np.maximum(np.bincount(weld[tri].ravel()), 1); v = (np.bincount(weld[tri].ravel(), np.repeat(v, 3)) / n)[weld[tri]].mean(1)
                return v > .5
            skin, cloth = even(skin), even(cloth); rim = np.interp(at_[:, 1], *zip(*cut.get('rim', [[138, 5.6], [143, 6.3], [147, 7.5]]))); flare = (at_[:, 1] < 147) & (np.hypot(at_[:, 0], at_[:, 2] + 1) > rim) & (skin | cloth | ((c.min(1) > .33) & (at_[:, 1] < 145))); seen = Image.open(spec.get('shell', {}).get('map', path('t1c.jpg')))  # a picture with holes in it hides parts: those faces go, and so do the crumbs left between them
            if 'A' in seen.getbands(): A = np.asarray(seen.getchannel('A')); at_uv = lambda q: A[((1 - q[:, 1]) * A.shape[0]).astype(int).clip(0, A.shape[0] - 1), (q[:, 0] * A.shape[1]).astype(int).clip(0, A.shape[1] - 1)] > 127; flare |= ~(at_uv(mid) | at_uv(UV[tri[:, 0]]) | at_uv(UV[tri[:, 1]]) | at_uv(UV[tri[:, 2]]))
            if 'behind' in cut: flare |= (at_[:, 0] > 3) & (at_[:, 2] < cut['behind']) & (at_[:, 1] > 141) & (at_[:, 1] < 148) & (np.abs(at_[:, 0]) < 6.5)  # a frayed edge that the nape covers
            if 'loose' in cut:  # threads standing off her ears, and the ears' own frayed rims
                far_ = np.where(at_[:, 0] > 0, cut['loose'][1], cut['loose'][0]); flare |= ~skin & (at_[:, 1] < 158) & (np.abs(at_[:, 0]) > far_)
                if 'A' in seen.getbands(): flare |= (np.abs(at_[:, 0]) > cut.get('rag', 99)) & (at_[:, 1] > 147) & (at_[:, 1] < 162) & (sum(at_uv(q).astype(int) for q in (mid, UV[tri[:, 0]], UV[tri[:, 1]], UV[tri[:, 2]])) < 4)
            gone = flare | (below(at_) & (skin | cloth)) | ((at_[:, 1] < cut.get('hair', 0)) & ~skin) | (low & ~skin & (cloth | (at_[:, 2] > -2))) | (at_[:, 1] < cut.get('to', 137)) & (skin | cloth | (at_[:, 2] > -4)) | (low & (np.abs(at_[:, 0]) > cut.get('wide', 6.5)) & (skin | cloth)); tri = tri[~gone]
            from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
            t = weld[tri]; one = connected_components(coo_matrix((np.ones(len(t) * 2), (np.r_[t[:, 0], t[:, 1]], np.r_[t[:, 1], t[:, 2]])), (weld.max() + 1,) * 2), directed=False)[1][t[:, 0]]; stay = np.bincount(one)[one] > cut.get('crumb', 60); tri, skin = tri[stay], skin[~gone][stay]
            neck = c[~gone][stay][skin & (at_[~gone][stay][:, 1] < 146) & (np.abs(at_[~gone][stay][:, 0]) < 4)]; report.append(f'neck colour {(np.median(neck, 0) * 255).round().astype(int).tolist()}')
            hairy = np.zeros(len(P), bool); hairy[tri[~skin].ravel()] = True; back = hairy & (P[:, 2] < 0) | (far > 2.5); W[back] = 0; W[back, H] = 1
        if kind == 'shell':
            def settle(P, N, low):  # toward the collar the scan's neck settles onto Epic's, so that its cut edge lies flat and its shoulders stay under the clothes
                low = low[P[low, 1] < 147]; d, i = tree.query(P[low], k=8); d = 1 / (d + .05); d /= d.sum(1, keepdims=True); t = np.clip((147 - P[low, 1]) / 4.5, 0, 1)[:, None]; t = t * t * (3 - 2 * t); P, N = P.copy(), N.copy()
                M = (out_[i] * d[..., None]).sum(1); M /= np.linalg.norm(M, axis=1, keepdims=True); P[low] += ((near[i] * d[..., None]).sum(1) - M * .12 - P[low]) * t; N[low] += (M - N[low]) * t; N[low] /= np.linalg.norm(N[low], axis=1, keepdims=True); return P, N
            P, N = settle(P, N, np.unique(tri[skin].ravel()))
        if name == 'teeth':  # for the page's teeth shading: 1 for enamel and gum, 1 for the lower jaw, and how deep in a gap between teeth
            q = mm['teeth']; low = np.zeros(q['rest'][1] // 3 if q['rest'][1] % 3 == 0 else 0); k, d = q['mv'][mm['names'].index('jawOpen')]; k = get(mbuf, k, 'u4').ravel(); low[k[np.linalg.norm(get(mbuf, d, 'f4', 3), axis=1) > .8]] = 1
            enamel = np.ones(len(P)); enamel[np.unique(tri[m['split'] // 3:])] = 0; gap = path('teeth-crease.bin'); color = np.c_[enamel, low[get(mbuf, q['v'], 'u4').ravel()], np.fromfile(gap, 'f4') if os.path.exists(gap) else np.zeros(len(P))]
        if name in mm and mm[name].get('mv'):
            q = mm[name]; v = get(mbuf, q['v'], 'u4'); weld = get(mbuf, q['w'], 'u4').astype(int); rest = get(mbuf, q['rest'], 'f4', 3).astype(float); t3 = get(mbuf, q['tri'], 'u4', 3).astype(int); n0 = None
            def shade(R): co = np.zeros_like(R); co[weld] = R; return normals(co, t3)[weld[v]]
            n0 = shade(rest)
            for k, (i, d) in zip(mm['names'], q['mv']):
                D = np.zeros_like(rest); D[get(mbuf, i, 'u4')] = get(mbuf, d, 'f4', 3); moves[k] = (D[v], shade(rest + D) - n0)
        if kind == 'shell':
            keep_ = np.unique(tri); new = np.full(len(P), -1); new[keep_] = np.arange(len(keep_)); P, N, UV, W, tri = P[keep_], N[keep_], UV[keep_], W[keep_], new[tri]; moves = {k: (d[keep_], n[keep_]) for k, (d, n) in moves.items()}
        add(name, kind, P, N, UV, tri, W, moves, color=color)
    for part in ('backing', 'nape'):  # a smooth surface under new hair, and the skin at the back of the neck below it
        if not os.path.exists(path(part + '.npz')): continue
        z = np.load(path(part + '.npz')); P, N, C, tri = z['position'].astype(float), z['normal'].astype(float), z['color'], z['index']; light = (part == 'nape') & (C[:, 0] > 1.5 * C[:, 2]) | (C[:, 0] > .11) & (C[:, 0] > 3 * C[:, 2]) & (P[:, 1] < 151); tri = tri[((C[tri].min(2) < .15) | light[tri]).all(1) & ~((C[tri][:, :, 0] > .11) & ~light[tri] & (P[tri][:, :, 1] < 145)).any(1) & ~(below(P[tri]) & light[tri]).any(1)]  # without what is left of the shirt
        if part == 'nape': light[:] = True; tri = z['index'][~below(P[z['index']]).all(1)]
        far, i = tree.query(P); W = how[i].copy(); W[:, [k for k, n in enumerate(names) if n.endswith('Eye')]] = 0; W[W.sum(1) == 0, H] = 1; W /= W.sum(1, keepdims=True); W[~light] = 0; W[~light, H] = 1
        P, N = settle(P, N, np.flatnonzero(light)); add(part, part, P, N, np.zeros((len(P), 2)), tri, W, {}, color=C)
    # Under the scan's neck, a little inside it: Epic's own neck in the same colour, for where the scan stops
    fold = folded(rigs['head'], names); m, n, _ = next(x for x in rigs['head'].meshes(1) if x[2] == 'skin'); P, UV, lp, lt, tri, J, w = rigs['head'].mesh(m); W = np.zeros((len(P), len(names))); np.add.at(W, (np.repeat(np.arange(len(P)), J.shape[1]), fold[J].ravel()), w.ravel())
    N = normals(P, lp[tri]); tri = tri[((P[lp[tri]][:, :, 1] < np.where(P[lp[tri]][:, :, 2] < 0, cut.get('nape', 150), cut.get('under', 144))) & (np.hypot(P[lp[tri]][:, :, 0], P[lp[tri]][:, :, 2] + 1) < cut.get('round', 7)) & (~below(P[lp[tri]]) | ~below(P[lp[tri]] + [0, cut.get('sink', 0), 0]) & (np.hypot(P[lp[tri]][:, :, 0], P[lp[tri]][:, :, 2] + 1) < cut.get('stem', 6.2)))).all(1)]; use = np.unique(tri); new = np.full(len(lp), -1); new[use] = np.arange(len(use)); i = lp[use]
    add('neck', 'neck', (P - N * cut.get('in', .35))[i], N[i], UV[lt[use]], new[tri], W[i], {}); g['materials'][kinds.index('neck')]['pbrMetallicRoughness'] |= {'baseColorFactor': [*(np.median(neck, 0) ** 2.2).tolist(), 1], 'roughnessFactor': .55}

def main():
    a = argparse.ArgumentParser(); [a.add_argument(x) for x in ('head', 'body', 'present', 'out')]; a.add_argument('--lod', type=int, default=1); a.add_argument('--body-lod', type=int, default=1); a.add_argument('--textures'); a.add_argument('--keep', nargs='*', default=[]); a.add_argument('--curves'); a.add_argument('--curves-share', type=float, default=1); a.add_argument('--curves-to', type=json.loads); a.add_argument('--brows'); a.add_argument('--shapes'); a.add_argument('--strips'); a.add_argument('--clothes'); a.add_argument('--whole'); a.add_argument('--scalp'); a.add_argument('--under-clothes', action='store_true'); a = a.parse_args()
    names, parent, want = skeleton(a.present); rigs = {'head': Rig(a.head), 'body': Rig(a.body)}; have = np.full((len(names), 3), np.nan)
    for rig in (rigs['body'], rigs['head']):  # the head file places the head, neck and eyes
        for i, n in enumerate(rig.names):
            if n in BONES: have[names.index(BONES[n])] = rig.rest[i, :3, 3] * rig.scale
    swap = dict(np.load(a.shapes)) if a.shapes else {}
    for side in ('Left', 'Right'):
        if f'eye{side}_centre' in swap: have[names.index(side + 'Eye')] = swap[f'eye{side}_centre'].astype(float) * rigs['head'].scale
    lost = [n for n, p in zip(names, have) if np.isnan(p).any()]
    if lost: raise SystemExit(f'Joints not found for: {", ".join(lost)}')
    turn, at = repose(names, parent, have, want)
    drop = min(at[names.index(s + 'ToeBase'), 1] - want[names.index(s + 'ToeBase'), 1] for s in ('Left', 'Right')); at[:, 1] -= drop
    out = Glb(); g = out.g; spec = json.load(open(a.textures)) if a.textures else {}
    g['nodes'] = [{'name': 'Armature', 'children': []}] + [{'name': n, 'translation': (at[i] - (at[names.index(parent[n])] if parent[n] else 0)).tolist()} for i, n in enumerate(names)]
    for i, n in enumerate(names): g['nodes'][1 + names.index(parent[n]) if parent[n] else 0].setdefault('children', []).append(1 + i)
    inv = np.tile(np.eye(4, dtype=np.float32), (len(names), 1, 1)); inv[:, :3, 3] = -at
    g['skins'] = [{'joints': [1 + i for i in range(len(names))], 'inverseBindMatrices': out.acc(inv.transpose(0, 2, 1).reshape(-1, 16), 'MAT4')}]; kinds = []; report = []
    for which, rig, lod in (('head', rigs['head'], a.lod), ('body', rigs['body'], a.body_lod))[bool(a.whole):]:
        fold = folded(rig, names); parts = [(name, kind, m, *rig.mesh(m)) for m, name, kind in rig.meshes(lod)]
        full = [(name, kind, m, *rig.mesh(m)) for m, name, kind in rig.meshes(0)] if which == 'head' and lod else []; moves = list(expressions(rig, 0)) if which == 'head' else []; worlds = {n: rig.world(d) @ np.linalg.inv(rig.rest) for n, d, _ in moves}
        for name, kind, m, P, UV, lp, lt, tri, J, w in parts:
            target = {}; other = name.split('_lod')[0]; src = next((x for x in full if x[0] == name.replace(f'lod{lod}', 'lod0')), None) if which == 'head' and lod else None
            if f'{other}_rest' in swap and which == 'head':
                fine = P if src is None else src[3]; moved = swap[f'{other}_rest'].astype(float) - fine
                if len(moved) != len(fine): raise SystemExit(f'{a.shapes}: {other} needs {len(fine)} points')
                P = P + (moved if src is None else carried({'': moved}, src, UV, lp, lt, len(P))[''])
            if kind in ('skin', 'lashes', 'teeth') and which == 'head':
                mine = f'{other}_move' in swap
                target = dict(zip(swap['names'].tolist(), swap[f'{other}_move'].astype(float))) if mine else shaped(rig, moves, worlds, *((m, P, J, w) if src is None else (src[2], src[3], src[8], src[9])))
                if not mine and 'jawOpen' in target and 'mouthClose' in target: target['mouthClose'] = target['mouthClose'] - target['jawOpen']  # worked out with the jaw open: on a shut mouth, bringing the lips together does nothing
                if src is not None: target = carried(target, src, UV, lp, lt, len(P))
            # fold the joints, keep the four strongest
            W = np.zeros((len(P), len(names))); np.add.at(W, (np.repeat(np.arange(len(P)), J.shape[1]), fold[J].ravel()), w.ravel()); top = np.argsort(-W, 1)[:, :4]; tw = np.take_along_axis(W, top, 1); tw /= tw.sum(1, keepdims=True)
            every = lp[tri]  # an outfit can show faces that the jacket hides, so every point keeps its normal
            if a.clothes and kind in ('skin', 'hands'): tri = seen(a.clothes, name, len(lp))
            elif a.under_clothes and kind in ('skin', 'hands'):
                show = [i for i, n in enumerate(names) if any(k in n for k in (('Hand', 'ForeArm') if kind == 'hands' else ('Head', 'Neck', 'Eye')))]; tri = tri[(W[:, show].sum(1) > .5)[lp[tri]].all(1)]
            if kind == 'eyes': tight = .0775 / spec.get(kind, {}).get('iris', .155); UV = .5 + (UV - .5) * tight  # Epic's iris fills twice as much of its picture as the page's eye expects, see `picture`; "iris" is its radius, as a share of the picture
            X = P * rig.scale; move = lambda v, rel: np.einsum('vk,vkij,vkj->vi', tw, turn[top], v[:, None] - have[top]) + np.einsum('vk,vki->vi', tw, at[top]) if rel else np.einsum('vk,vkij,vj->vi', tw, turn[top], v)
            Y = move(X, True); pt = every; N = normals(Y, pt)
            nx = {n: (move(d * rig.scale, False)) for n, d in target.items()}; dn = {n: normals(Y + d, pt) - N for n, d in nx.items()}
            prim = {'attributes': {'POSITION': out.acc(Y[lp].astype('f4'), 'VEC3', 34962), 'NORMAL': out.acc(N[lp].astype('f4'), 'VEC3', 34962), 'TEXCOORD_0': out.acc(np.c_[UV[lt, 0], 1 - UV[lt, 1]].astype('f4'), 'VEC2', 34962),
                    'JOINTS_0': out.acc(np.where(tw > 0, top, 0)[lp].astype('u1'), 'VEC4', 34962), 'WEIGHTS_0': out.acc(tw[lp].astype('f4'), 'VEC4', 34962)}, 'indices': out.acc(tri.ravel().astype('u2' if len(lp) < 65535 else 'u4'), 'SCALAR', 34963)}
            if target: prim['targets'] = [{'POSITION': out.sparse(d[lp], 2e-5), 'NORMAL': out.sparse(dn[n][lp], 0.02)} for n, d in nx.items()]
            if kind not in kinds:
                kinds.append(kind); mat = {'name': kind, 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': 0.5}}
                if kind == 'eyes' and kind in spec: spec[kind]['shrink'] = tight
                if kind == 'skin' and (a.brows or a.curves or a.scalp) and 'map' in spec.get(kind, {}):
                    from PIL import Image
                    spec[kind]['map'] = Image.open(spec[kind]['map']).convert('RGB'); here = X, UV, lp, lt, tri
                    if a.curves and not a.curves_to: spec[kind]['map'] = shaded(a.curves, here, spec[kind]['map'])
                    if a.scalp: spec[kind]['map'] = under(np.load(a.scalp), *(src[4:8] if src else (UV, lp, lt, tri)), spec[kind]['map'])
                    if a.brows: spec[kind]['map'] = painted(a.brows, here, spec[kind]['map'])
                if 'map' in spec.get(kind, {}): mat['pbrMetallicRoughness']['baseColorTexture'] = picture(out, spec[kind], 'map')
                if 'normal' in spec.get(kind, {}): mat['normalTexture'] = picture(out, spec[kind], 'normal')
                if 'rough' in spec.get(kind, {}): mat['pbrMetallicRoughness'] |= {'metallicRoughnessTexture': picture(out, spec[kind], 'rough'), 'roughnessFactor': 1}
                if kind in ('skin', 'hands'): mat['extras'] = {'whole': True} if a.whole else {'bounce': .16}
                if kind == 'eyes': mat['extras'] = {'opening': [.3, -.6]}  # where the page shades her lids, set by eye on a real MetaHuman; the page's own numbers left a black line under the eye
                g['materials'].append(mat)
            prim['material'] = kinds.index(kind); g['meshes'].append({'name': name, 'primitives': [prim], **({'extras': {'targetNames': list(target), 'natural': True}} if target else {})})
            g['nodes'].append({'name': name, 'mesh': len(g['meshes']) - 1, 'skin': 0}); g['nodes'][0]['children'].append(len(g['nodes']) - 1); report.append(f'{name}: {len(lp)} points, {len(tri)} triangles, {len(target)} shapes')
    if a.whole: whole(out, a, names, rigs, spec, kinds, (turn, at, have), report)
    if a.keep: keep(out, a.clothes or a.present, a.keep, names, np.zeros_like(at) if a.clothes else at - want, report, lower=json.load(open(a.textures)).get('lower', {}) if a.textures else {})
    if a.curves or a.strips: curls(out, a, names, at - have, report)
    out.save(a.out); print('\n'.join(report)); print(f'{os.path.getsize(a.out) / 1e6:.1f} MB')

if __name__ == '__main__': main()
