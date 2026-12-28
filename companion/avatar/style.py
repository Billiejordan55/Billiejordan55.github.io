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

# How the hair is worn. push: how far it is drawn to each side of the parting. sides, top, back: how thick it lies there, in metres. cap: how far from the head
# it may rise over the crown. fringe and face: loose pieces (see below). tail: the path of the tail from the tie, in centimetres (x, ahead, up).
TIED = dict(push=.80, sides=.0075, top=.0060, back=.0030, cap=(.007, .0045), part=.006, fringe=None, face=None, lift=.0045, short=330,
    tail=((-.4, -1.8, .2), (-2, -3, -2.5), (-6.8, -2.6, -6), (-8.6, -3, -12), (-7.4, -5, -18), (-6.4, -6.5, -25)), spread=1.0)
# Swept back softly from the forehead with hardly a parting, more height on top, long thin wisps beside the face, and a full, loose tail behind her right shoulder.
SOFT = dict(drape=.72, push=.80, dome=.30, sides=.0025, top=.0210, back=.0170, cap=(.024, .008), part=.001, fringe=(), lift=.0110, short=520, spread=1.75,
    face=((1, 1.02, .016, -.004, -.150, 34, .0016, .0), (1, 1.18, .030, .004, -.185, 40, .0018, 2.0), (1, 1.36, .012, .010, -.120, 26, .0014, 1.0), (-1, 1.00, .010, -.004, -.135, 30, .0016, 1.0), (-1, 1.16, .022, .004, -.165, 38, .0018, 3.0), (-1, 1.34, .014, .010, -.110, 24, .0014, .5)),
    tail=((-1.2, -1.6, .1), (-3.6, -2.6, -2.2), (-8.2, -2.2, -4.6), (-10.6, -1.4, -10), (-9.8, -2.4, -16), (-8.6, -3.4, -23)))

