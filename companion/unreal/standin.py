# Writes a pretend MetaHuman export (head.dna, body.dna) from the present character, to test convert.py without Unreal or any of Epic's characters.
#   python unreal/standin.py assets/character-web.glb /tmp/standin [legs 1.05] [arm angle 25]
# It copies MetaHuman's layout: centimetres, its joint names, its own joint axes, arms held out, twist joints, face joints and rig controls.
# The control names come from shapes.json, so this can't show whether those names match a real character. convert.py reports any that don't.
import json, os, struct, sys
import numpy as np
import dna
from convert import BONES, HERE, euler, skeleton

src, out = sys.argv[1:3]; legs = float(sys.argv[3]) if len(sys.argv) > 3 else 1.05; lift = float(sys.argv[4]) if len(sys.argv) > 4 else 25
os.makedirs(out, exist_ok=True); rnd = np.random.default_rng(3); names, parent, P0 = skeleton(src); MH = {v: k for k, v in BONES.items()}; at = lambda n: P0[names.index(n)]
b = open(src, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; g = json.loads(b[20:20 + n]); data = b[28 + n:]
def read(i):
    x = g['accessors'][i]; t = {5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}[x['componentType']]; k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[x['type']]; o = lambda a: g['bufferViews'][a['bufferView']].get('byteOffset', 0) + a.get('byteOffset', 0)
    r = np.frombuffer(data, t, x['count'] * k, o(x)).copy() if 'bufferView' in x else np.zeros(x['count'] * k)
    r = r.reshape(-1, k) if k > 1 else r
    if 'sparse' in x: s = x['sparse']; r[np.frombuffer(data, {5121: 'u1', 5123: '<u2', 5125: '<u4'}[s['indices']['componentType']], s['count'], o(s['indices']))] = np.frombuffer(data, '<f4', s['count'] * k, o(s['values'])).reshape(-1, k)
    return r
def part(material):
    for m in g['meshes']:
        for p in m['primitives']:
            if g['materials'][p['material']]['name'] == material: yield {'P': read(p['attributes']['POSITION']).astype(float), 'UV': read(p['attributes']['TEXCOORD_0']), 'J': read(p['attributes']['JOINTS_0']).astype(int), 'W': read(p['attributes']['WEIGHTS_0']).astype(float), 'I': read(p['indices']).astype(int).reshape(-1, 3), 'T': {k: read(t['POSITION']).astype(float) for k, t in zip(m.get('extras', {}).get('targetNames', []), p.get('targets', []))}}

# MetaHuman's rest pose: arms held out further, legs of another length
turn = {k: np.eye(3) for k in names}; stretch = {k: 1.0 for k in names}
for S, s in (('Left', 1), ('Right', -1)):
    q = euler(np.array([[0, 0, s * lift]]))[0]
    for k in names:
        if k.startswith(S) and any(k[len(S):].startswith(x) for x in ('Arm', 'ForeArm', 'Hand')): turn[k] = q
    for k in ('Leg', 'Foot'): stretch[S + k] = legs
new = {}
def place(k):
    if k not in new: p = parent[k]; new[k] = at(k).copy() if p is None else place(p) + turn[p] @ (at(k) - at(p)) * stretch[k]
    return new[k]
N = np.array([place(k) for k in names]); T = np.array([turn[k] for k in names]); joints = [g['nodes'][j]['name'] for j in g['skins'][0]['joints']]; to = np.array([names.index(j) for j in joints])
def pose(p): J = to[p['J']]; w = p['W'] / p['W'].sum(1, keepdims=True); return np.einsum('vk,vkij,vkj->vi', w, T[J], p['P'][:, None] - P0[J]) + np.einsum('vk,vki->vi', w, N[J]), np.einsum('vk,vkij->vij', w, T[J]), J, w

def write(path, tree, meshes, face):  # tree: (name, parent name, position in metres)
    idx = {t[0]: i for i, t in enumerate(tree)}; ang = rnd.uniform(-80, 80, (len(tree), 3)); world = euler(ang); w = dna.BinaryStreamWriter(dna.FileStream(path, dna.FileStream.AccessMode_Write, dna.FileStream.OpenMode_Binary)); w.setName('standin'); w.setLODCount(2)
    w.setTranslationUnit(dna.TranslationUnit_cm); w.setRotationUnit(dna.RotationUnit_degrees); trans, rots = [], []
    for i, (name, p, pos) in enumerate(tree):
        j = idx[p] if p else i; R = world[i] if j == i else world[j].T @ world[i]; trans.append(list((np.array(pos) if j == i else world[j].T @ (np.array(pos) - np.array(tree[j][2]))) * 100))
        rots.append([float(np.degrees(np.arctan2(R[2, 1], R[2, 2]))), float(np.degrees(-np.arcsin(np.clip(R[2, 0], -1, 1)))), float(np.degrees(np.arctan2(R[1, 0], R[0, 0])))]); w.setJointName(i, name)
    w.setJointHierarchy([idx[p] if p else i for i, (_, p, _) in enumerate(tree)]); w.setNeutralJointTranslations([list(map(float, t)) for t in trans]); w.setNeutralJointRotations(rots)
    w.setJointIndices(0, list(range(len(tree)))); w.setLODJointMapping(0, 0); fine = [i for i, x in enumerate(meshes) if 'lod0' in x[0]]; w.setLODJointMapping(1, 0); w.setMeshIndices(0, fine); w.setLODMeshMapping(0, 0); w.setMeshIndices(1, [i for i in range(len(meshes)) if i not in fine]); w.setLODMeshMapping(1, 1)
    controls = []; owner = {}
    if face:
        for shape, mix in json.load(open(f'{HERE}/shapes.json')).items():
            for S in (('Left', 'Right') if '?' in shape else ('',)):
                m = [k.replace('@', S[:1]) for k in mix]; controls += [k for k in m if k not in controls]
                if not shape.startswith('viseme'): share = m if len(set(mix.values())) == 1 else m[:1]; owner |= {k: (shape.replace('?', S), 1 / len(share)) for k in share}
        for i, k in enumerate(controls): w.setRawControlName(i, 'CTRL_expressions.' + k); w.setBlendShapeChannelName(i, k)
        w.setBlendShapeChannelIndices(0, list(range(len(controls)))); w.setBlendShapeChannelIndices(1, []); w.setLODBlendShapeChannelMapping(0, 0); w.setLODBlendShapeChannelMapping(1, 1); w.setBlendShapeChannelLODs([len(controls), 0]); w.setBlendShapeChannelInputIndices(list(range(len(controls)))); w.setBlendShapeChannelOutputIndices(list(range(len(controls))))
        # the jaw opens with a joint, the way MetaHuman's does
        w.setJointRowCount(9 * len(tree)); w.setJointColumnCount(len(controls)); jaw = idx['FACIAL_C_Jaw']; w.setJointGroupLODs(0, [3, 3]); w.setJointGroupInputIndices(0, [controls.index('jawOpen')]); w.setJointGroupOutputIndices(0, [jaw * 9 + 3, jaw * 9 + 4, jaw * 9 + 5]); w.setJointGroupJointIndices(0, [jaw])
        axis = world[jaw].T @ np.array([1, 0, 0]); a = np.radians(12); K = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]]); R = np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K
        w.setJointGroupValues(0, [float(np.degrees(np.arctan2(R[2, 1], R[2, 2]))), float(np.degrees(-np.arcsin(R[2, 0]))), float(np.degrees(np.arctan2(R[1, 0], R[0, 0])))])
    m = 0
    for i, (name, p) in enumerate(meshes):
        w.setMeshName(i, name); w.setVertexPositions(i, (p['X'] * 100).tolist()); w.setVertexTextureCoordinates(i, np.c_[p['UV'][:, 0], 1 - p['UV'][:, 1]].tolist()); w.setVertexNormals(i, [[0.0, 0.0, 1.0]]); w.setVertexLayouts(i, [[v, v, 0] for v in range(len(p['X']))]); w.setMaximumInfluencePerVertex(i, 5)
        for f in reversed(range(len(p['I']))): w.setFaceVertexLayoutIndices(i, f, p['I'][f].tolist())
        for v in reversed(range(len(p['X']))): w.setSkinWeightsJointIndices(i, v, [idx[k] for k in p['K'][v]]); w.setSkinWeightsValues(i, v, [float(x) for x in p['V'][v]])
        if face and 'lod0' in name:  # as in Epic's files, only the finest face has shapes
            for t, (c, k) in enumerate([(c, k) for c, k in enumerate(controls) if k != 'jawOpen' and k in owner and owner[k][0] in p['T']]):
                shape, share = owner[k]; d = np.einsum('vij,vj->vi', p['R'], p['T'][shape]) * share * 100; at_ = np.flatnonzero(np.abs(d).max(1) > 1e-4)
                w.setBlendShapeChannelIndex(i, t, c); w.setBlendShapeTargetVertexIndices(i, t, at_.tolist()); w.setBlendShapeTargetDeltas(i, t, d[at_].tolist()); w.setMeshBlendShapeChannelMapping(m, i, c); m += 1
    w.write()
    if not dna.Status.isOk(): raise SystemExit(dna.Status.get().message)

