# Turns single hairs (a .strands or .curves file from groom.py) into the flat strips the page draws, with the hair picture's eight locks (0 full to 7 a few hairs).
#   python avatar/strips.py in.strands out.npz [--phone]
# Metres, y up, +z ahead, her left at +x. uv.y is 0 at the root, as hair.js and skin.js expect.
import sys
import numpy as np
from scipy.spatial import cKDTree

# For each group: layers of (strips, width in metres, locks, points along each, how much of each hair's own path is kept instead of the smooth surface).
FULL = {'scalp': [(1500, .0085, (0, 0, 1), 11, 0), (1500, .0050, (2, 3, 3, 4), 11, .10), (900, .0028, (5, 6, 7), 11, 1)], 'hairline': (3000, .0026, (4, 4, 5, 5, 6), 5), 'tail': [(220, .0070, (0, 1, 2), 13), (650, .0040, (3, 4, 5), 13)], 'face': (110, .0024, (5, 6, 7), 14), 'flyaways': (260, .0016, (7,), 9)}
PHONE = {'scalp': [(480, .0140, (0, 0, 1), 9, 0), (420, .0080, (2, 3, 4), 9, .08)], 'hairline': (850, .0044, (4, 4, 5), 4), 'tail': [(90, .0100, (0, 1, 2), 9), (170, .0060, (3, 4, 5), 9)], 'face': (50, .0030, (5, 6), 10), 'flyaways': (80, .0020, (7,), 5)}
unit = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)
ease = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

def read(path):
    with open(path, 'rb') as f: n, k = np.fromfile(f, '<i4', 2); G = np.fromfile(f, '<i4', n); np.fromfile(f, '<f4', n * 2); P = np.fromfile(f, '<f4', n * k * 3).reshape(n, k, 3)
    return G, P[..., [0, 2, 1]].astype(float) / 100

