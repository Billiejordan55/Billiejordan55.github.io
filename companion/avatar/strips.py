# Turns single hairs (a .strands or .curves file from groom.py) into the flat strips the page draws, with the hair picture's eight locks (0 full to 7 a few hairs).
#   python avatar/strips.py in.strands out.npz [--phone]
# Metres, y up, +z ahead, her left at +x. uv.y is 0 at the root, as hair.js and skin.js expect.
import sys
import numpy as np

# group: layers of (strips, width in metres, locks, points along each). The first layer lies underneath and hides the scalp; the later ones break up its surface.
FULL = {0: [(1150, .0100, (0, 0, 1), 11), (1250, .0052, (2, 3, 3, 4), 11), (700, .0030, (5, 6, 7), 11), (2000, .0045, (4, 5, 5, 6), 9)], 1: [(150, .0065, (0, 1, 2), 12), (760, .0034, (3, 4, 5, 6), 12)], 2: [(200, .0030, (5, 6), 12)], 3: [(110, .0024, (5, 6, 7), 14)], 4: [(260, .0016, (7,), 9)]}
PHONE = {0: [(450, .0150, (0, 0, 1), 9), (380, .0085, (2, 3, 4), 9), (560, .0060, (4, 5, 5), 7)], 1: [(80, .0100, (0, 1, 2), 9), (210, .0052, (3, 4, 5), 9)], 2: [(70, .0042, (5, 6), 9)], 3: [(50, .0030, (5, 6), 10)], 4: [(80, .0020, (7,), 5)]}

