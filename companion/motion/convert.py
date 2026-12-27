# Turns Microsoft Rocketbox's recorded animations (MIT) into the file the page plays (web/motions.json).
#   pip install bpy numpy
#   python motion/convert.py read <Rocketbox checkout> /tmp/motion [part parts]     (slow: opens each recording in Blender)
#   python motion/convert.py write /tmp/motion web/motions.json                     (picks the clips named in clips.txt)
# Every bone is stored as its turn from her rest pose, relative to its parent, in her own axes (X her left, Y up, Z ahead).
import base64, glob, json, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
BONES = {'Pelvis': 'Hips', 'Spine': 'Spine', 'Spine1': 'Spine1', 'Spine2': 'Spine2', 'Neck': 'Neck', 'Head': 'Head'}
PARENT = {'Hips': None, 'Spine': 'Hips', 'Spine1': 'Spine', 'Spine2': 'Spine1', 'Neck': 'Spine2', 'Head': 'Neck'}
for s, S in (('L', 'Left'), ('R', 'Right')):
    for a, b, p in (('Clavicle', 'Shoulder', 'Neck'), ('UpperArm', 'Arm', S + 'Shoulder'), ('Forearm', 'ForeArm', S + 'Arm'), ('Hand', 'Hand', S + 'ForeArm'), ('Thigh', 'UpLeg', 'Spine'), ('Calf', 'Leg', S + 'UpLeg'), ('Foot', 'Foot', S + 'Leg'), ('Toe0', 'ToeBase', S + 'Foot')): BONES[f'{s} {a}'] = S + b; PARENT[S + b] = p
    for i, f in enumerate(['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']):
        for j in range(3): BONES[f'{s} Finger{i}{j or ""}'] = f'{S}Hand{f}{j + 1}'; PARENT[f'{S}Hand{f}{j + 1}'] = f'{S}Hand{f}{j}' if j else f'{S}Hand'
ORDER = list(PARENT)

def read(src, out, part=0, parts=1):
    import bpy
    os.makedirs(out, exist_ok=True)
    files = sorted(glob.glob(f'{src}/Assets/Animations/*/[fm]_*.fbx')) + sorted(glob.glob(f'{src}/Assets/Avatars/Adults/*ale_Adult_0[17]/Export/*_facial.fbx'))
    for f in files[part::parts]:
        rest = 'Avatars' in f; base = os.path.basename(f); name = ('rest_m' if base.startswith('Male') else 'rest') if rest else base.removeprefix('f_').replace('.max.fbx', '').replace(' ', '_')  # men's recordings keep their m_
        if os.path.exists(f'{out}/{name}.npy'): continue
        bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=f)
        a = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); names = ['Bip01 ' + b for b in BONES]
        for o in list(bpy.data.objects):
            if o.type == 'MESH': bpy.data.objects.remove(o)
        if rest: M = [[a.matrix_world @ a.data.bones[b].matrix_local for b in names]]
        else:
            r = a.animation_data.action.frame_range; M = []
            for i in range(int(r[0]), int(r[1]) + 1): bpy.context.scene.frame_set(i); w = a.matrix_world.copy(); M.append([w @ a.pose.bones[b].matrix for b in names])
        np.save(f'{out}/{name}.npy', np.array(M, np.float32))

def quat(R):  # rotation matrices to x, y, z, w
    m = R.reshape(-1, 3, 3); K = np.empty((len(m), 4, 4))
    d = m[:, 0, 0], m[:, 1, 1], m[:, 2, 2]
    K[:, 0, 0] = d[0] - d[1] - d[2]; K[:, 1, 1] = d[1] - d[0] - d[2]; K[:, 2, 2] = d[2] - d[0] - d[1]; K[:, 3, 3] = sum(d)
    for i, j in ((0, 1), (0, 2), (1, 2)): K[:, i, j] = K[:, j, i] = m[:, j, i] + m[:, i, j]
    for i, (a, b) in enumerate(((2, 1), (0, 2), (1, 0))): K[:, i, 3] = K[:, 3, i] = m[:, a, b] - m[:, b, a]
    q = np.linalg.eigh(K)[1][:, :, -1]; q *= np.where(q[:, 3:] < 0, -1, 1); return q.reshape(*R.shape[:-2], 4)

def turns(M, rest):  # world matrices to (hip positions, turns relative to the parent)
    C = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float); at = {b: i for i, b in enumerate(BONES.values())}
    def pure(R): U, _, V = np.linalg.svd(R[..., :3, :3].astype(float)); return U @ V
    D = C @ pure(M) @ np.swapaxes(pure(rest), -1, -2) @ C.T
    L = np.stack([D[:, at[b]] if PARENT[b] is None else np.swapaxes(D[:, at[PARENT[b]]], -1, -2) @ D[:, at[b]] for b in ORDER], 1)
    P = lambda b: M[:, at[b], :3, 3] @ C.T
    return P('Hips'), quat(L), np.stack([P('LeftFoot'), P('RightFoot')], 1)

