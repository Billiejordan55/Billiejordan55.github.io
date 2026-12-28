# Mira's face: the Rocketbox head, with its expressions, laid over a face designed with MakeHuman's public domain (CC0) shapes for a woman of 25.
#   face = Face(rest_points, triangles, eyes, radius, '<MakeHuman checkout>/makehuman/data');  new_points = face(points)
# Points are in the rest pose, in Blender's axes (x to her left, -y the way she faces, z up; metres).
import glob
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.spatial import cKDTree

# How far each MakeHuman shape is applied. '@' stands for left and right.
DESIGN = {'caucasian-female-young': 1, 'universal-female-young-averagemuscle-averageweight': 1, 'female-young-averagemuscle-averageweight-idealproportions': .6,
    'head-oval': 1.0, 'head-invertedtriangular': .22, 'head-fat-decr': .42, '@-cheek-bones-incr': .25, '@-cheek-volume-incr': .45, '@-cheek-trans-up': .6, 'chin-width-decr': 1.0, 'chin-jaw-drop-decr': .05, 'chin-triangle': .35, 'chin-prominent-incr': .15,
    'nose-scale-horiz-decr': .50, 'nose-scale-vert-decr': .55, 'nose-point-up': .35, 'nose-septumangle-decr': .35, 'nose-hump-decr': .5, 'nose-point-width-decr': .5, 'nose-flaring-decr': .4, 'nose-nostrils-width-decr': .6, 'nose-width3-decr': .3, 'nose-volume-decr': .55, 'nose-scale-depth-decr': .2,
    'mouth-lowerlip-volume-incr': .75, 'mouth-upperlip-volume-incr': .75, 'mouth-scale-horiz-incr': .60, 'mouth-lowerlip-height-incr': .15, 'mouth-upperlip-height-incr': .10, 'mouth-angles-up': .90, 'mouth-cupidsbow-incr': .3,
    '@-eye-scale-incr': .95, '@-eye-height2-incr': .30, '@-eye-corner2-up': .95, 'eyebrows-trans-up': .4, 'eyebrows-trans-backward': .5, 'mouth-dimples-in': .35, '@-cheek-inner-incr': .35}

# The same places on the front of both faces (x, z): first on the Rocketbox head, then on MakeHuman's plain young woman scaled to the same eyes.
PAIRS = [((.0152, 1.6095), (.0150, 1.6103)), ((.0330, 1.6168), (.0320, 1.6170)), ((.0240, 1.6152), (.0235, 1.6153)), ((.0412, 1.6150), (.0388, 1.6166)), ((.0474, 1.6100), (.0440, 1.6110)),
    ((.0330, 1.6060), (.0310, 1.6060)), ((.0240, 1.6070), (.0235, 1.6070)), ((.0412, 1.6076), (.0392, 1.6078)), ((.0320, 1.6204), (.0320, 1.6197)), ((.0195, 1.6165), (.0195, 1.6160)), ((.0455, 1.6160), (.0445, 1.6163)),
    ((.0120, 1.6280), (.0120, 1.6275)), ((.0300, 1.6310), (.0300, 1.6305)), ((.0400, 1.6315), (.0400, 1.6310)), ((.0540, 1.6270), (.0530, 1.6265)), ((0, 1.6400), (0, 1.6400)), ((.0300, 1.6500), (.0300, 1.6500)), ((0, 1.6600), (0, 1.6600)),
    ((0, 1.6150), (0, 1.6150)), ((0, 1.6000), (0, 1.6000)), ((0, 1.5900), (0, 1.5900)), ((0, 1.5810), (0, 1.5810)), ((.0163, 1.5765), (.0160, 1.5760)), ((.0125, 1.5840), (.0120, 1.5840)), ((.0070, 1.5732), (.0093, 1.5745)), ((0, 1.5700), (0, 1.5672)),
    ((.0230, 1.5490), (.0232, 1.5470)), ((.0060, 1.5574), (.0075, 1.5572)), ((0, 1.5560), (0, 1.5556)), ((0, 1.5516), (0, 1.5500)), ((.0120, 1.5514), (.0110, 1.5510)), ((.0150, 1.5545), (.0155, 1.5542)),
    ((0, 1.5478), (0, 1.5484)), ((.0120, 1.5478), (.0110, 1.5494)), ((0, 1.5410), (0, 1.5400)), ((.0120, 1.5428), (.0120, 1.5408)), ((.0180, 1.5450), (.0180, 1.5432)), ((0, 1.5370), (0, 1.5365)), ((0, 1.5240), (0, 1.5240)), ((.0150, 1.5220), (.0140, 1.5230)),
    ((.0300, 1.5900), (.0300, 1.5900)), ((.0420, 1.5850), (.0420, 1.5850)), ((.0300, 1.5650), (.0300, 1.5650)), ((.0420, 1.5550), (.0420, 1.5550)), ((.0320, 1.5400), (.0320, 1.5400))]
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))