def strips(path, layers=FULL, seed=4):
    with open(path, 'rb') as f: n, k = np.fromfile(f, '<i4', 2); G = np.fromfile(f, '<i4', n); np.fromfile(f, '<f4', n * 2); P = np.fromfile(f, '<f4', n * k * 3).reshape(n, k, 3)[..., [0, 2, 1]].astype(float) / 100
    rng = np.random.default_rng(seed); mid = np.array([0, P[G == 0][:, 0, 1].max() - .105, (P[G == 0][:, 0, 2].max() + P[G == 0][:, 0, 2].min()) / 2]); out, at = [[], [], [], [], []], 0; front = P[G == 0][:, 0, 2].max()
    from scipy.spatial import cKDTree
    Q, near = P.copy(), np.zeros(n)  # Q: each scalp hair averaged with its neighbours, so that wide strips form one smooth surface. near: 1 at the edge of the hair, 0 inside.
    a = np.flatnonzero(G == 0); mirror = np.sign(P[a, 0, :1]) * .025 * np.clip((P[a, 0, 2:] - front + .035) / .02, 0, 1); key = np.c_[P[a, 0], P[a, k // 3] * .7, mirror]; _, near_ = cKDTree(key).query(key, 320); Q[a] = P[a[near_]].mean(1); roots = P[a, 0]; r, j = cKDTree(roots).query(roots, 200); near[a] = np.clip(np.linalg.norm(roots[j].mean(1) - roots, axis=1) / r.mean(1) * 2.2 - .15, 0, 1)
    Q[:, 0] = P[:, 0]; Q[:, 1:4] += (P[:, 1:4] - Q[:, 1:4]) * np.array([.75, .5, .25])[None, :, None]
    o = Q[a] - mid; o /= np.linalg.norm(o, axis=2, keepdims=True); under = o * (.010 * np.clip((.015 - P[a, 0, 2]) / .03, 0, 1)[:, None] * np.sin(np.linspace(0, np.pi, k)) ** .5)[..., None]; P[a] -= under; Q[a] -= under  # hairs rooted behind the crown lie under those that come from the front
    Q[a] += o / np.linalg.norm(o, axis=2, keepdims=True) * (.0048 * np.sin(np.linspace(0, np.pi, k)) ** .7)[None, :, None] * np.clip((Q[a][..., 1:2] - mid[1] - .02) / .05, .1, 1)
    way = P[a][:, 3:k - 8:4]; full = cKDTree(way[::8].reshape(-1, 3)).query_ball_point(way.reshape(-1, 3), .010, return_length=True).reshape(len(a), -1); rare = np.zeros(n); rare[a] = (1 / np.maximum(full, 6)).max(1) ** 1.6  # hairs that cross thinly covered places are picked more often, so that no gap is left
    for g, parts in layers.items():
        have = np.flatnonzero((G == g) & ((G != 0) | (np.linalg.norm(np.diff(P, axis=1), axis=2).sum(1) > .095) & ~((P[:, 0, 1] < mid[1] - .006) & (P[:, 0, 2] > -.020))))  # hairs that start beside the tie are too short for a strip, and those right in front of the ears too coarse
        for level, (many, width, locks, m) in enumerate(parts):
            if not len(have): continue
            if g == 0 and level == len(parts) - 1: have = have[P[have, 0, 2] > front - .045]  # one more fine layer along the front hairline
            odds = rare[have] + 1e-9 if g == 0 and level < 2 else np.ones(len(have)); i = rng.choice(have, min(many, len(have)), replace=False, p=odds / odds.sum()); t = np.linspace(0, 1, m) ** (1.5 if g == 0 else 1); x = t * (k - 1); a = np.minimum(x.astype(int), k - 2); w = (x - a)[None, :, None]; keep = (0, .06, 1, .15)[level] if g == 0 else 1; S = Q[i] + (P[i] - Q[i]) * keep; c = S[:, a] * (1 - w) + S[:, a + 1] * w; n_ = len(i)
            along = np.gradient(c, t, axis=1); along /= np.linalg.norm(along, axis=2, keepdims=True) + 1e-9; axis = np.array([0, 1.0, 0]) if g in (1, 3) else None
            up = c - mid; up /= np.linalg.norm(up, axis=2, keepdims=True) + 1e-9
            up_ = up
            if g in (1, 3):  # strips that hang free face every way, so they look as full from the side as from behind
                turn = rng.uniform(0, 6.3, (n_, 1)); up = np.stack([np.cos(turn), np.zeros_like(turn), np.sin(turn)], 2) * .8 + up * .6
            side = np.cross(along, up); side /= np.linalg.norm(side, axis=2, keepdims=True) + 1e-9; up = np.cross(side, along); lock = rng.choice(locks, n_)
            wide = width * rng.uniform(.75, 1.25, n_); rim = near[i]
            if g == 0 and level == 0: c = c - up * (.0010 + .0016 * np.clip(1 - t / .22, 0, 1))[None, :, None]  # the full strips lie lowest, and start under the others
            if g == 0: c = c - up * (.0025 * np.clip(1 - t / .12, 0, 1)[None] * (c[:, :1, 2] < front - .055))[..., None]  # away from the face, roots start under the skin, so that no strip shows where it begins
            if g == 0: edge = rng.random(n_) < rim * 4; wide[edge] *= .5; lock[edge] = rng.choice((4, 5) if level == 0 else (5, 5, 6), edge.sum())
            if g == 3: c = c + (np.clip(1 - t / .4, 0, 1) ** 2)[None, :, None] * np.array([0, .006, -.026]) - up_ * (.004 * np.clip(1 - t / .4, 0, 1) ** 2)[None, :, None]  # the wisps by the face come out from under the hair
            half = side * (wide[:, None] / 2 * ((.12 if g == 0 else .5) + (.88 if g == 0 else .5) * np.clip(t / .22, 0, 1)) * (1 - .5 * t ** 2))[..., None]; tone = np.clip(rng.uniform(.85, 1.45, (n_, 1, 1)) * np.array([1.02, .97, .90]), 0, 2); flip = rng.random(n_) < .5
            root = np.full(n_, .06 if g == 0 and level == 0 else 0.); root[edge if g == 0 else slice(0)] = .005  # the picture's locks fade in at the root; start a little way along, so that no scalp shows
            u0, u1 = np.where(flip, .99, .01), np.where(flip, .01, .99)
            out[0].append(np.stack([c - half, c + half], 2).reshape(-1, 3)); out[1].append(np.repeat(up.reshape(-1, 3), 2, 0)); out[3].append(np.broadcast_to(tone[:, :, None], (n_, m, 2, 3)).reshape(-1, 3))
            out[2].append(np.stack([np.stack([np.broadcast_to((lock + u)[:, None] / 8, (n_, m)), root[:, None] + (1 - root[:, None]) * t], 2) for u in (u0, u1)], 2).reshape(-1, 2))
            q = at + (np.arange(n_)[:, None] * m + np.arange(m - 1)).ravel() * 2; out[4].append(np.stack([q, q + 1, q + 3, q, q + 3, q + 2], 1).reshape(-1, 3)); at += n_ * m * 2
    return [np.concatenate(x) for x in out]

if __name__ == '__main__':
    V, N, UV, C, I = strips(sys.argv[1], PHONE if '--phone' in sys.argv else FULL); np.savez(sys.argv[2], position=V, normal=N, uv=UV, color=C, index=I); print('triangles', len(I))