def style(V, F, bvh, L, lists, count, points, seed=5, look=TIED):
    """Paths (count, points, 3), groups (0 scalp, 1 tail, 2 fringe, 3 face, 4 flyaways) and how thick each hair is, 1 being a full one."""
    from scipy.interpolate import RBFInterpolator
    from scipy.spatial import cKDTree
    rng = np.random.default_rng(seed); brow, top = L['brow_line_middle'][2], L['top_of_skull'][2]; scalp, edge = lists['scalp'], lists['hairline']; ear = np.mean([L['ear_top_left'], L['ear_top_right']], axis=0) if 'ear_top_left' in L else np.array([0, -.002, brow - .013]); mid = np.array([0, (L['forehead_front'][1] + L['skull_back'][1]) / 2, brow - .015])
    # The skull without its ears, as a distance from the middle of the head in every direction.
    near = np.concatenate([scalp, edge, lists['forehead']]); near = near[np.r_[True, np.min(np.linalg.norm(near[:, None] - near[None], axis=2) + np.triu(np.ones((len(near),) * 2)), axis=1)[1:] > .002]]
    around = RBFInterpolator(unit(near - mid), np.linalg.norm(near - mid, axis=1), smoothing=1e-3); radius = lambda D: around(D.reshape(-1, 3)).reshape(D.shape[:-1])
    behind = scalp[(np.abs(scalp[:, 0]) < .012) & (scalp[:, 1] > .03)]; behind = behind[np.argsort(behind[:, 2])]; tie_z = brow - .052; TIE = np.array([0, np.interp(tie_z, behind[:, 2], behind[:, 1]) + .013, tie_z]); back = unit(TIE - mid)
    # Roots: inside the hairline, thinning out over its last few millimetres.
    hair, line = cKDTree(np.r_[scalp, edge]), cKDTree(edge)
    skinny = np.concatenate([lists[k] for k in ('forehead', 'around_ears_skin', 'neck_skin')]); skinny = skinny[line.query(skinny)[0] > .0085]; near_ = lambda A, p: A[np.argsort(np.linalg.norm(A - p, axis=1))[:4]].mean(0); inward = unit(np.array([near_(scalp, p) - near_(skinny, p) for p in edge])); bare = cKDTree(skinny)
    def on_scalp(n):
        """Closer together along the front, the temples and the nape, where one layer of hair has to cover the skin."""
        R = sample(V, F, n * 40, rng); e = depth(R); R, e = R[e > 0], e[e > 0]; near = smooth(.045, .008, e) + 1.4 * smooth(.024, .004, np.abs(R[:, 0] - PART)) * smooth(.04, -.02, R[:, 1])
        R = R[(rng.random(len(R)) < (.11 + .89 * np.clip(near, 0, 1))) & (rng.random(len(R)) < (.12 + .88 * smooth(0, .007, e)) * np.where(R[:, 2] < brow - .058, .05 + .95 * smooth(0, .016, e), 1))]; return R[np.abs(np.linalg.norm(R - mid, axis=1) - radius(unit(R - mid))) < np.where(R[:, 2] < brow - .06, .03, .006)][:n]
    def depth(R):
        """How far inside the hairline each point lies, 0 on bare skin. The edge is a little uneven, and nothing grows on the ears or beside them below the temple."""
        d, k = line.query(R, 4); w = 1 / (d ** 2 + 1e-6); e = ((R[:, None] - edge[k]) * inward[k]).sum(2); e = (e * w).sum(1) / w.sum(1); far = d[:, 0] > .014; e = np.where(far, np.where(hair.query(R)[0] < bare.query(R)[0], d[:, 0], 0), e); e = e - .0008 * (1 + np.sin(R[:, 0] * 900) * np.sin(R[:, 0] * 370 + R[:, 2] * 500 + 1))
        beside = (R[:, 1] < 0) & (R[:, 2] < brow + .001) & (np.abs(R[:, 0]) < .064) | (R[:, 1] < ear[1] + .018) & (R[:, 2] < ear[2] - .015) | (R[:, 1] < ear[1] + .018) & (R[:, 1] > ear[1] - .028) & (R[:, 2] < ear[2] + .001) & (np.abs(R[:, 0]) > .05); return np.where((hair.query(R)[0] < .016) & (e > 0) & ~beside, e, 0)
    PART = look['part']
    def flow(R, n=40):
        """The path each root's hair takes over the skull, as directions from the middle of the head."""
        d0 = unit(R - mid); x = d0[:, 0] - PART / .1; s = np.sign(x) * smooth(0, 1, np.abs(x) / (.06 + .60 * smooth(-.72, -.25, d0[:, 1])) + .25 * smooth(-.45, -.75, d0[:, 1])); front = smooth(.55, -.75, d0[:, 1]); c = d0 + back
        c[:, 0] += s * look['push'] * front ** 1.3 * (1 - .55 * np.abs(d0[:, 0])); edge_ = smooth(.016, .002, depth(R)) * smooth(-.55, -.80, d0[:, 1]); c[:, 0] *= 1 - .45 * edge_; c[:, 2] += .30 * edge_ + .10 * front - .34 * front * smooth(.3, .8, np.abs(d0[:, 0])); t = np.linspace(0, 1, n)[None, :, None]
        if 'drape' in look: w = (look['drape'] * smooth(-.30, -.72, d0[:, 1]) * smooth(1.0, .55, np.abs(d0[:, 0])))[:, None]; c = c * (1 - w) + np.stack([np.where(x < 0, -.95, .95), np.full(len(x), -.38), .30 + .35 * smooth(-.75, -.2, d0[:, 1])], 1) * w  # falls away from the parting, over the temple, and only then runs back
        return unit(d0[:, None] * (1 - t) ** 2 + 2 * t * (1 - t) * c[:, None] * .75 + back * t * t)
    def shell(D): return look['sides'] + look['top'] * smooth(look.get('dome', .25), .95 + .05 * ('dome' in look), D[..., 2]) + look['back'] * smooth(.0, .8, D[..., 1])  # how thick the hair is: close at the sides, fuller at the crown and back
    def lay(R, high, wave, n=40):
        """Places hairs on the head. high: which layer each lies in, 0 to 1. wave: (size, phase) of a slow bend."""
        D = flow(R, n); t = np.linspace(0, 1, n)[None]; lift = .0006 + shell(D) * high[:, None] * smooth(0, .20, t + .05) * (1 - .35 * smooth(.6, 1, t)); side = unit(np.cross(np.gradient(D, axis=1), D)); P = mid + D * (radius(D) + lift + wave[0][:, None] * .5 * np.sin(wave[1][:, None] + 7 * t) * smooth(.05, .4, t))[..., None]
        over = ear[2] - .070 + .078 * np.exp(-((P[..., 1] - ear[1] + .0035) / .027) ** 4) + .005 * high[:, None]; up = np.maximum(0, over - P[..., 2]) * smooth(.045, .060, np.abs(P[..., 0])) * (R[:, 2] > ear[2] - .022)[:, None]  # tucked over and behind the ear, not across it
        if up.any(): Q = P + up[..., None] * [0, 0, 1]; off = np.linalg.norm(P - mid, axis=2) - radius(D); D2 = unit(Q - mid); P = np.where(up[..., None] > 1e-5, mid + D2 * (radius(D2) + off)[..., None], P)
        P += side * (wave[0][:, None] * np.sin(wave[1][:, None] * 1.7 + 6 * t) * smooth(.05, .5, t) * smooth(1, .8, t))[..., None]
        low = np.flatnonzero(R[:, 2] < brow - .074)  # the nape: up along the neck
        for i in low:
            for k in range(n):
                w = R[i] + (TIE - R[i]) * t[0, k]; q, m, _, _ = bvh.find_nearest(Vector(w)); g = float(smooth(.045, .030, abs(w[0]))); f = bvh.ray_cast(Vector((w[0], .3, w[2])), Vector((0, -1, 0)))[0] if g else None
                if f is not None: q = q.lerp(f, g); m = m.lerp(Vector((w[0] * 8, .95, -.2)).normalized(), g).normalized()  # straight up at the back, whatever folds the neck has
                P[i, k] = np.array(q + m * float(.0006 + high[i] * .005 * math.sin(math.pi * min(1, t[0, k] * 1.05))))
        ring = unit((R - mid) - ((R - mid) @ back)[:, None] * back) * .0065; end = TIE + ring + back * .002; g = smooth(.80, 1, t)[..., None]; P = P * (1 - g) + end[:, None] * g; P[:, 0] = R; return P
    n = int(count * .60); R = on_scalp(n)
    E = sample(V, F, n * 60, rng); e = depth(E); front = (E[:, 1] < -.03) & (np.abs(E[:, 0] - PART) < .017 * rng.random(len(E)) ** .8) & (rng.random(len(E)) < .10 + .90 * smooth(0, .007, e)); low = (E[:, 1] > .012) & (E[:, 2] < brow - .058) & (rng.random(len(E)) < .05 + .95 * smooth(0, .016, e)); band = (E[:, 1] < -.02) & (E[:, 2] > brow + .004) & (rng.random(len(E)) < smooth(.0005, .005, e) * smooth(.030, .014, e)); E = np.r_[E[band & (e > 0)][:int(count * .10)], E[front & (e > 0)][:int(count * .055)], E[low & (e > 0)][:int(count * .05)]]  # more along the front of the parting, where the hair fans out, along the front hairline, and up the nape
    R = np.r_[R, E]; n = len(R); big = on_scalp(420); small = on_scalp(3200); which = lambda C: cKDTree(np.c_[C, np.sign(C[:, :1] - PART) * .02 * (C[:, 1:2] < .02)]).query(np.c_[R, np.sign(R[:, :1] - PART) * .02 * (R[:, 1:2] < .02)])[1]  # no lock spans the parting
    b, s = which(big), which(small); layer = rng.beta(1.3, 1.1, len(big)); high = np.clip(.65 * layer[b] + .35 * rng.random(n), 0, 1); wave = lambda k, size: (size * rng.uniform(.3, 1, k), rng.uniform(0, 6.3, k)); wb = wave(len(big), .0042); own = wave(n, .0007)
    H = lay(R, high, own); GB = lay(big, layer, wb); GS = lay(small, rng.random(len(small)), wave(len(small), .0024)); t = np.linspace(0, 1, 40)[None, :, None]
    loose = np.where(R[:, 2] < brow - .062, .08, 1)[:, None, None]; H += loose * (GS[s] - H) * .42 * smooth(.18, .62, t) * smooth(1.05, .8, t); H += loose * (GB[b] - H) * .42 * smooth(.16, .6, t) * smooth(1.05, .8, t)
    stray = rng.random(n) < .03; H[stray] += unit(H[stray] - mid) * (rng.uniform(.001, .005, stray.sum())[:, None] * np.sin(np.pi * np.linspace(0, 1, 40)) ** 2)[..., None]
    def close(H):
        """Keeps hair within about a centimetre of the head over the crown."""
        o = H - mid; l = np.linalg.norm(o, axis=-1); D = o / l[..., None]; base = radius(D); h = l - base; lo, up = look['cap']; k = np.where(h > lo, lo + up * np.tanh((h - lo) / up), h); g = smooth(brow + .015, brow + .035, H[..., 2]); return mid + D * (base + h + (k - h) * g)[..., None]
    H = close(H); fine = .48 + .52 * smooth(.001, .007, depth(R)); paths, groups, thin = [H], [np.zeros(n, int)], [fine]
    spread = on_scalp(6000)
    def bundle(path, many, r, group, short=(.7, 1), clumps=6, open_=.5, gather=.75, bend=.0012, start=None):
        """A soft lock along a path: hairs a little apart, drawn together in smaller clumps toward uneven tips."""
        P = np.asarray(path); m = len(P); t = np.linspace(0, 1, m); tan = unit(np.gradient(P, axis=0)); u = unit(np.cross(tan, [.3, .2, 1.0])); v = np.cross(tan, u); w = np.interp(t, *zip(*r)); mids = rng.normal(0, .55, (clumps, 2)); ph = rng.uniform(0, 6.3, (clumps, 2)); clen = rng.uniform(*short, clumps); out = np.zeros((many, m, 3))
        for i in range(many):
            k = rng.integers(clumps); a = rng.normal(0, .5, 2); j = gather * smooth(.05, .8, t); own = clen[k] * rng.uniform(.80, 1) ** 1.0; f = rng.uniform(.4, 1.4) * bend; q = rng.uniform(0, 6.3, 2)
            x = (a[0] * (1 - j) + (mids[k, 0] + a[0] * .18) * j) * w + bend * 1.6 * np.sin(ph[k, 0] + 7 * t) * t + f * np.sin(q[0] + 9 * t) * t; y = (a[1] * (1 - j) + (mids[k, 1] + a[1] * .18) * j) * w + bend * 1.6 * np.sin(ph[k, 1] + 6 * t) * t + f * np.sin(q[1] + 8 * t) * t
            Q = P + u * x[:, None] + v * y[:, None]; out[i] = np.array([np.interp(t * own, t, Q[:, c]) for c in range(3)]).T
        paths.append(close(out) if group == 0 else out); groups.append(np.full(many, group)); thin.append(np.ones(many)); return out
    # Looser locks over the top, each lying at its own height with its own bend, so the surface is broken up and not slicked down.
    U = spread[(spread[:, 2] > brow - .005) & (np.min(np.abs(spread[:, :1] - PART), axis=1) > .010)][:120]
    for k, P in enumerate(lay(U, rng.uniform(.80, 1.10, len(U)), wave(len(U), .0040))): w = rng.uniform(.0022, .0048); bundle(P, int(count * .13 / 120), [(0, w * 1.6), (.3, w), (.85, w * .8), (1, w * .5)], 0, (.9, 1), 4, bend=.0012)
    # The tail hangs behind her right shoulder, with uneven lengths.
    cm = lambda x, y, z: np.array([x, -y, z]) * .01; at = lambda x, y, z: TIE + np.array([x, -y, z]) * .01
    tail = bez([TIE - back * .004] + [at(*p) for p in look['tail']], 40); m = int(count * .135)
    for k in range(14):
        a = k * 2.4; o = np.array([math.cos(a), .5 * math.sin(a), math.sin(a) * .4]) * .0075 * math.sqrt(k / 13); g = np.linspace(0, 1, 40)[:, None]; ph = rng.uniform(0, 6.3, 3); sway = np.sin(ph[None] + g * rng.uniform(6, 11, 3)) * [.0085, .0075, 0]
        bundle(tail + (o * (.4 + 1.6 * np.sin(np.pi * g * .9)) + sway * smooth(.1, .7, g)) * look['spread'], m // 14, [(0, .0035), (.12, .0050), (.45, .0070), (.75, .0060), (1, .0034)], 1, (.42, 1), 5, gather=.8, bend=.0042)
    for i in range(260):  # the hair wound round the tie
        a = rng.uniform(0, 6.3); g = np.linspace(0, 1, 40); e1 = unit(np.cross(back, [1.0, 0, 0])); e2 = np.cross(back, e1); r = .0075 + rng.uniform(0, .0015); paths.append((TIE + back * (.001 + rng.normal(0, .0022)) + np.outer(np.cos(a + 3.5 * g), e1) * r + np.outer(np.sin(a + 3.5 * g), e2) * r)[None]); groups.append(np.array([1])); thin.append(np.ones(1))
    def skin(x, z, off):  # a point in front of the face
        q = bvh.ray_cast(Vector((x, -.5, z)), Vector((0, 1, 0)))[0]; return np.array([x, (q[1] if q is not None and q[1] < .02 else .0) - off, z])
    def root(x, z, inside=.006): d = np.array([x, -.12, z]); p = edge[np.argmin(np.linalg.norm(edge - (np.array(bvh.find_nearest(Vector(d))[0])), axis=1))]; d = unit(unit(p - mid) + unit(np.array([0, .05, .10])) * inside * 10); return np.array(bvh.ray_cast(Vector(mid + d * .3), Vector(-d))[0])
    b0 = brow
    def through(*P):
        """A smooth curve that passes through every point."""
        from scipy.interpolate import CubicSpline
        P = np.array(P); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; return CubicSpline(d, P)(np.linspace(0, d[-1], 40))
    # A few separate, soft pieces on each side of the parting. They bend outward over the temple, clear of the brow.
    for side, x0, x1, z1, end, many, wide in look['fringe'] if look['fringe'] is not None else ((1, .012, .060, .015, .002, 90, .0034), (1, .018, .0650, .010, -.050, 130, .0040), (1, .034, .067, .016, -.022, 80, .0028), (-1, .008, .059, .016, .000, 100, .0036), (-1, .014, .0650, .010, -.064, 170, .0046), (-1, .028, .067, .016, -.030, 80, .0028)):
        q = root(side * x0 + PART, b0 + .040, .026)
        if end < -.04: p = [q, skin(side * (x0 + .010), b0 + .032, .009), skin(side * .047, b0 + .0175, .011), skin(side * x1, b0 + .004, .009), skin(side * .0680, b0 - .014, .007), np.array([side * .0715, skin(side * .0680, b0 - .014, .007)[1] + .012, b0 + end])]  # falls across the temple
        else: p = [q, skin(side * (x0 * .74 + x1 * .26), b0 + .032, .008), skin(side * (x0 * .30 + x1 * .70), b0 + .021, .010), skin(side * x1, b0 + z1, .010)]; p += [np.array([side * .0745, p[-1][1] + .014, b0 + end])]
        bundle(through(*p), many, [(0, wide * 2.4), (.2, wide * 1.3), (.45, wide), (1, wide * .45)], 2, (.72, 1), 5, bend=.0013)
    # Loose pieces beside the face, each in one gentle curve that ends between the jaw and the collarbone. They come out from under the hair above the ear.
    for side, a, out, fwd, end, many, wide, tilt in look['face'] if look['face'] is not None else ((1, 1.03, .006, -.006, -.128, 300, .0040, .0), (1, 1.22, .013, .006, -.168, 260, .0036, 2.0), (-1, 1.04, .007, -.008, -.158, 320, .0042, 1.0), (-1, 1.23, .014, .006, -.118, 260, .0034, 3.0)):
        at_ = lambda e, off: (lambda d: mid + d * (radius(d[None])[0] + off))(unit(np.array([side * math.sin(a), -math.cos(a), e]))); r, r1 = at_(.36, 0), at_(.10, .007); x1 = .070 + .006 * (a > 1.2); y = r1[1]; z = b0 + end - r1[2]; o = side
        p = through(r, r1, [o * (x1 + out), y + fwd * .6, r1[2] + z * .28], [o * (x1 + out * 1.2), y + fwd * 1.4, r1[2] + z * .55], [o * (x1 + out * .15), y + fwd * 1.5, r1[2] + z * .82], [o * (x1 + out * 1.1), y + fwd * .4, r1[2] + z])
        near = spread[np.linalg.norm(spread - r, axis=1) < .011]; t = np.linspace(0, 1, 40)
        for part in range(3):  # three strands that part and meet again, each with its own length
            b = p + np.stack([np.sin(t * 7 + part * 2.1 + tilt), np.cos(t * 6 + part * 2.1 + tilt), 0 * t], 1) * (.0030 * smooth(.15, .6, t))[:, None]; k = len(paths); bundle(b, many // 3, [(0, wide * .8), (.3, wide * .8), (.55, wide * .9), (1, wide * .30)], 3, ((.50, .85), (.62, 1), (.70, 1))[part], 4, gather=.7, bend=.0019)
            if len(near): paths[k] = paths[k] + (near[rng.integers(len(near), size=many // 3)] - paths[k][:, 0])[:, None] * smooth(.34, 0, t)[None, :, None]  # rooted apart, under the top layer
    # Short loose hairs that rise a little and follow the flow.
    k = look['short']; R = on_scalp(k); k = len(R); D = lay(R, np.ones(k), wave(k, .001)); f = rng.uniform(.10, .55, k); fl = rng.uniform(.10, .24, k); t = np.linspace(0, 1, 40)
    for i in range(k):
        if R[i, 2] < brow - .03: continue
        P = np.array([np.interp(f[i] + fl[i] * t, t, D[i][:, c]) for c in range(3)]).T; o = unit(P - mid); x = unit(np.cross(np.gradient(P, axis=0), o)); P = P + o * (rng.uniform(.0010, look['lift']) * np.sin(np.pi * t * rng.uniform(.55, 1)))[:, None] + x * (rng.normal(0, .008) * np.sin(2.2 * t) ** 2)[:, None]; paths.append(P[None]); groups.append(np.array([4])); thin.append(np.full(1, .8))
    H, G = np.concatenate(paths), np.concatenate(groups)
    d = np.linalg.norm(np.diff(H, axis=1), axis=2); d = np.c_[np.zeros(len(H)), np.cumsum(d, axis=1)]
    return np.array([[np.interp(np.linspace(0, e[-1], points), e, h[:, c]) for c in range(3)] for h, e in zip(H, d)]).transpose(0, 2, 1), G, np.concatenate(thin)

def brows(L, lists, bvh, many=760, points=12, seed=4):
    """Full, soft, nearly straight eyebrows: fading at the inner end, tapering at the outer. Paths, groups (0 her left, 1 her right) and thickness."""
    from scipy.interpolate import RBFInterpolator
    rng = np.random.default_rng(seed); f = np.r_[lists['forehead'], [L[k] for k in ('brow_line_middle', 'brow_centre_left', 'brow_centre_right', 'brow_outer_left', 'brow_outer_right')]]; face = RBFInterpolator(f[:, [0, 2]], f[:, 1], smoothing=1e-7); out, groups, thin = [], [], []
    for g, side, name in ((0, 1, 'left'), (1, -1, 'right')):
        a, m, b = (L[f'brow_{k}_{name}'] for k in ('inner', 'centre', 'outer')); knots = np.array([0, .3, .58, .78, 1]); X = np.interp(knots, [0, .58, 1], [a[0], m[0], b[0]]); Z = np.array([a[2] + .0002, a[2] + .0012, m[2] + .0004, m[2] + .0001, b[2]]); from scipy.interpolate import PchipInterpolator as pc
        x, z = pc(knots, X), pc(knots, Z); tall = lambda u: np.interp(u, [0, .12, .35, .6, .8, 1], [.0066, .0086, .0090, .0074, .0046, .0010])
        n = 0
        while n < many:
            u, v = rng.uniform(0, .93), rng.uniform(-.5, .5)
            if rng.random() > (.25 + .75 * smooth(0, .16, u)) * (1 - .55 * smooth(.36, .5, abs(v))): continue
            angle = np.interp(u, [0, .10, .35, .7, 1], [68, 46, 24, 6, -12]) - v * np.interp(u, [0, .2, .6, 1], [14, 34, 30, 10]) + rng.normal(0, 5); long = rng.uniform(.0060, .0098) * np.interp(u, [0, .15, .8, 1], [.72, 1, .95, .75]); end = np.interp(u + long / abs(b[0] - a[0]), [.9, 1.06], [1, .55]); long *= end
            s = np.linspace(0, 1, points); bow = np.radians(angle - 16 * s * (.6 + v)); dx, dz = np.cumsum(np.r_[0, np.cos(bow[1:])]) * long / (points - 1), np.cumsum(np.r_[0, np.sin(bow[1:])]) * long / (points - 1); px, pz = x(u) + side * dx, z(u) + v * tall(u) + dz
            skin = [bvh.ray_cast(Vector((float(c), -.3, float(d))), Vector((0, 1, 0)))[0] for c, d in zip(px, pz)]; y = np.minimum(face(np.c_[px, pz]), [q[1] if q else 1 for q in skin]) - (.0001 + rng.uniform(.0003, .0008) * np.sin(np.pi * .62 * s)); out.append(np.c_[px, y, pz]); groups.append(g); thin.append(rng.uniform(.8, 1.15)); n += 1
    return np.array(out), np.array(groups), np.array(thin)
