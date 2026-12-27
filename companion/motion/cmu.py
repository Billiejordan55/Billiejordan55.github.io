# Fits recordings from Carnegie Mellon's motion capture database (mocap.cs.cmu.edu) to her body, as input for convert.py write.
#   pip install h5py mujoco numpy
#   python motion/cmu.py <cmu_2020_dfe3e9e0.h5> <humanoid_CMU_V2020.xml> /tmp/motion
# Both files come from Google DeepMind's dm_control: storage.googleapis.com/dm_control/cmu_2020_dfe3e9e0.h5 and dm_control/locomotion/walkers/assets.
# The database may be used, changed and included in products. It may not be sold on by itself, even converted. It asks for the credit in CREDITS.txt.
# Clips are named c_<subject>_<recording>. The recordings have no fingers, so hers are computed (STILL_HANDS in scenes.js).
import os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from convert import BONES, PARENT

CLIPS = ['049_05', '049_06', '128_10', '090_06', '118_20', '013_42', '014_06', '060_03', '060_12', '061_15']
AT = {b: i for i, b in enumerate(BONES.values())}
UP = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)  # the recordings' axes (Z up) to hers (Y up, Z ahead)
# The bodies in a recording, in the file's order, which isn't the model's: it leaves out a hip and adds the front of the head.
FILE = 'root lfemur ltibia lfoot ltoes rhipjoint rfemur rtibia rfoot rtoes lowerback upperback thorax lowerneck upperneck head front lclavicle lhumerus lradius lwrist lhand lfingers lthumb rclavicle rhumerus rradius rwrist rhand rfingers rthumb'.split()
FROM = {'Hips': 'root', 'Spine': 'root', 'Spine1': 'upperback', 'Spine2': 'thorax', 'Neck': 'lowerneck', 'Head': 'head'}  # her thighs hang from Spine, so it goes with the pelvis
TOWARDS = {}  # which way each limb points, as the joint it leads to
for s, S in (('l', 'Left'), ('r', 'Right')):
    FROM.update({S + a: s + b for a, b in (('Shoulder', 'clavicle'), ('Arm', 'humerus'), ('ForeArm', 'radius'), ('Hand', 'hand'), ('UpLeg', 'femur'), ('Leg', 'tibia'), ('Foot', 'foot'), ('ToeBase', 'toes'))})
    TOWARDS.update({S + 'Arm': (S + 'ForeArm', s + 'radius'), S + 'ForeArm': (S + 'Hand', s + 'wrist'), S + 'Hand': (S + 'HandMiddle1', s + 'fingers'), S + 'UpLeg': (S + 'Leg', s + 'tibia'), S + 'Leg': (S + 'Foot', s + 'foot')})
# What can touch the floor, and how thick it is there, as in renderer/body.js.
THICK = {'ToeBase': 0.008, 'Foot': 0.1, 'Leg': 0.055, 'Hand': 0.036, 'ForeArm': 0.045}
THICK = {**{S + b: r for S in ('Left', 'Right') for b, r in THICK.items()}, 'Hips': 0.11, 'Head': 0.1, 'Spine2': 0.12}

def swing(a, b):  # the shortest turn that takes direction a to direction b
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); v = np.cross(a, b); K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + a @ b)

def matrices(q):  # w, x, y, z to rotation matrices
    w, x, y, z = np.moveaxis(q / np.linalg.norm(q, axis=-1, keepdims=True), -1, 0)
    return np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)], -1).reshape(*q.shape[:-1], 3, 3)

def smooth(x, n):  # a bell-shaped average over about n frames each side
    w = np.exp(-0.5 * (np.arange(-2 * n, 2 * n + 1) / n) ** 2); return np.convolve(np.pad(x, 2 * n, 'edge'), w / w.sum(), 'valid')

def place(D, hips, rest):  # where every joint ends up on her body
    at = {'Hips': hips}
    for b in BONES.values():
        p = PARENT[b]
        while p and p not in at: raise ValueError(b)
        if p: at[b] = at[p] + D[:, AT[p]] @ (rest[AT[b]] - rest[AT[p]])
    return at

