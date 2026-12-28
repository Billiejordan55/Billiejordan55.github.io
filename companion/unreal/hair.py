# Turns hair drawn as plain curves (a .curves file: see `read`) into the flat strips the page draws, with the present character's hair picture.
# convert.py uses it: --curves mira.curves [--curves-share 1] [--curves-to '{"top":1.72,...}']
import struct
import numpy as np

# group: (keep one hair in, width of its strip in metres, locks of the hair picture to use, from full to fine)
KINDS = {0: (15, .0075, (0, 1, 2, 3)), 1: (9, .0065, (1, 2, 3, 4)), 2: (7, .0042, (4, 5, 6)), 3: (3, .0036, (5, 6, 7)), 4: (4, .0022, (7,))}
J4 = dict(top=1.683, brow=1.593, front=.109, back=-.083, half_width=.076)  # the head it was drawn on, in the page's axes

def read(path):  # int32 hairs, int32 points; int32 group per hair; float32 u, v per hair; float32 x (her left), y (ahead), z (up) in cm per point; float32 width per point
    b = open(path, 'rb').read(); n, k = struct.unpack('<ii', b[:8]); o = 8 + 12 * n
    if len(b) != o + 16 * n * k: raise SystemExit(f'{path}: not the size its first numbers say')
    return np.frombuffer(b, '<i4', n, 8), np.frombuffer(b, '<f4', n * k * 3, o).reshape(n, k, 3)[..., [0, 2, 1]].astype(float) / 100

def strips(path, share=1.0, to=None, points=12, seed=5):  # share below 1 keeps fewer, wider strips
    group, P = read(path); rnd = np.random.default_rng(seed)
    if to: size = lambda m: np.array([m['half_width'], m['top'] - m['brow'], m['front'] - m['back']]); low = lambda m: np.array([0, m['brow'], m['back']]); P = (P - low(J4)) * size(to) / size(J4) + low(to)
    mid = np.array([0, (to or J4)['brow'] - .015, ((to or J4)['front'] + (to or J4)['back']) / 2]); V, N, UV, C, I = [], [], [], [], []; at = 0
    for g, (each, width, locks) in KINDS.items():
        i = np.flatnonzero(group == g); i = rnd.permutation(i)[:max(1, round(len(i) / each * share))] if len(i) else i
        x = np.linspace(0, P.shape[1] - 1, points); a = np.minimum(x.astype(int), P.shape[1] - 2); f = (x - a)[None, :, None]; c = P[i][:, a] * (1 - f) + P[i][:, a + 1] * f; n = len(c)
        along = np.gradient(c, axis=1); along /= np.maximum(np.linalg.norm(along, axis=2, keepdims=True), 1e-9); out = c - mid; out /= np.linalg.norm(out, axis=2, keepdims=True)
        side = np.cross(along, out); side /= np.maximum(np.linalg.norm(side, axis=2, keepdims=True), 1e-9); t = np.linspace(0, 1, points)
        half = side * (width / 2 / share ** .7 * (1 - .65 * t ** 2) * (.25 + .75 * np.clip(t / .2, 0, 1)))[None, :, None] * rnd.uniform(.8, 1.2, (n, 1, 1)); lock = rnd.choice(locks, n)[:, None]
        edge = (c[:, 0] - mid)[:, 2] > .55 * ((to or J4)['front'] - (to or J4)['back']) / 2  # roots along the hairline get fine, soft strips
        if g == 0: half[edge] *= .6; lock[edge] = rnd.choice((4, 5, 6), (edge.sum(), 1))
        tone = np.clip(rnd.uniform(.66, 1, (n, 1, 1)) * np.array([1.04, .97, .93]), 0, 1)
        V.append(np.stack([c - half, c + half], 2).reshape(-1, 3)); N.append(np.repeat(out.reshape(-1, 3), 2, 0)); C.append(np.broadcast_to(tone[:, :, None], (n, points, 2, 3)).reshape(-1, 3))
        UV.append(np.stack([np.stack([np.broadcast_to((lock + u) / 8, (n, points)), np.broadcast_to(t, (n, points))], 2) for u in (.01, .99)], 2).reshape(-1, 2))
        q = at + (np.arange(n)[:, None] * points + np.arange(points - 1)).ravel() * 2; I.append(np.stack([q, q + 1, q + 3, q, q + 3, q + 2], 1).reshape(-1, 3)); at += n * points * 2
    return tuple(np.concatenate(x) for x in (V, N, UV, C, I))