SPINE = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'spine_04', 'spine_05', 'neck_01', 'neck_02', 'head']; p_ = lambda k: N[names.index(k)]; mid = lambda a, c: (p_(a) + p_(c)) / 2
core = [('root', None, np.zeros(3)), ('pelvis', 'root', p_('Hips')), ('spine_01', 'pelvis', p_('Spine')), ('spine_02', 'spine_01', mid('Spine', 'Spine1')), ('spine_03', 'spine_02', p_('Spine1')), ('spine_04', 'spine_03', mid('Spine1', 'Spine2')), ('spine_05', 'spine_04', p_('Spine2')), ('neck_01', 'spine_05', p_('Neck')), ('neck_02', 'neck_01', mid('Neck', 'Head')), ('head', 'neck_02', p_('Head'))]
jaw = p_('Head') + np.array([0, 0.02, 0.02]); face_tree = core + [('FACIAL_C_FacialRoot', 'head', p_('Head')), ('FACIAL_L_Eye', 'FACIAL_C_FacialRoot', p_('LeftEye')), ('FACIAL_R_Eye', 'FACIAL_C_FacialRoot', p_('RightEye')), ('FACIAL_C_Jaw', 'FACIAL_C_FacialRoot', jaw)]
body_tree = list(core)
for s, S in (('l', 'Left'), ('r', 'Right')):
    q = lambda k: p_(S + k); body_tree += [(f'clavicle_{s}', 'spine_05', q('Shoulder')), (f'upperarm_{s}', f'clavicle_{s}', q('Arm')), (f'upperarm_twist_01_{s}', f'upperarm_{s}', (q('Arm') + q('ForeArm')) / 2), (f'lowerarm_{s}', f'upperarm_{s}', q('ForeArm')), (f'lowerarm_twist_01_{s}', f'lowerarm_{s}', (q('ForeArm') + q('Hand')) / 2), (f'hand_{s}', f'lowerarm_{s}', q('Hand')),
        (f'thigh_{s}', 'pelvis', q('UpLeg')), (f'calf_{s}', f'thigh_{s}', q('Leg')), (f'foot_{s}', f'calf_{s}', q('Foot')), (f'ball_{s}', f'foot_{s}', q('ToeBase'))]
    for f in ('thumb', 'index', 'middle', 'ring', 'pinky'):
        up = f'hand_{s}'
        if f != 'thumb': body_tree.append((f'{f}_metacarpal_{s}', up, q('Hand') * .6 + q(f'Hand{f.capitalize()}1') * .4)); up = f'{f}_metacarpal_{s}'
        for i in (1, 2, 3): body_tree.append((f'{f}_0{i}_{s}', up, q(f'Hand{f.capitalize()}{i}'))); up = f'{f}_0{i}_{s}'