def beats(hips, period):  # when she lands on each beat: the low points of her hips, about `period` seconds apart
    y = hips[:, 1] - np.convolve(np.pad(hips[:, 1], 30, 'edge'), np.ones(61) / 61, 'valid'); low = -y / y.std(); P = period * 30; best = low.copy(); back = np.full(len(y), -1)
    for t in range(int(P * 0.6), len(y)):
        d = np.arange(int(P * 0.6), min(t, int(P * 1.6)) + 1); k = best[t - d] - 9 * np.log(d / P) ** 2; j = int(np.argmax(k))
        if k[j] > 0: best[t] = low[t] + k[j]; back[t] = t - d[j]
    t = int(np.argmax(best)); out = []
    while t >= 0: out.append(round(float(t) / 30, 3)); t = back[t]
    return out[::-1]

def forward(M):  # starts her on the spot facing ahead, and has her face ahead again at the end: what is missing is spread over the turning she does anyway
    at = {b: i for i, b in enumerate(BONES.values())}; side = M[:, at['LeftUpLeg'], :3, 3] - M[:, at['RightUpLeg'], :3, 3]; yaw = np.unwrap(np.arctan2(side[:, 1], side[:, 0]))
    gone = np.concatenate([[0], np.cumsum(np.abs(np.diff(yaw)))]); short = np.round((yaw[-1] - yaw[0]) / (2 * np.pi)) * 2 * np.pi - (yaw[-1] - yaw[0]); a = short * gone / max(gone[-1], 1e-6) - yaw[0]; c, s, o = np.cos(a), np.sin(a), 0 * a
    T = np.stack([c, -s, o, s, c, o, o, o, o + 1], 1).reshape(-1, 3, 3); start = np.array([[c[0], -s[0], 0], [s[0], c[0], 0], [0, 0, 1]]); hips = M[:, :1, :3, 3].astype(float); path = (hips - hips[0] * [1, 1, 0]) @ start.T
    out = M.copy(); out[..., :3, :3] = T[:, None] @ M[..., :3, :3]; out[..., :3, 3] = np.einsum('tij,tbj->tbi', T, M[..., :3, 3] - hips) + path; return out

def write(src, out, listing):
    rests = {k: np.load(f'{src}/{k}.npy') for k in ('rest', 'rest_m')}; tall = {k: turns(M, M)[0][0, 1] for k, M in rests.items()}; clips = {}; pulse = {}; travels = []; data = bytearray()
    for line in open(listing):
        line = line.split('#')[0].split()
        if not line: continue
        name, lo, hi, rate = line[0], *map(float, line[1:4]); more = line[4] if len(line) > 4 else '0'; period = float(more[5:]) if more.startswith('beat=') else 0; more = '0' if period else more
        M = np.load(f'{src}/{name}.npy'); M = M[int(lo * 30):int(hi * 30) + 1]
        if name.startswith('c_'): M = forward(M)
        if more == 'travel': travels.append(name); more = '0'
        who = 'rest_m' if name.startswith('m_') else 'rest'; hips, q, feet = turns(M, rests[who]); hips = hips * (tall['rest'] / tall[who])  # a man's steps, scaled to her legs
        stride = float(hips[-1, 2] - hips[0, 2]) if more == 'walk' else 0  # a walk is stored on the spot, with its length
        if stride: hips[:, 2] -= np.linspace(0, stride, len(M))
        else: hips[:, 2] += float(more)
        if period: pulse[name] = beats(hips, period)
        n = max(2, int(round((len(M) - 1) / 30 * rate)) + 1); t = np.linspace(0, len(M) - 1, n); i = np.minimum(t.astype(int), len(M) - 2); f = (t - i)[:, None]
        hips = hips[i] * (1 - f) + hips[i + 1] * f; b = q[i + 1] * np.where((q[i] * q[i + 1]).sum(-1, keepdims=True) < 0, -1, 1); q = q[i] * (1 - f[..., None]) + b * f[..., None]
        q /= np.linalg.norm(q, axis=-1, keepdims=True); q *= np.where(q[..., 3:] < 0, -1, 1)
        frame = np.concatenate([np.clip(hips * 8000, -32767, 32767), (q[..., :3] * 32767).reshape(n, -1)], 1).round().astype('<i2')
        clips[name] = [len(data) // frame[0].nbytes, n, round((n - 1) / ((len(M) - 1) / 30), 3)] + ([round(stride, 3)] if stride else []); data += frame.tobytes()
    json.dump({'bones': ORDER, 'clips': clips, 'beats': pulse, 'travels': travels, 'data': base64.b64encode(bytes(data)).decode()}, open(out, 'w'), separators=(',', ':'))
    print(len(clips), 'clips', round(sum(c[1] / c[2] for c in clips.values())), 'seconds', os.path.getsize(out) // 1000, 'KB')

if __name__ == '__main__':
    if sys.argv[1] == 'read': read(sys.argv[2], sys.argv[3], *map(int, sys.argv[4:6]))
    else: write(sys.argv[2], sys.argv[3], sys.argv[4] if len(sys.argv) > 4 else f'{HERE}/clips.txt')