def fit(P, Q, dt, zero, rest):
    P0, R0 = zero; at = {b: i for i, b in enumerate(FILE)}; n = int((P.shape[0] - 1) * dt * 30) + 1; x = np.minimum(np.arange(n) / 30 / dt, len(P) - 1.001); i = x.astype(int); f = (x - i)[:, None, None]
    Q = Q.copy()
    for t in range(1, len(Q)): Q[t] *= np.where((Q[t] * Q[t - 1]).sum(-1, keepdims=True) < 0, -1, 1)
    P = P[i] * (1 - f) + P[i + 1] * f; R = matrices(Q[i] * (1 - f) + Q[i + 1] * f)
    side = UP @ (P[0, at['lfemur']] - P[0, at['rfemur']]); yaw = np.arctan2(side[2], side[0]); c, s = np.cos(yaw), np.sin(yaw); turn = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]) @ UP  # she starts facing ahead
    G = rest[:, :3, 3] @ UP.T; D = np.zeros((n, len(BONES), 3, 3))
    for b in BONES.values():
        o = b if b in FROM else b[:b.index('Hand') + 4]; k = at[FROM[o]]; d = turn @ R[:, k] @ R0[FROM[o]].T
        if o in TOWARDS: mine, theirs = TOWARDS[o]; d = d @ swing(G[AT[mine]] - G[AT[o]], P0[theirs] - P0[FROM[o]])
        D[:, AT[b]] = d
    leg = lambda p, a: sum(np.linalg.norm(p(a[j + 1]) - p(a[j])) for j in (0, 1))
    size = leg(lambda b: G[AT[b]], ['LeftUpLeg', 'LeftLeg', 'LeftFoot']) / leg(lambda b: P[0, at[b]], ['lfemur', 'ltibia', 'lfoot'])
    hips = (P[:, at['root']] - P[0, at['root']] * [1, 1, 0]) @ turn.T * size
    J = place(D, hips, G)
    # Her limbs differ a little from theirs: raise or lower her so that whatever carried them carries her, and nothing goes through the floor.
    low = np.min([J[b][:, 1] - r for b, r in THICK.items()], 0); theirs = (P[:, [at[k] for k in ('ltoes', 'rtoes', 'lfoot', 'rfoot', 'lhand', 'rhand', 'lfingers', 'rfingers')], 2]).min(1)
    air = np.clip((theirs - np.percentile(theirs, 30) - 0.08) / 0.05, 0, 1)
    fix = np.interp(np.arange(n), np.flatnonzero(air == 0), -low[air == 0]); hips[:, 1] += smooth(fix, 2)
    low = low + smooth(fix, 2); dip = np.pad(np.maximum(-low, 0), 3, 'edge'); hips[:, 1] += smooth(np.max([dip[k:k + n] for k in range(7)], 0), 1)
    M = np.zeros((n, len(BONES), 4, 4), np.float32); M[..., 3, 3] = 1; M[..., :3, :3] = UP.T @ D @ UP @ rest[:, :3, :3]; M[:, 0, :3, 3] = hips @ UP
    J = place(D, hips, G)
    for b, p in J.items(): M[:, AT[b], :3, 3] = p @ UP
    return M

if __name__ == '__main__':
    import h5py, mujoco
    source, model, out = sys.argv[1:4]; m = mujoco.MjModel.from_xml_path(model); d = mujoco.MjData(m); d.qpos[:] = 0; mujoco.mj_forward(m, d)
    names = [m.body(i).name for i in range(m.nbody)]; zero = dict(zip(names, d.xpos)), dict(zip(names, d.xmat.reshape(-1, 3, 3))); rest = np.load(f'{out}/rest.npy')[0].astype(float); file = h5py.File(source, 'r')
    for c in sys.argv[4:] or CLIPS:
        w = file[f'CMU_{c}/walkers/walker_0']; get = lambda k, n: np.moveaxis(w[k][()].reshape(31, n, -1), -1, 0).astype(float)
        M = fit(get('body_positions', 3), get('body_quaternions', 4), float(file[f'CMU_{c}'].attrs['dt']), zero, rest); np.save(f'{out}/c_{c}.npy', M); print(c, len(M) / 30, 'seconds')