face_tree += body_tree[len(core):]  # the head file carries the shoulders too

def ready(p, face):
    X, R, J, w = pose(p); p |= {'X': X, 'R': R}; K, V = [], []
    chin = p['T'].get('jawOpen'); drop = np.linalg.norm(chin, axis=1) / max(np.linalg.norm(chin, axis=1).max(), 1e-9) if chin is not None else np.zeros(len(X))
    for v in range(len(X)):
        k, x = [], []
        for j, y in zip(J[v], w[v]):
            if y <= 0: continue
            n_ = MH[names[j]]
            if face and n_ == 'head' and drop[v] > 0.01: k += ['FACIAL_C_Jaw', 'head']; x += [y * drop[v], y * (1 - drop[v])]
            elif n_ in ('lowerarm_l', 'lowerarm_r'): k += [n_, n_.replace('lowerarm', 'lowerarm_twist_01')]; x += [y / 2, y / 2]
            else: k.append(n_); x.append(y)
        K.append(k); V.append(x)
    p |= {'K': K, 'V': V}; return p
eyes = [ready(p, True) for p in part('eyes')]; eyes.sort(key=lambda p: -p['X'][:, 0].mean())
def both(parts): return parts + [(n.replace('lod0', 'lod1'), p) for n, p in parts]
write(f'{out}/head.dna', face_tree, both([('head_lod0_mesh', ready(next(part('skin')), True)), ('eyeLeft_lod0_mesh', eyes[0]), ('eyeRight_lod0_mesh', eyes[1]), ('eyelashes_lod0_mesh', ready(next(part('lashes')), True))]), True)
write(f'{out}/body.dna', body_tree, both([('body_lod0_mesh', ready(next(part('hands')), False))]), False)
print('written', os.path.getsize(f'{out}/head.dna') // 1000, 'and', os.path.getsize(f'{out}/body.dna') // 1000, 'KB')
spec = {}
for m in g['materials']:
    if m['name'] not in ('skin', 'hands', 'eyes', 'lashes'): continue
    for key, t in (('map', m['pbrMetallicRoughness'].get('baseColorTexture')), ('normal', m.get('normalTexture'))):
        if not t: continue
        v = g['bufferViews'][g['images'][g['textures'][t['index']]['extensions']['EXT_texture_webp']['source']]['bufferView']]; f = f"{out}/{m['name']}-{key}.webp"; open(f, 'wb').write(data[v['byteOffset']:v['byteOffset'] + v['byteLength']]); spec.setdefault(m['name'], {})[key] = f
json.dump(spec, open(f'{out}/textures.json', 'w'))