def makehuman(data, weights):
    V, F, G, g = [], [], [], ''
    for line in open(f'{data}/3dobjs/base.obj'):
        p = line.split()
        if not p: continue
        if p[0] == 'v': V.append([float(x) for x in p[1:4]])
        elif p[0] == 'g': g = p[1]
        elif p[0] == 'f': F.append([int(x.split('/')[0]) - 1 for x in p[1:]]); G.append(g)
    V = np.array(V)
    for name, k in weights.items():
        for n in ([name.replace('@', s) for s in 'lr'] if '@' in name else [name]):
            for line in open(glob.glob(f'{data}/targets/**/{n}.target', recursive=True)[0]):
                p = line.split()
                if p and p[0].isdigit(): V[int(p[0])] += np.array([float(x) for x in p[1:4]]) * k
    return np.c_[V[:, 0], -V[:, 2], V[:, 1]], F, G

def small_jaw(P, narrow=.18, short=.005):  # tapers the face from the cheekbones down and lifts the chin; the mouth keeps its width
    x, y, z = P.T; back = (1 - smooth(.060, .105, y)); low = 1 - smooth(1.530, 1.545, z); w = (1 - smooth(1.532, 1.600, z)) * smooth(1.478, 1.506, z) * back * np.maximum(low, smooth(.016, .040, np.abs(x)))
    return np.c_[x * (1 - narrow * w), y, z + short * (1 - smooth(1.524, 1.548, z)) * smooth(1.482, 1.510, z) * back]

def slim_head(P, k=.30):  # the base head is wide for its eyes: brings the temples, cheekbones and ears in, and leaves the features alone
    x, y, z = P.T; t = np.maximum(0, np.abs(x) - .034)
    return np.c_[x - np.sign(x) * k * t * t / (t + .012) * smooth(1.525, 1.575, z), y, z]