def strips(path, layers=FULL, seed=4):
    G, P = read(path); k = P.shape[1]; rng = np.random.default_rng(seed); H = P[(G == 0) & (np.linalg.norm(np.diff(P, axis=1), axis=2).sum(1) > .095)]; roots = P[G == 0][:, 0]; front = roots[:, 2].max(); mid = np.array([0, roots[:, 1].max() - .105, (front + roots[:, 2].min()) / 2]); H = H[~((H[:, 0, 1] < mid[1] - .006) & (H[:, 0, 2] > -.020))]  # without the short ones beside the tie and the coarse ones in front of the ears
    skull_tree = cKDTree(unit(roots - mid)); skull = lambda p: np.linalg.norm(roots - mid, axis=1)[skull_tree.query(unit(p - mid), 6)[1]].mean(-1)
    # The smooth surface: every hair averaged with its neighbours. Hairs rooted behind the crown lie under those that come from the front.
    t = np.linspace(0, 1, k); side_ = np.clip(H[:, 0, :1] / .004, -1, 1) * .03 * np.clip((H[:, 0, 2:] - front + .028) / .02, 0, 1); key = np.c_[H[:, 0], H[:, k // 3] * .7, side_]; o = unit(H - mid)
    H = H - o * (.010 * np.clip((.015 - H[:, 0, 2]) / .03, 0, 1)[:, None] * np.sin(np.pi * t) ** .5)[..., None]; near = cKDTree(key).query(key, 260)[1]; S = np.stack([H[near[:, j]] for j in range(0, 260, 5)]).mean(0); S[:, 0] = H[:, 0]
    for j, w in ((1, .75), (2, .5), (3, .25)): S[:, j] += (H[:, j] - S[:, j]) * w
    S += unit(S - mid) * (.0045 * np.sin(np.pi * t) ** .7)[None, :, None] * np.clip((S[..., 1:2] - mid[1] - .02) / .05, .1, 1)
    # Soft waves: neighbours bend together, so the hair moves in locks and not strand by strand.
    ph = H[:, 0, 0] * 95 + H[:, 0, 2] * 60; along = unit(np.gradient(S, axis=1)); across = unit(np.cross(along, S - mid)); wave = lambda X: X + across * (.0034 * np.sin(ph[:, None] + 9 * t) * ease(.08, .35, t) * ease(1, .75, t))[..., None] + unit(X - mid) * (.0020 * np.sin(ph[:, None] * 1.6 + 1 + 8 * t) * ease(.10, .35, t) * ease(1, .75, t))[..., None]
    S, H = wave(S), wave(H)
    r, j = cKDTree(roots).query(H[:, 0], 200); rim = np.clip(np.linalg.norm(roots[j].mean(1) - H[:, 0], axis=1) / r.mean(1) * 2.2 - .15, 0, 1)  # 1 at the edge of the hair, 0 inside
    way = H[:, 3:k - 8:4]; full = cKDTree(way[::8].reshape(-1, 3)).query_ball_point(way.reshape(-1, 3), .010, return_length=True).reshape(len(H), -1); rare = (1 / np.maximum(full, 6)).max(1) ** 1.6  # hairs that cross thinly covered places are picked more often, so that no gap is left
    out, at = [[], [], [], [], []], 0
    def add(c, up, wide, lock, root=0., tone=(.95, 1.35), s=None, taper=.12):
        nonlocal at
        n, m = c.shape[:2]; s = np.linspace(0, 1, m) if s is None else s; tan = unit(np.gradient(c, s, axis=1)); side = unit(np.cross(tan, up)); up = np.cross(side, tan); half = side * (np.broadcast_to(wide, n)[:, None] / 2 * (taper + (1 - taper) * np.clip(s / .22, 0, 1)) * (1 - .5 * s ** 2))[..., None]
        col = np.clip(rng.uniform(*tone, (n, 1, 1, 1)) * np.array([1.02, .97, .90]), 0, 2); flip = rng.random(n) < .5; v = np.broadcast_to(root + (1 - root) * s, (n, m)); u = [np.broadcast_to((lock + e)[:, None] / 8, (n, m)) for e in (np.where(flip, .99, .01), np.where(flip, .01, .99))]
        out[0].append(np.stack([c - half, c + half], 2).reshape(-1, 3)); out[1].append(np.repeat(up.reshape(-1, 3), 2, 0)); out[2].append(np.stack([np.stack([x, v], 2) for x in u], 2).reshape(-1, 2)); out[3].append(np.broadcast_to(col, (n, m, 2, 3)).reshape(-1, 3))
        q = at + (np.arange(n)[:, None] * m + np.arange(m - 1)).ravel() * 2; out[4].append(np.stack([q, q + 1, q + 3, q, q + 3, q + 2], 1).reshape(-1, 3)); at += n * m * 2
    def sample(X, s): x = s * (k - 1); a = np.minimum(x.astype(int), k - 2); w = (x - a)[None, :, None]; return X[:, a] * (1 - w) + X[:, a + 1] * w
    for level, (many, width, locks, m, own) in enumerate(layers['scalp']):
        odds = (rare if level < 2 else np.ones(len(H))) * np.where((H[:, 0, 2] > front - .062) & (rim > (.30 if level < 2 else .6)), 1e-4, 1) * (1 + .8 * (H[:, 0, 2] > front - .06)); i = rng.choice(len(H), many, replace=False, p=odds / odds.sum()); s = np.linspace(0, 1, m) ** 1.5; c = sample(S[i] + (H[i] - S[i]) * own, s); up = unit(c - mid)
        if level == 0: c = c - up * (.0010 + .0016 * np.clip(1 - s / .22, 0, 1))[None, :, None]  # the full strips lie lowest
        ahead = c[:, 0, 2] > front - .06; c = c - up * (.0025 * np.clip(1 - s / .12, 0, 1)[None] * ~ahead[:, None])[..., None]
        edge = rng.random(len(i)) < rim[i] * 4; wide = width * rng.uniform(.75, 1.25, len(i)) * np.where(edge | ahead, .62, 1); lock = rng.choice(locks, len(i)); lock[edge] = np.maximum(lock[edge], rng.choice((3, 4), edge.sum())); add(c, up, wide, lock, np.where(edge, 0, .05 if level == 0 else 0)[:, None], s=s)
    # Along the front: short fine strips that fade in and out and lie flat, so that the skin turns to hair softly and no root stands up.
    many, width, locks, m = layers['hairline']; f = np.flatnonzero((rim > .12) & (H[:, 0, 1] > mid[1] - .004) & (H[:, 0, 2] > front - .062)); i = rng.choice(f, many, replace=len(f) < many); reach = rng.uniform(.10, .40, many); s = np.linspace(0, 1, m); x = reach[:, None] * s * (k - 1); a = x.astype(int); w = (x - a)[..., None]; c = S[i[:, None], a] * (1 - w) + S[i[:, None], a + 1] * w
    up = unit(c - mid); high = np.linalg.norm(c - mid, axis=2) - skull(c); lie = .0007 + rng.uniform(0, .0012, (many, 1)) + .85 * np.maximum(high, 0) * ease(.0, .9, s); c = mid + up * (skull(c) + lie)[..., None]; tan = unit(c[:, 1] - c[:, 0]); c = c - tan[:, None] * (rng.triangular(-.001, 0, .0045, many)[:, None] * (1 - s))[..., None]; add(c, up, width * rng.uniform(.6, 1.2, many), rng.choice(locks, many), tone=(.95, 1.3), s=s, taper=.08)
    # The tail: strips laid around it like bark, so that it is lit as one round lock.
    T = P[G == 1]; core = T.mean(0)
    for level, (many, width, locks, m) in enumerate(layers['tail']): i = rng.choice(len(T), min(many, len(T)), replace=False); s = np.linspace(0, 1, m); c = sample(T[i], s); up = unit(c - sample(core[None], s) + rng.normal(0, .002, (len(i), 1, 3))); add(c, up, width * rng.uniform(.7, 1.2, len(i)), rng.choice(locks, len(i)), tone=(1.0, 1.3), taper=.5)
    many, width, locks, m = layers['face']; W = P[G == 3]; i = rng.choice(len(W), min(many, len(W)), replace=False); s = np.linspace(0, 1, m); c = sample(W[i], s); up = unit(c - mid); fade = np.clip(1 - s / .4, 0, 1) ** 2; c = c + fade[None, :, None] * np.array([0, .006, -.026]) - up * (.004 * fade)[None, :, None]; turn = rng.uniform(0, 6.3, (len(i), 1)); add(c, np.stack([np.cos(turn), 0 * turn, np.sin(turn)], 2) * .8 + up * .6, width * rng.uniform(.75, 1.25, len(i)), rng.choice(locks, len(i)), taper=.5)  # the wisps by the face come out from under the hair
    many, width, locks, m = layers['flyaways']; W = P[G == 4]; i = rng.choice(len(W), min(many, len(W)), replace=False); c = sample(W[i], np.linspace(0, 1, m)); add(c, unit(c - mid), width, rng.choice(locks, len(i)), taper=.5)
    return [np.concatenate(x) for x in out]

if __name__ == '__main__':
    V, N, UV, C, I = strips(sys.argv[1], PHONE if '--phone' in sys.argv else FULL); np.savez(sys.argv[2], position=V, normal=N, uv=UV, color=C, index=I); print('triangles', len(I))
