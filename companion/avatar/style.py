# Mira's loosely tied hair, hair by hair, on a head known by measured points (used by groom.py --points). Metres, z up, face toward -y, her left at +x.
# Every hair starts at its own root inside the hairline and follows one smooth flow back and down from the parting to a low tie, so hairs run side by side
# instead of crossing. Hairs gather into small locks, and the locks into larger ones. A tail behind her shoulder, soft pieces beside the forehead and the
# face, and short loose hairs are added on top.
import math
import numpy as np
from mathutils import Vector

smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(v, float) - a) / (b - a), 0, 1))
unit = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)

def bez(P, n):
    t = np.linspace(0, 1, n); k = len(P) - 1
    return sum(math.comb(k, i) * (t ** i * (1 - t) ** (k - i))[:, None] * np.asarray(p, float) for i, p in enumerate(P))

def sample(V, F, n, rng):
    """n points spread evenly over the faces."""
    T = V[F]; area = np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1); k = rng.choice(len(F), n, p=area / area.sum()); a, b = np.sqrt(rng.random(n)), rng.random(n)
    return T[k, 0] * (1 - a)[:, None] + T[k, 1] * (a * (1 - b))[:, None] + T[k, 2] * (a * b)[:, None]

def style(V, F, bvh, L, lists, count, points, seed=5):
    """Paths (count, points, 3) and groups (0 scalp, 1 tail, 2 fringe, 3 face, 4 flyaways)."""
    from scipy.interpolate import RBFInterpolator
    from scipy.spatial import cKDTree
    rng = np.random.default_rng(seed); brow, top = L['brow_line_middle'][2], L['top_of_skull'][2]; scalp, edge = lists['scalp'], lists['hairline']; mid = np.array([0, (L['forehead_front'][1] + L['skull_back'][1]) / 2, brow - .015])
    # The skull without its ears, as a distance from the middle of the head in every direction.
    near = np.concatenate([scalp, edge, lists['forehead']]); near = near[np.r_[True, np.min(np.linalg.norm(near[:, None] - near[None], axis=2) + np.triu(np.ones((len(near),) * 2)), axis=1)[1:] > .002]]
    around = RBFInterpolator(unit(near - mid), np.linalg.norm(near - mid, axis=1), smoothing=1e-3); radius = lambda D: around(D.reshape(-1, 3)).reshape(D.shape[:-1])
    behind = scalp[(np.abs(scalp[:, 0]) < .012) & (scalp[:, 1] > .03)]; behind = behind[np.argsort(behind[:, 2])]; tie_z = brow - .052; TIE = np.array([0, np.interp(tie_z, behind[:, 2], behind[:, 1]) + .013, tie_z]); back = unit(TIE - mid)
    # Roots: inside the hairline, thinning out over its last few millimetres.
    hair, line, bare = cKDTree(np.r_[scalp, edge]), cKDTree(edge), cKDTree(np.concatenate([lists[k] for k in ('forehead', 'around_ears_skin', 'neck_skin')]))
    def on_scalp(n):
        """Closer together along the front, the temples and the nape, where one layer of hair has to cover the skin."""
        R = sample(V, F, n * 40, rng); h, b, e = hair.query(R)[0], bare.query(R)[0], line.query(R)[0]
        R, e = (lambda k: (R[k], e[k]))((h < .016) & ((h < b) | (e < rng.uniform(0, .004, len(R))))); near = smooth(.045, .008, e) + 1.4 * smooth(.024, .004, np.abs(R[:, 0] - PART)) * smooth(.04, -.02, R[:, 1])
        R = R[(rng.random(len(R)) < (.11 + .89 * np.clip(near, 0, 1))) & (rng.random(len(R)) < .35 + .65 * smooth(0, .004, e))]; return R[np.abs(np.linalg.norm(R - mid, axis=1) - radius(unit(R - mid))) < np.where(R[:, 2] < brow - .06, .03, .006)][:n]
    PART = .006
    def flow(R, n=40):
        """The path each root's hair takes over the skull, as directions from the middle of the head."""
        d0 = unit(R - mid); x = d0[:, 0] - PART / .1; s = np.sign(x) * smooth(0, 1, np.abs(x) / (.06 + .60 * smooth(-.72, -.25, d0[:, 1])) + .25 * smooth(-.45, -.75, d0[:, 1])); front = smooth(.55, -.75, d0[:, 1]); c = d0 + back
        c[:, 0] += s * .80 * front ** 1.3 * (1 - .55 * np.abs(d0[:, 0])); c[:, 2] += .10 * front - .34 * front * smooth(.3, .8, np.abs(d0[:, 0])); t = np.linspace(0, 1, n)[None, :, None]
        return unit(d0[:, None] * (1 - t) ** 2 + 2 * t * (1 - t) * c[:, None] * .75 + back * t * t)
    def shell(D): return .0075 + .0060 * smooth(.25, .95, D[..., 2]) + .0030 * smooth(.0, .8, D[..., 1])  # how thick the hair is: close at the sides, fuller at the crown and back
    def lay(R, high, wave, n=40):
        """Places hairs on the head. high: which layer each lies in, 0 to 1. wave: (size, phase) of a slow bend."""
        D = flow(R, n); t = np.linspace(0, 1, n)[None]; lift = .0006 + shell(D) * high[:, None] * smooth(0, .20, t + .05) * (1 - .35 * smooth(.6, 1, t)); side = unit(np.cross(np.gradient(D, axis=1), D)); P = mid + D * (radius(D) + lift + wave[0][:, None] * .5 * np.sin(wave[1][:, None] + 7 * t) * smooth(.05, .4, t))[..., None]
        P += side * (wave[0][:, None] * np.sin(wave[1][:, None] * 1.7 + 6 * t) * smooth(.05, .5, t) * smooth(1, .8, t))[..., None]
        low = np.flatnonzero(R[:, 2] < brow - .074)  # the nape: up along the neck
        for i in low:
            for k in range(n):
                w = R[i] + (TIE - R[i]) * t[0, k]; q, m, _, _ = bvh.find_nearest(Vector(w)); g = float(smooth(.045, .030, abs(w[0]))); f = bvh.ray_cast(Vector((w[0], .3, w[2])), Vector((0, -1, 0)))[0] if g else None
                if f is not None: q = q.lerp(f, g); m = m.lerp(Vector((w[0] * 8, .95, -.2)).normalized(), g).normalized()  # straight up at the back, whatever folds the neck has
                P[i, k] = np.array(q + m * float(.0006 + high[i] * .005 * math.sin(math.pi * min(1, t[0, k] * 1.05))))
        ring = unit((R - mid) - ((R - mid) @ back)[:, None] * back) * .0065; end = TIE + ring + back * .002; g = smooth(.80, 1, t)[..., None]; P = P * (1 - g) + end[:, None] * g; P[:, 0] = R; return P
    n = int(count * .64); R = on_scalp(n)
    E = sample(V, F, n * 60, rng); E = E[(E[:, 1] < -.03) & (np.abs(E[:, 0] - PART) < .017 * rng.random(len(E)) ** .8)]; h, b, e = hair.query(E)[0], bare.query(E)[0], line.query(E)[0]; E = E[(h < .016) & ((h < b) | (e < .003))]  # more along the front of the parting, where the hair fans out
    R = np.r_[R, E[:int(count * .055)]]; n = len(R); big = on_scalp(420); small = on_scalp(3200); which = lambda C: cKDTree(np.c_[C, np.sign(C[:, :1] - PART) * .02 * (C[:, 1:2] < .02)]).query(np.c_[R, np.sign(R[:, :1] - PART) * .02 * (R[:, 1:2] < .02)])[1]  # no lock spans the parting
    b, s = which(big), which(small); layer = rng.beta(1.3, 1.1, len(big)); high = np.clip(.65 * layer[b] + .35 * rng.random(n), 0, 1); wave = lambda k, size: (size * rng.uniform(.3, 1, k), rng.uniform(0, 6.3, k)); wb = wave(len(big), .0042); own = wave(n, .0007)
    H = lay(R, high, own); GB = lay(big, layer, wb); GS = lay(small, rng.random(len(small)), wave(len(small), .0024)); t = np.linspace(0, 1, 40)[None, :, None]
    loose = np.where(R[:, 2] < brow - .062, .08, 1)[:, None, None]; H += loose * (GS[s] - H) * .42 * smooth(.18, .62, t) * smooth(1.05, .8, t); H += loose * (GB[b] - H) * .42 * smooth(.16, .6, t) * smooth(1.05, .8, t)
    stray = rng.random(n) < .03; H[stray] += unit(H[stray] - mid) * (rng.uniform(.001, .005, stray.sum())[:, None] * np.sin(np.pi * np.linspace(0, 1, 40)) ** 2)[..., None]
    paths, groups = [H], [np.zeros(n, int)]
    spread = on_scalp(1500)
    def bundle(path, many, r, group, short=(.7, 1), clumps=6, open_=.5, gather=.75, bend=.0012, start=None):
        """A soft lock along a path: hairs a little apart, drawn together in smaller clumps toward uneven tips."""
        P = np.asarray(path); m = len(P); t = np.linspace(0, 1, m); tan = unit(np.gradient(P, axis=0)); u = unit(np.cross(tan, [.3, .2, 1.0])); v = np.cross(tan, u); w = np.interp(t, *zip(*r)); mids = rng.normal(0, .55, (clumps, 2)); ph = rng.uniform(0, 6.3, (clumps, 2)); clen = rng.uniform(*short, clumps); out = np.zeros((many, m, 3))
        for i in range(many):
            k = rng.integers(clumps); a = rng.normal(0, .5, 2); j = gather * smooth(.05, .8, t); own = clen[k] * rng.uniform(.80, 1) ** 1.0; f = rng.uniform(.4, 1.4) * bend; q = rng.uniform(0, 6.3, 2)
            x = (a[0] * (1 - j) + (mids[k, 0] + a[0] * .18) * j) * w + bend * 1.6 * np.sin(ph[k, 0] + 7 * t) * t + f * np.sin(q[0] + 9 * t) * t; y = (a[1] * (1 - j) + (mids[k, 1] + a[1] * .18) * j) * w + bend * 1.6 * np.sin(ph[k, 1] + 6 * t) * t + f * np.sin(q[1] + 8 * t) * t
            Q = P + u * x[:, None] + v * y[:, None]; out[i] = np.array([np.interp(t * own, t, Q[:, c]) for c in range(3)]).T
        paths.append(out); groups.append(np.full(many, group)); return out
    # Looser locks over the top, each lying at its own height with its own bend, so the surface is broken up and not slicked down.
    U = spread[(spread[:, 2] > brow - .005) & (np.min(np.abs(spread[:, :1] - PART), axis=1) > .010)][:120]
    for k, P in enumerate(lay(U, rng.uniform(.85, 1.25, len(U)), wave(len(U), .0050))): w = rng.uniform(.0022, .0048); bundle(P, int(count * .13 / 120), [(0, w * 1.6), (.3, w), (.85, w * .8), (1, w * .5)], 0, (.9, 1), 4, bend=.0012)
    # The tail hangs behind her right shoulder, with uneven lengths.
    cm = lambda x, y, z: np.array([x, -y, z]) * .01; at = lambda x, y, z: TIE + np.array([x, -y, z]) * .01
    tail = bez([TIE - back * .004, at(-.4, -1.8, .2), at(-2, -3, -2.5), at(-6.8, -2.6, -6), at(-8.6, -3, -12), at(-7.4, -5, -18), at(-6.4, -6.5, -25)], 40); m = int(count * .135)
    for k in range(14):
        a = k * 2.4; o = np.array([math.cos(a), .5 * math.sin(a), math.sin(a) * .4]) * .0075 * math.sqrt(k / 13); g = np.linspace(0, 1, 40)[:, None]; ph = rng.uniform(0, 6.3, 3); sway = np.sin(ph[None] + g * rng.uniform(4, 8, 3)) * [.007, .005, 0]
        bundle(tail + o * (.4 + 1.6 * np.sin(np.pi * g * .9)) + sway * smooth(.1, .7, g), m // 14, [(0, .0035), (.12, .0050), (.45, .0062), (1, .0028)], 1, (.50, 1), 7, bend=.0026)
    for i in range(260):  # the hair wound round the tie
        a = rng.uniform(0, 6.3); g = np.linspace(0, 1, 40); e1 = unit(np.cross(back, [1.0, 0, 0])); e2 = np.cross(back, e1); r = .0075 + rng.uniform(0, .0015); paths.append((TIE + back * (.001 + rng.normal(0, .0022)) + np.outer(np.cos(a + 3.5 * g), e1) * r + np.outer(np.sin(a + 3.5 * g), e2) * r)[None]); groups.append(np.array([1]))
    def skin(x, z, off):  # a point in front of the face
        q = bvh.ray_cast(Vector((x, -.5, z)), Vector((0, 1, 0)))[0]; return np.array([x, (q[1] if q is not None and q[1] < .02 else .0) - off, z])
    def root(x, z, inside=.006): d = np.array([x, -.12, z]); p = edge[np.argmin(np.linalg.norm(edge - (np.array(bvh.find_nearest(Vector(d))[0])), axis=1))]; d = unit(unit(p - mid) + unit(np.array([0, .05, .10])) * inside * 10); return np.array(bvh.ray_cast(Vector(mid + d * .3), Vector(-d))[0])
    b0 = brow
    def through(*P):
        """A smooth curve that passes through every point."""
        from scipy.interpolate import CubicSpline
        P = np.array(P); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; return CubicSpline(d, P)(np.linspace(0, d[-1], 40))
    # A few separate, soft pieces on each side of the parting. They bend outward over the temple, clear of the brow.
    for side, x0, x1, z1, end, many, wide in ((1, .012, .060, .015, .002, 90, .0034), (1, .018, .0650, .010, -.050, 130, .0040), (1, .034, .067, .016, -.022, 80, .0028), (-1, .008, .059, .016, .000, 100, .0036), (-1, .014, .0650, .010, -.064, 170, .0046), (-1, .028, .067, .016, -.030, 80, .0028)):
        q = root(side * x0 + PART, b0 + .040, .016)
        if end < -.04: p = [q, skin(side * (x0 + .010), b0 + .032, .009), skin(side * .047, b0 + .0175, .011), skin(side * x1, b0 + .004, .009), skin(side * .0680, b0 - .014, .007), np.array([side * .0715, skin(side * .0680, b0 - .014, .007)[1] + .012, b0 + end])]  # falls across the temple
        else: p = [q, skin(side * (x0 * .74 + x1 * .26), b0 + .032, .008), skin(side * (x0 * .30 + x1 * .70), b0 + .021, .010), skin(side * x1, b0 + z1, .010)]; p += [np.array([side * .0745, p[-1][1] + .014, b0 + end])]
        bundle(through(*p), many, [(0, wide * 2.4), (.2, wide * 1.3), (.45, wide), (1, wide * .45)], 2, (.72, 1), 5, bend=.0013)
    # Loose pieces beside the face, each in one gentle curve that ends between the jaw and the collarbone. They come out from under the hair above the ear.
    for side, a, out, fwd, end, many, wide in ((1, 1.04, .007, -.006, -.158, 220, .0040), (1, 1.26, .012, .006, -.120, 170, .0034), (-1, 1.06, .008, -.008, -.140, 220, .0040), (-1, 1.27, .013, .006, -.172, 200, .0038), (-1, 1.95, .010, .006, -.165, 120, .0030)):
        front = a < 1.3; at_ = lambda e, off: (lambda d: mid + d * (radius(d[None])[0] + off))(unit(np.array([side * math.sin(a), -math.cos(a), e]))); r, r1 = at_(.20 if front else .42, 0), at_(.06 if front else .24, .009); x1 = .069 + .005 * (a > 1.2) if front else .088; y = r1[1]; z = b0 + end - r1[2]; o = side
        p = through(r, r1, [o * (x1 + out), y + fwd * .6, r1[2] + z * .28], [o * (x1 + out * 1.15), y + fwd * 1.4, r1[2] + z * .55], [o * (x1 + out * .1), y + fwd * 1.5, r1[2] + z * .82], [o * (x1 + out * .9), y + fwd * .4, r1[2] + z])
        bundle(p, int(many * 1.6), [(0, wide * 1.3), (.4, wide), (1, wide * .4)], 3, (.70, 1), 5, bend=.0016)
    # Short loose hairs that rise a little and follow the flow.
    k = 330; R = on_scalp(k); k = len(R); D = lay(R, np.ones(k), wave(k, .001)); f = rng.uniform(.10, .55, k); fl = rng.uniform(.10, .24, k); t = np.linspace(0, 1, 40)
    for i in range(k):
        if R[i, 2] < brow - .03: continue
        P = np.array([np.interp(f[i] + fl[i] * t, t, D[i][:, c]) for c in range(3)]).T; o = unit(P - mid); x = unit(np.cross(np.gradient(P, axis=0), o)); P = P + o * (rng.uniform(.0015, .0075) * np.sin(np.pi * t * rng.uniform(.55, 1)))[:, None] + x * (rng.normal(0, .008) * np.sin(2.2 * t) ** 2)[:, None]; paths.append(P[None]); groups.append(np.array([4]))
    H, G = np.concatenate(paths), np.concatenate(groups)
    d = np.linalg.norm(np.diff(H, axis=1), axis=2); d = np.c_[np.zeros(len(H)), np.cumsum(d, axis=1)]
    return np.array([[np.interp(np.linspace(0, e[-1], points), e, h[:, c]) for c in range(3)] for h, e in zip(H, d)]).transpose(0, 2, 1), G