class Face:
    def __init__(self, rest, tri, eyes, radius, data, design=DESIGN):  # radius: of her eyeballs
        eyes = np.array(eyes); rest = np.array(rest, float); mid = eyes.mean(0); ball = lambda P: (lambda s: (s[:3], np.sqrt(s[3] + s[:3] @ s[:3])))(np.linalg.lstsq(np.c_[2 * P, np.ones(len(P))], (P ** 2).sum(1), rcond=None)[0])
        plain = {k: design[k] for k in list(design)[:3]}; meshes = []
        for w in (plain, design):
            V, F, G = makehuman(data, w); fit = [ball(V[np.unique([f for f, g in zip(F, G) if g == f'helper-{s}-eye'])]) for s in 'lr']; c = np.array([f[0] for f in fit])
            k = abs(eyes[0][0] - eyes[1][0]) / abs(c[0][0] - c[1][0]); meshes.append((V - c.mean(0)) * k + mid + [0, fit[0][1] * k - radius, 0])  # the fronts of the eyeballs meet
        self.radius = radius; body = [f for f, g in zip(F, G) if g == 'body']; T = np.array([(f[0], f[i], f[i + 1]) for f in body for i in range(1, len(f) - 1)])
        old, new = meshes; T = T[old[T][:, :, 2].min(1) > 1.42]
        tree = lambda V, T: BVHTree.FromPolygons([Vector(v) for v in V], [tuple(map(int, t)) for t in T])
        def front(bvh, x, z): h = bvh.ray_cast(Vector((x, -.4, z)), Vector((0, 1, 0))); return np.array(h[0]), h[2]
        def carry(p, i):  # the same spot on the designed face
            a, b, c = old[T[i]]; m = np.linalg.lstsq(np.c_[b - a, c - a], p - a, rcond=None)[0]; A, B, C = new[T[i]]; return A + (B - A) * m[0] + (C - A) * m[1]
        here, there, src, dst = tree(rest, tri), tree(old, T), [], []
        for (a, b) in PAIRS:
            for s in ((1, -1) if a[0] else (1,)):
                p, _ = front(here, a[0] * s, a[1]); q, i = front(there, b[0] * s, b[1]); src.append(p); dst.append(carry(q, i))
        # Everything behind the face and below the jaw stays where it is.
        still = rest[(rest[:, 1] > .035) | (rest[:, 2] < 1.485) | (rest[:, 2] > 1.70)]; still = still[np.random.default_rng(1).permutation(len(still))[:260]]
        S, D = np.array(src + list(still)), np.array(dst + list(still)); n = len(S); K = np.linalg.norm(S[:, None] - S[None], axis=2); P = np.c_[np.ones(n), S]
        A = np.block([[K + np.eye(n) * 1e-5, P], [P.T, np.zeros((4, 4))]]); self.S = S; self.W = np.linalg.solve(A, np.r_[D - S, np.zeros((4, 3))])
        # Then the open stretches of skin settle onto the designed surface: forehead, cheeks, nose and jaw, but not the rims of eyes, lips and nostrils.
        R = self.warp(rest); goal = tree(new, T); N = np.zeros_like(R); t = np.asarray(tri); fn = np.cross(R[t[:, 1]] - R[t[:, 0]], R[t[:, 2]] - R[t[:, 0]]); [np.add.at(N, t[:, i], fn) for i in range(3)]; N /= np.linalg.norm(N, axis=1)[:, None] + 1e-12
        off = np.zeros_like(R); ok = np.zeros(len(R))
        for i in np.where((rest[:, 1] < .035) & (rest[:, 2] > 1.49) & (rest[:, 2] < 1.70))[0]:
            q, m, _, d = goal.find_nearest(Vector(R[i]), .02)
            if q is not None and Vector(N[i]).dot(m) > .55: off[i] = np.array(q) - R[i]; ok[i] = 1
        x, y, z = np.abs(rest[:, 0]), rest[:, 1], rest[:, 2]; hole = lambda px, pz, rx, rz: smooth(1.0, 1.7, np.sqrt(((x - px) / rx) ** 2 + ((z - pz) / rz) ** 2))
        ok *= hole(.0315, 1.612, .017, .0075) * hole(0, 1.549, .024, .0085) * hole(.0075, 1.573, .008, .0045) * smooth(.034, .012, y) * smooth(1.492, 1.512, z) * smooth(1.70, 1.67, z) * smooth(.075, .066, x)
        E = np.r_[t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]; E = np.r_[E, E[:, ::-1]]; deg = np.bincount(E[:, 0], minlength=len(R))[:, None]; m = off * ok[:, None]
        for _ in range(6): a = np.zeros_like(m); np.add.at(a, E[:, 0], m[E[:, 1]]); m = m * .4 + a / np.maximum(deg, 1) * .6
        self.near, self.settle = cKDTree(rest), m; self.eyes = eyes
        nose, top, seam, low, corner, brow = self(np.array([front(here, *a)[0] for a in ((0, 1.5700), (.0060, 1.5574), (0, 1.5497), (0, 1.5410), (.0230, 1.5490), (.0300, 1.6310))])) * 1000
        print('millimetres: nose to lip %.1f, upper lip %.1f, lower lip %.1f, mouth %.1f, brow over pupil %.1f' % (nose[2] - top[2], top[2] - seam[2], seam[2] - low[2], corner[0] * 2, brow[2] - eyes[0][2] * 1000))
    def warp(self, P): return P + np.linalg.norm(P[:, None] - self.S[None], axis=2) @ self.W[:-4] + np.c_[np.ones(len(P)), P] @ self.W[-4:]
    def __call__(self, P):
        P = np.array(P, float); d, i = self.near.query(P, k=4); w = 1 / (d + 1e-6) ** 2; out = self.warp(P) + (self.settle[i] * (w / w.sum(1)[:, None])[..., None]).sum(1)
        out = slim_head(small_jaw(out))
        for e in self.eyes:  # lids lie on the eyeball, never inside it
            v = out - e; r = np.linalg.norm(v, axis=1); k = (r < self.radius * 1.03) & (r > self.radius * .7) & (v[:, 1] < 0); out[k] = e + v[k] / r[k][:, None] * self.radius * 1.03
        return out
