"""Builds the village of Hollowmere, its tavern, the bridge, the ruin and the fences, and bakes the light that falls on them.

    pip install bpy numpy pillow opencv-python-headless      (and Node, which reads the plan from src/renderer/land.js)
    python adventure/village.py web/adventure [--quick]      about 6 minutes on 4 cores; --quick is for looking at the shapes

Writes village.json (the shape: where, facing, surface, tint and which part of the tavern it is), village-light.webp (sky, lamps and bounced light; the sun itself is left to the app), village-sun.webp (where the sun reaches, for far away),
and ground-light.webp and ground-sun.webp, the same for the 100 m of ground round the tavern.
Everything is original and made of boxes, tubes and slabs. Coordinates are the app's: x to her left, y up, z the way she faces.
"""
import base64, json, math, subprocess, sys, tempfile, time
from pathlib import Path
HERE = Path(__file__).resolve().parent; sys.path[:0] = [str(HERE), str(HERE.parent / 'places')]
import bpy, cv2, numpy as np
from mathutils import Vector
import kit
from textures import SURFACES
OUT, QUICK = Path(sys.argv[1]), '--quick' in sys.argv; TMP = Path(tempfile.mkdtemp())
subprocess.run(['node', HERE / 'layout.mjs', TMP / 'plan.json', TMP / 'h.bin'], check=True); L = json.load(open(TMP / 'plan.json')); HS = np.fromfile(TMP / 'h.bin', np.float32).reshape(2, L['n'], L['n'])
def height(x, z, which=0):
    a, b = (x + L['SIDE']) / L['step'], (z + L['SIDE']) / L['step']; i, j = int(min(max(a, 0), L['n'] - 2)), int(min(max(b, 0), L['n'] - 2)); u, v = a - i, b - j; g = HS[which]
    return float((g[j, i] * (1 - u) + g[j, i + 1] * u) * (1 - v) + (g[j + 1, i] * (1 - u) + g[j + 1, i + 1] * u) * v)

LAYER = {n: i for i, (n, _) in enumerate(SURFACES)}; LAYER |= {'glow': 20, 'glass': 21}
METRES = dict(grass=3, dirt=3, forest=3, rock=2, cobble=2.6, planks=1.9, beam=1.3, plaster=3.2, stone=2.4, slates=2.6, thatch=1.6, tiles=2.2, floor=2.1, table=1.3, barrel=1, cloth=.5, bark=1, meadow=3, plain=1, cliff=3, glow=1, glass=1)
rng = np.random.default_rng(7); PART = 0; TURN = (0, 0, 0)
P, UV, LAY, TINT, PRT, F, SMOOTH = [], [], [], [], [], [], []

def face(pts, uvs, layer, tint=(1, 1, 1), smooth=False):
    n = len(P); x0, z0, a = TURN; c, s = math.cos(a), math.sin(a)
    for (x, y, z), uv in zip(pts, uvs): P.append((x0 + x * c + z * s, y, z0 - x * s + z * c) if TURN != (0, 0, 0) else (x, y, z)); UV.append(uv); LAY.append(LAYER[layer]); TINT.append(tint); PRT.append(PART)
    F.append(tuple(range(n, n + len(pts)))); SMOOTH.append(smooth)
def vary(t, by=.12): k = 1 + rng.uniform(-by, by); return tuple(min(1.6, c * k) for c in t)

FACES = {'x+': ((1, 0, 0), (0, 0, -1), (0, 1, 0)), 'x-': ((-1, 0, 0), (0, 0, 1), (0, 1, 0)), 'y+': ((0, 1, 0), (1, 0, 0), (0, 0, -1)), 'y-': ((0, -1, 0), (1, 0, 0), (0, 0, 1)), 'z+': ((0, 0, 1), (1, 0, 0), (0, 1, 0)), 'z-': ((0, 0, -1), (-1, 0, 0), (0, 1, 0))}
def box(layer, x, y, z, w, h, d, tint=(1, 1, 1), spin=(0, 0, 0), skip='', other={}, shift=None, taper=0):
    """Centred on x, z with its base at y. spin: degrees about x, y, z through its centre. other: a different surface for some sides. Grain runs along the longest side."""
    size = np.array([w, h, d], float); mid = np.array([x, y + h / 2, z]); R = np.eye(3)
    for ax, deg in enumerate(spin):
        if deg: a = math.radians(deg); c, s = math.cos(a), math.sin(a); i, j = [(1, 2), (2, 0), (0, 1)][ax]; M = np.eye(3); M[i, i] = M[j, j] = c; M[i, j] = -s; M[j, i] = s; R = M @ R
    off = rng.uniform(0, 1, 2) if shift is None else shift; long = int(size.argmax())
    for k, (n, u, v) in FACES.items():
        if k in skip.split(): continue
        lay = other.get(k, layer); m = METRES[lay]; n, u, v = map(np.array, (n, u, v)); U, V = abs(u) @ size, abs(v) @ size; grain = lay in ('beam', 'planks', 'floor', 'table', 'bark') and abs(u)[long]
        pts, uvs = [], []
        for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            p = (n + u * a + v * b) * size / 2
            if taper and p[1] > 0: p = p * [1 - taper, 1, 1 - taper]
            pts.append(R @ p + mid); s, t = a * U / 2, b * V / 2
            if lay in ('plaster', 'stone', 'cobble') and not any(spin): q = mid + p; s, t = (abs(u) @ q) * (1 if u.sum() > 0 else -1), abs(v) @ q; uvs.append((s / m, t / m))
            else: uvs.append((t / m + off[0], s / m + off[1]) if grain else (s / m + off[0], t / m + off[1]))
        face(pts, uvs, lay, tint)
def slab(layer, a, b, c, d, thick, tint=(1, 1, 1), under='planks', edge=None):
    """A sloping slab through four corners (low left, low right, high right, high left, seen from outside)."""
    a, b, c, d = map(lambda p: np.array(p, float), (a, b, c, d)); n = np.cross(b - a, d - a); n /= np.linalg.norm(n); m = METRES[layer]; w, h = np.linalg.norm(b - a), np.linalg.norm(d - a); A, B, C, D = (p + n * thick for p in (a, b, c, d))
    face([A, B, C, D], [(0, 0), (w / m, 0), (w / m, h / m), (0, h / m)], layer, tint); mu = METRES[under]; face([b, a, d, c], [(0, 0), (0, w / mu), (h / mu, w / mu), (h / mu, 0)], under, (.75, .7, .65)); e = edge or layer; me = METRES[e]
    for p, q, r, s in ((a, b, B, A), (b, c, C, B), (c, d, D, C), (d, a, A, D)): l = np.linalg.norm(q - p); face([p, q, r, s], [(0, 0), (l / me, 0), (l / me, thick / me), (0, thick / me)] if e != 'beam' else [(0, 0), (0, l / me), (thick / me, l / me), (thick / me, 0)], e, tint)
def lathe(layer, x, y, z, profile, n=12, tint=(1, 1, 1), cap=None, around=None, lie=None, capTint=None):
    """Turns a profile of (radius, height) round. lie: 'x' or 'z' lays it on its side along that axis."""
    m = METRES[layer]; long = np.r_[0, np.cumsum([math.dist(a, b) for a, b in zip(profile, profile[1:])])]; around = around or max(1, round(2 * math.pi * max(r for r, _ in profile) / m)); o = rng.uniform()
    def at(r, h, a): q = (r * math.cos(a), h, r * math.sin(a)); return (x + q[0], y + q[1], z + q[2]) if not lie else (x + q[1], y + q[0], z - q[2]) if lie == 'x' else (x + q[0], y + q[2], z - q[1])
    for i in range(len(profile) - 1):
        for k in range(n):
            a, b = k / n * 2 * math.pi, (k + 1) / n * 2 * math.pi; (r0, h0), (r1, h1) = profile[i], profile[i + 1]; ua, ub = k / n * around + o, (k + 1) / n * around + o; pts = [at(r0, h0, b), at(r0, h0, a), at(r1, h1, a), at(r1, h1, b)]; uv = [(ub, long[i] / m), (ua, long[i] / m), (ua, long[i + 1] / m), (ub, long[i + 1] / m)]
            if r1 < 1e-6: pts, uv = pts[:3], uv[:3]
            elif r0 < 1e-6: pts, uv = pts[1:], uv[1:]
            face(pts, uv, layer, tint, True)
    if cap:
        for (r, h), s in ((profile[-1], 1), (profile[0], -1)):
            if r > 1e-3: ang = [k / n * 2 * math.pi for k in range(n)][::-s]; face([at(r, h, a) for a in ang], [(r * math.cos(a) / METRES[cap] + .5, r * math.sin(a) / METRES[cap] + .5) for a in ang], cap, capTint or tint)
def tube(layer, a, b, r, n=8, tint=(1, 1, 1)):
    a, b = np.array(a, float), np.array(b, float); d = b - a; l = np.linalg.norm(d); d /= l; u = np.cross(d, [0, 1, 0] if abs(d[1]) < .9 else [1, 0, 0]); u /= np.linalg.norm(u); v = np.cross(d, u); m = METRES[layer]; o = rng.uniform()
    ring = lambda c: [c + (u * math.cos(k / n * 2 * math.pi) + v * math.sin(k / n * 2 * math.pi)) * r for k in range(n + 1)]; A, B = ring(a), ring(b)
    for k in range(n): face([A[k + 1], A[k], B[k], B[k + 1]], [((k + 1) / n * max(1, round(6.28 * r / m)) + o, 0), (k / n * max(1, round(6.28 * r / m)) + o, 0), (k / n * max(1, round(6.28 * r / m)) + o, l / m), ((k + 1) / n * max(1, round(6.28 * r / m)) + o, l / m)], layer, tint, True)
    face(B[:n][::-1], [(.5, .5)] * n, layer, tint); face(A[:n], [(.5, .5)] * n, layer, tint)
def ball(layer, x, y, z, r, tint=(1, 1, 1), flat=1, n=9): lathe(layer, x, y, z, [(r * math.sin(t * math.pi / 5) if 0 < t < 5 else 0, -r * flat * math.cos(t * math.pi / 5)) for t in range(6)], n, tint)

WOOD = (1, .92, .85); DARK = (1.0, .84, .70); IRON = (.10, .10, .11); CREAM = (.93, .88, .76); LAMPS, FLAMES = [], []
def lamp(x, y, z, watts, r=.05, colour=(1, .66, .36)): LAMPS.append((x, y, z, watts * 2.2, r, colour))
def candle(x, y, z, h=.12, watts=9, tall=.05): lathe('plain', x, y, z, [(.022, 0), (.02, h), (0, h)], 8, CREAM); FLAMES.append((x, y + h + .02, z, tall)); watts and lamp(x, y + h + .10, z, watts, .03)
def lantern(x, y, z, hang=0, watts=14):
    box('plain', x, y, z, .17, .03, .17, IRON); box('plain', x, y + .25, z, .17, .03, .17, IRON); box('plain', x, y + .28, z, .10, .05, .10, IRON); box('glow', x, y + .03, z, .115, .22, .115, (1, .62, .28))
    for a in (-1, 1):
        for b in (-1, 1): box('plain', x + a * .07, y + .03, z + b * .07, .018, .22, .018, IRON)
    if hang: box('plain', x, y + .33, z, .012, hang, .012, IRON)
    watts and lamp(x, y - .10, z, watts, .06)
def barrel(x, z, y=0, r=.3, h=.85, lie=None): t = vary((1.15, 1.05, .95)); prof = [(r * (.82 + .18 * math.sin(math.pi * k / 6)), h * k / 6) for k in range(7)]; lathe('barrel', x, y, z, prof, 16, t, cap='planks', around=2, lie=lie, capTint=(.9, .8, .7))
def crate(x, z, y=0, s=.5, turn=0):
    t = vary(WOOD); box('planks', x, y, z, s, s, s, t, (0, turn, 0)); a = math.radians(turn)
    for i in (-1, 1):
        for j in (-1, 1): u, v = i * s / 2, j * s / 2; box('beam', x + u * math.cos(a) + v * math.sin(a), y - .005, z - u * math.sin(a) + v * math.cos(a), .06, s + .01, .06, vary((1.3, 1.15, 1)), (0, turn, 0))
def sack(x, z, y=0, s=1): lathe('cloth', x, y, z, [(0, 0), (.22 * s, .02), (.27 * s, .2 * s), (.22 * s, .42 * s), (.08 * s, .52 * s), (.11 * s, .6 * s), (0, .58 * s)], 12, vary((.95, .85, .7)))
def mug(x, y, z): lathe('barrel', x, y, z, [(.045, 0), (.042, .12), (.034, .12), (.034, .09), (0, .09)], 10, (1.5, 1.3, 1.1)); box('plain', x + .055, y + .03, z, .02, .06, .014, IRON)
def bottle(x, y, z, tint, h=.26): lathe('plain', x, y, z, [(.036, 0), (.038, h * .55), (.014, h * .75), (.013, h), (0, h)], 8, tint)
def table(x, z, w, d, h=.76):
    box('table', x, h - .06, z, w, .06, d, (1, .95, .9))
    for a in (-1, 1): box('beam', x + a * (w / 2 - .22), 0, z, .10, h - .06, d * .7, DARK); box('beam', x + a * (w / 2 - .22), 0, z, .14, .07, d * .86, DARK)
    box('beam', x, .22, z, w - .4, .08, .06, DARK)
def bench(x, z, w, d=.3, h=.45):
    box('table', x, h - .05, z, w, .05, d, (.85, .8, .75))
    for a in (-1, 1): box('beam', x + a * (w / 2 - .18), 0, z, .07, h - .05, d * .8, DARK)
def text(s, x, y, z, size, tint, turn=0):
    c = bpy.data.curves.new('t', 'FONT'); c.body = s; c.size = size; c.align_x = 'CENTER'; c.resolution_u = 3; o = bpy.data.objects.new('t', c); bpy.context.scene.collection.objects.link(o); me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); a = math.radians(turn)
    for p in me.polygons: face([(x + me.vertices[i].co.x * math.cos(a), y + me.vertices[i].co.y, z - me.vertices[i].co.x * math.sin(a)) for i in p.vertices], [(.5, .5)] * len(p.vertices), 'plain', tint)
    bpy.data.objects.remove(o)

def wall(along, a, b, at, thick, y0, y1, holes=(), out='plaster', inside='plaster', outer=1, tint=(1, 1, 1)):
    """A wall along x or z from a to b, centred on `at`, with holes (from, to, bottom, top). outer: which way is outdoors."""
    xs = sorted({a, b, *[v for h in holes for v in h[:2]]}); ys = sorted({y0, y1, *[v for h in holes for v in h[2:]]})
    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            mx, my = (xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2; hole = lambda x, y: any(h[0] < x < h[1] and h[2] < y < h[3] for h in holes)
            if hole(mx, my): continue
            w, h = xs[i + 1] - xs[i], ys[j + 1] - ys[j]; ax = 'z' if along == 'x' else 'x'; other = {f"{ax}{'+' if outer > 0 else '-'}": out, f"{ax}{'-' if outer > 0 else '+'}": inside}; e = 1e-3; skip = []
            u = 'x' if along == 'x' else 'z'
            if i and not hole(xs[i] - e, my): skip.append(u + '-')
            if i < len(xs) - 2 and not hole(xs[i + 1] + e, my): skip.append(u + '+')
            if j and not hole(mx, ys[j] - e): skip.append('y-')
            if j < len(ys) - 2 and not hole(mx, ys[j + 1] + e): skip.append('y+')
            box(out, *((mx, ys[j], at, w, h, thick) if along == 'x' else (at, ys[j], mx, thick, h, w)), tint, skip=' '.join(skip), other=other)
def window(along, at, x, y0, y1, w, out=1, glass=True, shutters=(.42, .55, .50), deep=.3):
    """A framed window with diamond-free leaded bars. at: the outer face of the wall."""
    B = lambda c, y, o, ww, h, d, lay='beam', t=DARK, **k: box(lay, *((c, y, at + out * o, ww, h, d) if along == 'x' else (at + out * o, y, c, d, h, ww)), t, **k); h = y1 - y0
    for s in (-1, 1): B(x + s * (w / 2 + .03), y0 - .06, 0, .10, h + .12, .12)
    B(x, y1, 0, w + .26, .11, .14); B(x, y0 - .10, .03, w + .30, .10, .22)
    if glass: B(x, y0, .008, w, h, .02, 'glass', (.06, .08, .09))
    for k in range(1, 4): B(x - w / 2 + w * k / 4, y0, .025 if glass else -.04, .035 if k == 2 else .016, h, .03, 'beam' if k == 2 else 'plain', DARK if k == 2 else IRON)
    for k in range(1, 5): B(x, y0 + h * k / 5, .025 if glass else -.04, w, .016, .02, 'plain', IRON)
    if shutters:
        for s in (-1, 1): B(x + s * (w / 2 + .09 + w * .24), y0 - .04, .035, w * .46, h + .08, .035, 'planks', shutters)
def door(along, at, x, w, h, out=1, tint=(.9, .6, .45), open_=0):
    B = lambda c, y, o, ww, hh, d, lay='beam', t=DARK, **k: box(lay, *((c, y, at + out * o, ww, hh, d) if along == 'x' else (at + out * o, y, c, d, hh, ww)), t, **k)
    for s in (-1, 1): B(x + s * (w / 2 + .07), 0, .02, .16, h + .02, .2)
    B(x, h, .02, w + .34, .18, .22)
    if not open_:
        B(x, .02, -.04, w, h - .02, .05, 'planks', tint)
        for y in (.35, h - .45): B(x, y, -.01, w * .82, .06, .02, 'plain', IRON)
        B(x + w * .34, h * .48, .02, .05, .05, .06, 'plain', (.35, .3, .2))
    B(x, -.02, .28, w + .4, .10, .5, 'stone')
def gable(ridge, x0, x1, z0, z1, y, rise, layer, over=.45, thick=.16, wallLayer='plaster', beams=True, tint=(1, 1, 1), wtint=(1, 1, 1)):
    """A pitched roof over a rectangle, ridge along 'x' or 'z', with filled gable ends."""
    if ridge == 'x': a0, a1, b0, b1 = x0, x1, z0, z1; T = lambda a, y, b: (a, y, b)
    else: a0, a1, b0, b1 = z0, z1, x0, x1; T = lambda a, y, b: (b, y, a)
    mid, half = (b0 + b1) / 2, (b1 - b0) / 2; k = rise / half; lo, A0, A1 = y - over * k, a0 - over, a1 + over; f = 1 if ridge == 'x' else -1
    for s in (-1, 1):
        q = [T(A0, lo, mid + s * (half + over)), T(A1, lo, mid + s * (half + over)), T(A1, y + rise, mid), T(A0, y + rise, mid)]; slab(layer, *(q if s * f > 0 else [q[1], q[0], q[3], q[2]]), thick, tint)
    tube(layer if layer == 'thatch' else 'stone' if layer == 'slates' else layer, T(A0, y + rise + thick * .9, mid), T(A1, y + rise + thick * .9, mid), thick * (.9 if layer == 'thatch' else .7), 8, tuple(c * .85 for c in tint))
    for a, s in ((a0, -1), (a1, 1)):
        m = METRES[wallLayer]; pts = [T(a, y, b0), T(a, y, b1), T(a, y + rise, mid)]; uv = [(b0 / m, y / m), (b1 / m, y / m), (mid / m, (y + rise) / m)]; face(pts if s * f < 0 else pts[::-1], uv if s * f < 0 else uv[::-1], wallLayer, wtint)
        if beams:
            o = a + s * .03; B = lambda p, q, r=.075: beam(T(o, *p), T(o, *q), r)
            B((y + .05, b0 - .02), (y + .05, b1 + .02)); B((y, mid), (y + rise - .05, mid)); B((y + rise * .45, mid - half * .55), (y + rise * .45, mid + half * .55))
            for e in (-1, 1): B((y + .05, mid + e * half * .5), (y + rise * .45, mid + e * half * .2), .055)
        for e in (-1, 1): beam(T(a + s * (over - .04), lo + .02, mid + e * (half + over)), T(a + s * (over - .04), y + rise + .02, mid), .07, (.9, .8, .7))
def beam(a, b, r=.08, tint=DARK):
    """A square timber between two points."""
    a, b = np.array(a, float), np.array(b, float); d = b - a; l = np.linalg.norm(d); d /= l; u = np.cross(d, [0, 1, 0] if abs(d[1]) < .95 else [1, 0, 0]); u /= np.linalg.norm(u); v = np.cross(u, d); m = METRES['beam']; o = rng.uniform(0, 1, 2); c = [(-1, -1), (1, -1), (1, 1), (-1, 1)]; t = vary(tint)
    q = lambda e, k: e + (u * c[k % 4][0] + v * c[k % 4][1]) * r
    for k in range(4): face([q(a, k), q(b, k), q(b, k + 1), q(a, k + 1)][::-1], [(o[0], o[1]), (o[0], o[1] + l / m), (o[0] + 2 * r / m, o[1] + l / m), (o[0] + 2 * r / m, o[1])][::-1], 'beam', t)
    face([q(a, k) for k in range(4)], [(0, 0), (.1, 0), (.1, .1), (0, .1)], 'beam', t); face([q(b, k) for k in range(4)][::-1], [(0, 0), (.1, 0), (.1, .1), (0, .1)], 'beam', t)
def frame_wall(along, a, b, at, y0, y1, out, clear=(), step=1.35):
    """Timbers on the face of a wall: posts, a rail and a few braces, kept off the openings in `clear` (from, to)."""
    T = (lambda c, y: (c, y, at + out * .02)) if along == 'x' else (lambda c, y: (at + out * .02, y, c)); n = max(2, round((b - a) / step)); free = lambda c, m=.12: all(not (f - m < c < t + m) for f, t in clear)
    beam(T(a, y1 - .08), T(b, y1 - .08), .09); beam(T(a, y0 + .08), T(b, y0 + .08), .09); posts = [a + (b - a) * i / n for i in range(n + 1)]
    for i, c in enumerate(posts):
        if free(c) or i in (0, n): beam(T(c, y0), T(c, y1), .085)
    for i in range(n):
        c, d = posts[i], posts[i + 1]
        if all(t < c - .05 or f > d + .05 for f, t in clear) and i in (0, n - 1, n // 2): e = (c, d) if i < n / 2 else (d, c); beam(T(e[0] + (e[1] - e[0]) * .08, y0 + .1), T(e[0] + (e[1] - e[0]) * .92, y1 - .15), .06)
def chimney(x, z, y0, y1, w=.8, d=.8): box('stone', x, y0, z, w, y1 - y0, d); box('stone', x, y1, z, w + .16, .14, d + .16); [lathe('tiles', x + s * w * .2, y1 + .12, z, [(.11, 0), (.09, .38), (.07, .38), (0, .30)], 10, (.8, .6, .5)) for s in (-1, 1)]

# ---- the tavern ----
def tavern():
    global PART; T = L['TAVERN']; (x0, x1), (z0, z1), H, t = T['x'], T['z'], T['high'], T['thick']; D, W = T['door'], T['wide']; mx, mz = (x0 + x1) / 2, (z0 + z1) / 2
    PART = 0; m = METRES['floor']; face([(x0, 0, z1), (x1, 0, z1), (x1, 0, z0), (x0, 0, z0)], [(-z1 / m, x0 / m), (-z1 / m, x1 / m), (-z0 / m, x1 / m), (-z0 / m, x0 / m)], 'floor', (.95, .85, .75))
    wins = [(-5.2, 1.25), (-2.6, 1.25), (4.9, 1.25)]; dh = 2.15
    PART = 2; wall('x', x0, x1, z1 - t / 2, t, 0, H, [(D - W / 2, D + W / 2, 0, dh), *[(c - w / 2, c + w / 2, 1.0, 2.15) for c, w in wins]], 'stone', 'plaster', 1); box('stone', mx - 3.85, 0, z1 + .05, 6.3, .55, .12); box('stone', 4.4, 0, z1 + .05, 5.2, .55, .12)
    for c, w in wins: window('x', z1, c, 1.0, 2.15, w, 1, False, (.45, .62, .52)); window('x', z1 - t, c, 1.0, 2.15, w, -1, False, None)
    door('x', z1, D, W, dh, 1, open_=1); a = math.radians(100); box('planks', D - W / 2 - .02 + .62 * math.cos(a), .02, z1 - t - .02 - .62 * math.sin(a), 1.24, dh - .04, .06, (.9, .55, .42), (0, 100, 0))
    lantern(D + 1.0, 1.95, z1 + .28, 0, 0); lantern(D - 1.0, 1.95, z1 + .28, 0, 0); [box('plain', D + s, 2.30, z1 + .14, .02, .02, .3, IRON) for s in (-1, 1)]
    for c in (-6.2, 3.1, 6.1): box('planks', c, 2.02, z1 - t - .13, .7, .035, .22, DARK); [mug(c + q, 2.055, z1 - t - .13) for q in (-.2, 0, .2)]
    PART = 3; wall('x', x0, x1, z0 + t / 2, t, 0, H, [(-3.9, -2.7, 1.1, 2.1)], 'stone', 'plaster', -1); window('x', z0, -3.3, 1.1, 2.1, 1.2, -1, False)
    for y in (1.15, 1.55, 1.95): box('table', 4.45, y, z0 + t + .16, 4.5, .04, .3, (.8, .7, .6))
    for y in (1.19, 1.59, 1.99):
        x = 2.4
        while x < 6.5:
            k = rng.integers(0, 5); g = [(.12, .26, .13), (.30, .13, .06), (.35, .33, .26), (.10, .14, .22), (.45, .30, .12)][k]; mug(x, y, z0 + t + .15) if rng.random() < .3 else bottle(x, y, z0 + t + .15 + rng.uniform(-.04, .04), g, rng.uniform(.2, .32)); x += rng.uniform(.12, .22)
    for x in (2.2, 4.45, 6.7): box('beam', x, 0, z0 + t + .16, .07, 2.35, .32, DARK)
    for k, x in enumerate((-1.05, -.05, .95)): barrel(x, z0 + t + .75, .62, .34, .8, 'z'); box('plain', x, .55, z0 + t + .82, .03, .05, .08, (.5, .38, .15))
    box('beam', -.05, .0, z0 + t + .42, 2.9, .26, .62, DARK); barrel(-.55, z0 + t + .75, 1.22, .34, .8, 'z'); barrel(.45, z0 + t + .75, 1.22, .34, .8, 'z')
    PART = 4; wall('z', z0 + t, z1 - t, x0 + t / 2, t, 0, H, [], 'stone', 'plaster', -1)
    # hearth: a stone mouth with a timber lintel, and the breast above it
    hx, hz = x0 + t, -17.6; box('stone', hx + .5, 0, hz - 1.2, 1.0, 1.35, .5, (.9, .85, .8)); box('stone', hx + .5, 0, hz + 1.2, 1.0, 1.35, .5, (.9, .85, .8)); box('stone', hx + .06, 0, hz, .1, 1.35, 1.9, (.22, .19, .17)); box('beam', hx + .56, 1.33, hz, 1.12, .26, 3.1, (.7, .55, .45)); box('stone', hx + .38, 1.59, hz, .76, H - 1.59, 2.3); box('stone', hx + .62, 0, hz, 1.24, .07, 2.9, (.8, .78, .75))
    for i, (a, b) in enumerate((((.32, .16, -.42), (.55, .18, .40)), ((.60, .17, -.36), (.34, .18, .44)), ((.45, .30, -.30), (.47, .32, .28)))): tube('bark', (hx + a[0], a[1], hz + a[2]), (hx + b[0], b[1], hz + b[2]), .075, 8, (.35, .28, .24))
    box('glow', hx + .45, .08, hz, .5, .05, .8, (1, .25, .04)); [box('plain', hx + q, .07, hz + s * .5, .5 if q == .45 else .03, .16 if q == .45 else .3, .03, IRON) for s in (-1, 1) for q in (.45, .75)]
    for q in (-1.0, -.4, .3, .95): candle(hx + .75, 1.59, hz + q, rng.uniform(.08, .2), 0)
    tube('plain', (hx + .4, 1.0, hz), (hx + .4, .72, hz), .008, 6, IRON); lathe('plain', hx + .4, .42, hz, [(0, 0), (.14, .03), (.2, .14), (.18, .26), (.2, .29), (.16, .28), (0, .2)], 14, IRON)
    FLAMES.append((hx + .45, .16, hz, .62)); lamp(hx + .8, .5, hz, 230, .28, (1, .50, .20))
    box('planks', hx + .06, 1.75, -14.35, .05, .8, 1.1, (.6, .4, .3)); box('cloth', hx + .10, 1.80, -14.35, .02, .7, 1.0, (.55, .12, .10))
    PART = 5; wall('z', z0 + t, z1 - t, x1 - t / 2, t, 0, H, [(-16.1, -14.7, 1.0, 2.15)], 'stone', 'plaster', 1); window('z', x1, -15.4, 1.0, 2.15, 1.4, 1, False, (.45, .62, .52)); window('z', x1 - t, -15.4, 1.0, 2.15, 1.4, -1, False, None)
    s = x1 - t - .05; lathe('table', s, 1.75, -17.3, [(0, 0), (.36, 0), (.34, .05), (0, .07)], 18, (.8, .35, .22)) if False else None
    for z in (-13.9, -17.25): box('beam', s, 1.7, z, .06, .34, .10, DARK); box('plain', s - .10, 1.80, z, .14, .02, .05, IRON); candle(s - .14, 1.82, z, .12, 10)
    PART = 0  # the stairs, which lead to the ceiling and stop there
    for k in range(9): box('table', -6.2, k * .30, -19.75 - k * .23, .95, .05, .27, (.8, .7, .6)); k and box('planks', -6.2, k * .30 - .28, -19.64 - k * .23, .95, .28, .03, DARK)
    beam((-5.7, .02, -19.6), (-5.7, 2.6, -21.65), .07); beam((-5.7, .95, -19.6), (-5.7, 3.05, -21.3), .035); beam((-5.7, 0, -19.6), (-5.7, 1.05, -19.6), .05)
    # furniture
    table(-4.4, -14.9, 1.8, .9); bench(-4.4, -14.17, 1.8); bench(-4.4, -15.63, 1.8); table(4.25, -15.15, 1.8, .9); bench(4.25, -14.42, 1.8); bench(4.25, -15.88, 1.8); lathe('table', -4.4, 0, -17.6, [(.26, 0), (.26, .04), (.05, .06), (.05, .60), (.34, .62), (.35, .66), (0, .66)], 18, (.95, .9, .85))
    for x, y, z in ((-4.9, .76, -14.7), (-4.0, .76, -15.1), (4.6, .76, -15.3), (3.8, .76, -14.95), (-4.5, .66, -17.45), (3.0, 1.12, -18.4), (5.6, 1.12, -18.45), (5.8, 1.12, -18.3)): mug(x, y, z)
    for x, y, z in ((-4.4, .76, -14.9), (4.2, .76, -15.15), (-4.3, .66, -17.7), (4.0, 1.12, -18.4)): lathe('plain', x, y, z, [(.075, 0), (.08, .015), (0, .012)], 12, (.4, .3, .13)); candle(x, y + .012, z, .13, 16)
    for x, z in ((-4.65, -15.0), (4.5, -15.0)): lathe('plain', x, .76, z, [(.10, 0), (.13, .02), (0, .012)], 14, (.55, .42, .3)); ball('thatch', x, .81, z, .075, (.75, .5, .3), .7)
    box('table', 4.4, 1.06, -18.42, 4.75, .06, .72, (1.05, 1, .95)); box('planks', 4.4, 0, -18.42, 4.55, 1.06, .56, (.9, .66, .5)); box('table', 2.4, 1.06, -19.4, .72, .06, 2.3, (1.05, 1, .95)); box('planks', 2.4, 0, -19.4, .52, 1.06, 2.2, (.9, .66, .5)); [box('beam', x, .02, -18.12, .09, 1.0, .06, DARK) for x in np.linspace(2.2, 6.6, 6)]; box('beam', 4.4, .12, -18.02, 4.6, .05, .07, (.5, .4, .2))
    for x in (3.2, 4.4, 5.6): lathe('table', x, 0, -17.55, [(.17, 0), (.05, .05), (.045, .66), (.17, .68), (.17, .72), (0, .72)], 14, (.8, .7, .6))
    # the settle by the fire: high-backed, looking at the flames
    box('table', -3.10, .40, -17.6, .5, .05, 2.3, (.85, .8, .75)); box('planks', -2.86, 0, -17.6, .06, 1.35, 2.4, (.95, .7, .52)); [box('planks', -3.08, 0, -17.6 + s * 1.2, .5, .78, .05, (.95, .7, .52)) for s in (-1, 1)]; box('planks', -3.32, 0, -17.6, .04, .40, 2.3, (.9, .66, .5)); box('beam', -2.86, 1.33, -17.6, .10, .07, 2.5, DARK); box('cloth', -3.10, .445, -17.6, .44, .035, 2.2, (.60, .16, .12))
    box('cloth', -4.35, .004, -17.6, 1.35, .012, 2.6, (.50, .13, .11)); box('cloth', -4.35, .008, -17.6, 1.1, .012, 2.3, (.75, .55, .32)); box('cloth', -4.35, .012, -17.6, .95, .012, 2.1, (.42, .12, .12))
    barrel(6.2, -13.75); barrel(6.25, -14.3 - 5.6, 0); crate(6.2, -20.75, 0, .5, 8); sack(-6.2, -13.75); sack(-5.75, -13.6, 0, .85)
    PART = 1; box('planks', mx, H, mz, x1 - x0, .06, z1 - z0, (.85, .66, .52)); [box('beam', x, H - .17, mz, .16, .19, z1 - z0 - .1, (.6, .47, .38)) for x in np.arange(x0 + .9, x1, 1.22)]; box('beam', mx, H - .33, -17.2, x1 - x0 - .1, .22, .26, (.55, .43, .34))
    for x, z in ((1.0, -15.4), (-1.2, -19.2)):  # wheel chandeliers
        for k in range(12): a, b = k / 12 * 2 * math.pi, (k + 1) / 12 * 2 * math.pi; beam((x + .5 * math.cos(a), 2.42, z + .5 * math.sin(a)), (x + .5 * math.cos(b), 2.42, z + .5 * math.sin(b)), .03)
        beam((x - .5, 2.42, z), (x + .5, 2.42, z), .022); beam((x, 2.42, z - .5), (x, 2.42, z + .5), .022); [tube('plain', (x + .5 * math.cos(a), 2.43, z + .5 * math.sin(a)), (x, 2.92, z), .006, 5, IRON) for a in (0, 2.09, 4.19)]
        for k in range(6): a = k / 6 * 2 * math.pi + .3; candle(x + .5 * math.cos(a), 2.44, z + .5 * math.sin(a), .09, 0)
        lamp(x, 2.62, z, 85, .35)
    # upstairs: it leans out over the street a little
    j = .4; Y = H + .06; X0, X1, Z0, Z1 = x0 - .1, x1 + .1, z0, z1 + j; H2 = 2.5; up = [(-5.4, 1.2), (-2.2, 1.2), (1.0, 1.2), (4.2, 1.2)]
    box('beam', mx, Y - .22, z1 + j / 2 - .02, x1 - x0 + .2, .22, j + .1, DARK); [box('beam', x, Y - .20, z1 + j / 2 + .04, .15, .18, j + .25, (.5, .4, .32)) for x in np.arange(x0 + .3, x1, .95)]
    box('plaster', mx, Y, (Z0 + Z1) / 2, X1 - X0, H2, Z1 - Z0, skip='y- y+')
    for c, w in up: window('x', Z1, c, Y + .75, Y + 1.85, w, 1, True, (.45, .62, .52)); window('x', Z0, c, Y + .75, Y + 1.85, w, -1, True, None)
    for x, o in ((X0, -1), (X1, 1)): [window('z', x, z, Y + .75, Y + 1.85, 1.2, o) for z in (-19.4, -15.4)]; frame_wall('z', Z0, Z1, x, Y, Y + H2, o, [(-20.6, -18.2), (-16.6, -14.2)])
    frame_wall('x', X0, X1, Z1, Y, Y + H2, 1, [(c - 1.15, c + 1.15) for c, _ in up]); frame_wall('x', X0, X1, Z0, Y, Y + H2, -1, [(c - .7, c + .7) for c, _ in up])
    gable('x', X0, X1, Z0, Z1, Y + H2, 3.6, 'tiles', .55, tint=(.95, 1, 1)); chimney(x0 + .7, hz, Y + H2 + .5, Y + H2 + 4.6, 1.0, 1.5)
    for x in (-3.4, 3.4): # dormers
        z = Z1 - 1.1; box('plaster', x, Y + H2 + .55, z, 1.5, 1.25, 1.6, skip='y-'); window('x', z + .8, x, Y + H2 + .75, Y + H2 + 1.6, .8, 1, True, None); beam((x - .75, Y + H2 + .5, z + .8), (x - .75, Y + H2 + 1.8, z + .8), .06); beam((x + .75, Y + H2 + .5, z + .8), (x + .75, Y + H2 + 1.8, z + .8), .06); gable('z', x - .75, x + .75, z - 1.6, z + .8, Y + H2 + 1.8, .85, 'tiles', .22, .1, beams=False, tint=(.95, 1, 1))
    # its sign
    S = (D + 2.55, z1 + 1.05); beam((S[0], H - .32, z1), (S[0], H - .32, z1 + 1.75), .05); beam((S[0], H - .95, z1 + .05), (S[0], H - .36, z1 + .7), .04); [tube('plain', (S[0], H - .35, S[1] + q), (S[0], H - .58, S[1] + q), .008, 5, IRON) for q in (-.4, .4)]
    box('planks', S[0], H - 1.35, S[1], .06, .78, 1.05, (.42, .60, .48)); [box('beam', S[0], H - 1.38 + q, S[1], .09, .06, 1.12, DARK) for q in (0, .78)]
    for s in (-1, 1): griffin(S[0] + s * .035, H - 1.0, S[1], s)
    box('planks', D, 2.40, z1 + .06, 3.0, .36, .05, (.42, .60, .48)); box('beam', D, 2.36, z1 + .06, 3.1, .05, .08, DARK); box('beam', D, 2.75, z1 + .06, 3.1, .05, .08, DARK); text('The Drowsy Griffin', D, 2.49, z1 + .09, .27, (.95, .72, .28)); PART = 0
def griffin(x, y, z, s):
    """A sleeping griffin, as a gilded cut-out: curled body, folded wing, tucked beak."""
    g = (.95, .72, .28); E = lambda cz, cy, rz, ry, a=0, n=16, t=g, o=0: face([(x + s * o, y + cy + rz * math.cos(q) * math.sin(a) + ry * math.sin(q) * math.cos(a), z + s * -(cz + rz * math.cos(q) * math.cos(a) - ry * math.sin(q) * math.sin(a))) for q in np.linspace(0, 2 * math.pi, n, endpoint=False)], [(.5, .5)] * n, 'plain', t)
    E(0, -.06, .33, .15); E(.26, -.10, .13, .10, .2, o=.002); E(-.27, -.01, .13, .10, -.3, o=.002); E(-.38, -.07, .07, .035, .5, o=.003); E(-.02, .06, .28, .10, .55, 14, (.75, .5, .16), .004); E(.04, .10, .22, .06, .75, 14, (.98, .82, .45), .006); E(.10, -.20, .33, .03, .05, o=.004); E(-.24, .09, .03, .06, .2, o=.004); E(-.29, .02, .035, .008, .1, 8, (.15, .1, .05), .008)

def cottage(c, i):
    global TURN; turn = {'z': 0, 'x': 90, '-z': 180, '-x': 270}[c['face']]; w, d = (c['w'], c['d']) if turn % 180 == 0 else (c['d'], c['w']); TURN = (c['x'], c['z'], math.radians(turn)); h = 2.55; X, Z = w / 2, d / 2; tone = [(1, 1, 1), (1, .93, .82), (.95, .97, .95), (1, .90, .80), (.97, .97, 1), (1, .95, .88)][i]; sh = [(.50, .62, .72), (.62, .30, .22), (.46, .58, .40), (.62, .52, .30), (.40, .52, .62), (.55, .34, .26)][i]
    box('stone', 0, -.6, 0, w + .10, 1.05, d + .10); box('plaster', 0, .45, 0, w, h - .45, d, tone, skip='y- y+'); dx = -w * .12; door('x', Z + .05, dx, .95, 2.0, 1, vary(sh, .1))
    wins = [(dx - 1.75, .9), (dx + 1.95, 1.1)]; wins = [q for q in wins if abs(q[0]) + q[1] / 2 < X - .3]
    for x, ww in wins: window('x', Z, x, 1.0, 1.95, ww, 1, True, sh); box('planks', x, .72, Z + .22, ww + .1, .2, .24, WOOD); [ball('plain', x + q, .97 + rng.uniform(-.03, .03), Z + .22 + rng.uniform(-.05, .05), .07, [(.75, .10, .10), (.80, .55, .12), (.62, .25, .55), (.20, .36, .10), (.24, .40, .12)][int(rng.integers(0, 5))], .8, 6) for q in np.arange(-ww / 2, ww / 2 + .01, .09)]
    window('x', -Z, .6, 1.05, 1.95, 1, -1, True, sh); [window('z', s * X, .2, 1.05, 1.95, 1, s, True, sh) for s in (-1, 1)]
    frame_wall('x', -X, X, Z, .45, h, 1, [(dx - .7, dx + .7), *[(x - ww, x + ww) for x, ww in wins]]); frame_wall('x', -X, X, -Z, .45, h, -1, [(-.5, 1.7)]); [frame_wall('z', -Z, Z, s * X, .45, h, s, [(-.8, 1.2)]) for s in (-1, 1)]
    th = c['roof'] == 'thatch'; gable('x', -X, X, -Z, Z, h, Z * (1.12 if th else .95), c['roof'], .55, .34 if th else .15, wtint=tone, tint=vary((1, 1, 1), .06)); chimney(X * .62, -.2, h, h + Z + 1.35, .7, .7); lantern(dx + .75, 1.75, Z + .16, 0, 0)
    [barrel(-X + .45, Z + .5), sack(-X + 1.0, Z + .45)] if i % 2 else [crate(X - .5, Z + .5, 0, .45, 12), crate(X - 1.05, Z + .45, 0, .4, -8)]; TURN = (0, 0, 0)

def stable():
    (x0, x1), (z0, z1) = L['STABLE']['x'], L['STABLE']['z']; H = 2.9
    wall('x', x0, x1, z0 + .1, .16, 0, H, [], 'planks', 'planks', -1, (1.05, .85, .7)); [wall('z', z0, z1, x, .16, 0, H, [], 'planks', 'planks', s, (1.05, .85, .7)) for x, s in ((x0 + .1, -1), (x1 - .1, 1))]
    for x in (x0 + .1, 17.3, 20.7, x1 - .1): box('beam', x, 0, z1 - .2, .22, H, .22, (.8, .65, .55)); beam((x, H - .7, z1 - .2), (x, H - .05, z1 - .9), .06)
    box('beam', (x0 + x1) / 2, H - .22, z1 - .2, x1 - x0, .24, .22, (.8, .65, .55)); face([(x0, .012, z1), (x1, .012, z1), (x1, .012, z0), (x0, .012, z0)], [(0, 0), (6, 0), (6, 4), (0, 4)], 'dirt', (.9, .8, .62))
    for x in (17.3, 20.7): box('planks', x, 0, -12.8, .10, 1.45, 4.3, WOOD); box('beam', x, 1.45, -12.8, .16, .10, 4.4, DARK); box('beam', x, 0, -10.6, .16, 1.75, .16, DARK)
    for x in (15.7, 19): box('planks', x, .55, z0 + .5, 1.6, .42, .5, WOOD); [ball('thatch', x + q, 1.0, z0 + .5, .28, (1.05, .95, .6), .5, 8) for q in (-.4, 0, .4)]
    for x, y, z, t in ((22.1, 0, -14.1, 0), (23.1, 0, -14.1, 0), (22.6, .46, -14.1, 0), (22.2, 0, -13.2, 90), (22.9, 0, -13.1, 90)): box('thatch', x, y, z, .95, .46, .6, vary((1.15, 1, .62)), (0, t, 0))
    gable('x', x0, x1, z0, z1, H, 2.3, 'slates', .6, .14, 'planks', tint=(.95, .92, .88), wtint=(1.05, .85, .7)); lantern(17.3, 2.05, z1 - .02, .4, 0)
    for k in range(3): lathe('plain', 14.35, 1.6, -9.2 - k * .5, [(.10, 0), (.12, .015), (.10, .03)], 12, (.30, .2, .12))
def smithy():
    (x0, x1), (z0, z1) = L['SMITHY']['x'], L['SMITHY']['z']; H = 2.8; wall('x', x0, x1, z0 + .15, .3, 0, H, [], 'stone', 'stone', -1); wall('z', z0, z1, x0 + .15, .3, 0, H, [], 'stone', 'stone', -1)
    for x, z in ((x1 - .2, z1 - .2), (x1 - .2, z0 + .2)): box('beam', x, 0, z, .22, H, .22, (.8, .65, .55)); beam((x, H - .7, z), (x, H - .05, z - .7 if z > z0 + 1 else z + .7), .06)
    box('beam', (x0 + x1) / 2, H - .22, z1 - .2, x1 - x0, .24, .22, (.8, .65, .55)); box('beam', x1 - .2, H - .22, (z0 + z1) / 2, .22, .24, z1 - z0, (.8, .65, .55)); face([(x0, .012, z1), (x1, .012, z1), (x1, .012, z0), (x0, .012, z0)], [(0, 0), (4, 0), (4, 3), (0, 3)], 'dirt', (.55, .52, .5))
    fx, fz = -20.5, -13.4; box('stone', fx, 0, fz, 2.1, .85, 1.5, (.7, .66, .62)); box('glow', fx, .82, fz + .1, 1.2, .06, .8, (1, .22, .03)); [ball('plain', fx + rng.uniform(-.7, .7), .87, fz + rng.uniform(-.4, .6), .07, (.03, .03, .03), .7, 6) for _ in range(26)]; box('stone', fx, 1.75, fz - .1, 1.9, .3, 1.3, (.6, .57, .54)); box('stone', fx, 2.05, fz - .3, 1.1, 3.9, .9, (.8, .76, .72)); box('stone', fx, .85, fz - .6, 2.0, .9, .3, (.3, .28, .27)); lamp(fx, 1.25, fz + .25, 70, .2, (1, .36, .09)); FLAMES.append((fx, .88, fz + .1, .3))
    ax, az = -17.8, -11.2; lathe('bark', ax, 0, az, [(.30, 0), (.27, .5), (0, .5)], 14, (.9, .8, .7)); box('plain', ax, .5, az, .26, .10, .20, IRON); box('plain', ax, .60, az, .16, .10, .13, IRON); box('plain', ax, .70, az, .46, .13, .17, (.17, .17, .18)); lathe('plain', ax + .22, .765, az, [(.065, 0), (.05, .12), (0, .3)], 10, (.17, .17, .18), lie='x')
    box('planks', -15.7, .78, -13.85, 1.7, .07, .65, WOOD); [box('beam', -15.7 + s * .75, 0, -13.85, .1, .78, .55, DARK) for s in (-1, 1)]
    for k in range(6): lathe('plain', -16.3 + k * .24, 1.5, -14.17, [(.075, 0), (.09, 0), (.09, .02)], 10, (.22, .22, .23), lie='z')
    for k in range(4): tube('plain', (-15.2 + k * .16, .85, -13.7), (-15.2 + k * .16, 1.6, -14.1), .013, 6, (.3, .3, .32)); box('beam', -15.2 + k * .16, 1.6, -14.12, .05, .16, .03, DARK)
    barrel(-19, -14.0 + 1.0, 0, .32, .7); gable('x', x0, x1, z0, z1, H, 1.9, 'slates', .5, .14, 'planks', tint=(.8, .8, .85), wtint=(.9, .75, .62)); lantern(-14.7, 1.95, z1 - .02, .4, 0)
def yard():
    B = L['blocks']; c = lambda k: ((B[k][0] + B[k][1]) / 2, (B[k][2] + B[k][3]) / 2)
    x, z = c('bench'); box('table', x, .40, z + .08, 2.6, .055, .46, (1, .95, .85)); [box('table', x, y, z - .20, 2.6, .13, .04, (1, .95, .85), (-8, 0, 0)) for y in (.58, .78)]
    for s in (-1.05, 0, 1.05): box('beam', x + s, 0, z + .08, .08, .40, .42, (.8, .7, .6)); box('beam', x + s, 0, z - .24, .08, .95, .07, (.8, .7, .6), (-8, 0, 0))
    x, z = c('well'); lathe('stone', x, 0, z, [(.92, 0), (.92, .82), (.68, .82), (.68, .1)], 20, (1, 1, 1), around=2); lathe('stone', x, .80, z, [(.96, 0), (.96, .09), (.64, .09), (.64, 0)], 20, (.85, .85, .85), around=2); lathe('glass', x, .2, z, [(.7, 0), (0, .001)], 16, (.03, .05, .06))
    for s in (-1, 1): box('beam', x + s * .82, .6, z, .13, 1.75, .13, DARK)
    tube('beam', (x - .82, 1.75, z), (x + .82, 1.75, z), .08, 10, (.8, .7, .6)); tube('cloth', (x + .05, 1.70, z), (x + .05, .98, z), .014, 6, (.9, .8, .6)); lathe('barrel', x + .05, .74, z, [(.11, 0), (.14, .24), (.12, .24), (.1, .05)], 12, (1.3, 1.2, 1), around=1); gable('x', x - 1.0, x + 1.0, z - .75, z + .75, 2.35, .7, 'slates', .15, .07, 'planks', False)
    x0, x1, z0, z1 = B['stall']; mx, mz = (x0 + x1) / 2, (z0 + z1) / 2
    for a in (x0 + .1, x1 - .1): box('beam', a, 0, z0 + .1, .09, 2.1, .09, WOOD); box('beam', a, 0, z1 - .1, .09, 2.5, .09, WOOD)
    # its counter looks toward the square, at x1
    box('table', x1 - .45, .82, mz, .9, .05, 2.0, (1, .95, .85)); box('planks', x1 - .05, .1, mz, .04, .72, 1.9, WOOD); n = 8
    for k in range(n): a, b = z0 - .15 + (z1 - z0 + .3) * k / n, z0 - .15 + (z1 - z0 + .3) * (k + 1) / n; slab('cloth', (x1 + .55, 1.95, b), (x1 + .55, 1.95, a), (x0 - .1, 2.6, a), (x0 - .1, 2.6, b), .015, (.62, .14, .10) if k % 2 else (.95, .90, .78), 'cloth'); face([(x1 + .55, 1.95, b), (x1 + .57, 1.72, b), (x1 + .57, 1.72, a), (x1 + .55, 1.95, a)], [(0, 0), (0, .4), (.6, .4), (.6, 0)], 'cloth', (.62, .14, .10) if k % 2 else (.95, .90, .78))
    for k, (zz, t) in enumerate(((mz - .7, (.65, .08, .05)), (mz - .05, (.75, .42, .06)), (mz + .6, (.30, .42, .10)))):
        box('planks', x1 - .45, .87, zz, .62, .13, .55, WOOD, skip='y+'); [ball('plain', x1 - .45 + a * .115 + rng.uniform(-.02, .02), 1.0 + rng.uniform(0, .05), zz + b * .115 + rng.uniform(-.02, .02), .058, vary(t, .25), 1, 7) for a in (-2, -1, 0, 1, 2) for b in (-2, -1, 0, 1, 2) if abs(a) < 3]
    crate(x0 + .5, z0 + .5, 0, .5, 10); crate(x0 + .5, z0 + .5, .5, .4, -14); sack(x0 + .45, z1 - .5); sack(x0 + .95, z1 - .45, 0, .8)
    x, z = c('board'); [box('beam', x + s * .85, 0, z, .11, 2.05, .11, DARK) for s in (-1, 1)]; box('planks', x, .85, z, 1.62, 1.0, .05, WOOD); gable('x', x - .9, x + .9, z - .2, z + .2, 2.02, .22, 'slates', .1, .05, 'planks', False)
    for a, y, w, h, r in ((-.5, 1.2, .36, .48, 3), (.02, 1.12, .40, .52, -2), (.5, 1.25, .34, .42, 4), (.42, .93, .30, .26, -5), (-.45, .92, .34, .22, -3)): box('plain', x + a, y, z + .03, w, h, .006, vary(CREAM, .06), (0, 0, r)); [box('plain', x + a, y + h * (.25 + .13 * q), z + .034, w * .7, .012, .004, (.25, .18, .12), (0, 0, r)) for q in range(4)]; box('plain', x + a, y + h - .05, z + .036, .03, .03, .012, (.55, .08, .06))
    a, b = L['RAIL']['x']; z = L['RAIL']['z']; [box('beam', q, 0, z, .13, 1.12, .13, (.9, .75, .62)) for q in (a + .08, (a + b) / 2, b - .08)]; tube('bark', (a - .1, 1.05, z), (b + .1, 1.05, z), .055, 8, (1, .9, .8)); x0, x1, z0, z1 = B['trough']; mx, mz = (x0 + x1) / 2, (z0 + z1) / 2; box('planks', mx, .12, mz, x1 - x0, .42, z1 - z0, WOOD, skip='y+'); box('glass', mx, .44, mz, x1 - x0 - .1, .02, z1 - z0 - .1, (.05, .07, .08)); [box('beam', mx + s * .5, 0, mz, .1, .14, .8, DARK) for s in (-1, 1)]
    x, z = c('cart'); box('planks', x, .72, z, 1.25, .06, 2.0, WOOD); [box('planks', x + s * .62, .78, z, .04, .36, 2.0, WOOD) for s in (-1, 1)]; box('planks', x, .78, z - 1.0, 1.25, .36, .04, WOOD); [beam((x + s * .45, .72, z + .9), (x + s * .4, .30, z + 2.3), .04, WOOD) for s in (-1, 1)]
    for s in (-1, 1):
        cx = x + s * .78
        for k in range(14): a, b = k / 14 * 6.2832, (k + 1) / 14 * 6.2832; beam((cx, .55 + .5 * math.sin(a), z + .5 * math.cos(a)), (cx, .55 + .5 * math.sin(b), z + .5 * math.cos(b)), .035, (.9, .8, .7))
        [beam((cx, .55, z), (cx, .55 + .5 * math.sin(a), z + .5 * math.cos(a)), .02, (.9, .8, .7)) for a in np.arange(8) / 8 * 6.2832]; lathe('beam', cx - .07, .55, z, [(.09, 0), (.09, .14)], 10, DARK, cap='beam', lie='x')
    [ball('thatch', x + rng.uniform(-.35, .35), 1.0, z + q, .34, (1.15, 1, .6), .6, 8) for q in (-.65, -.3, .05, .4, .7)]
    x, z = c('sign'); box('beam', x, 0, z, .13, 2.5, .13, DARK)
    for y, s, t in ((2.05, 'Woods', 180), (1.72, 'Watchtower', 90), (1.39, 'Lake', 270)): a = math.radians({'Woods': 0, 'Watchtower': 90, 'Lake': -90}[s]); dx, dz = math.sin(a), math.cos(a); box('planks', x + dx * .42, y, z + dz * .42, .05, .24, .95, (1.2, 1, .85), (0, math.degrees(a), 0)); [text(s, x + dx * .44 + math.cos(a) * .03 * k, y + .06, z + dz * .44 - math.sin(a) * .03 * k, .17, (.10, .07, .05), math.degrees(a) + 90 * k) for k in (-1, 1)]
    barrel(-6.4, -12.45); barrel(-5.75, -12.5, 0, .27, .75); crate(6.3, -12.4, 0, .55, 5); crate(6.25, -12.45, .55, .42, -12); crate(5.6, -12.35, 0, .45, 20)
def far_things():
    b = L['BRIDGE']; n = 14; zs = [b['z'] - b['long'] + 2 * b['long'] * k / n for k in range(n + 1)]; top = [height(b['x'], z) if 0 < k < n else height(b['x'], z, 1) for k, z in enumerate(zs)]; W = b['half']; m = METRES['stone']; m2 = METRES['cobble']; low = lambda z: -1.7 + 1.55 * math.sqrt(max(0, 1 - ((z - b['z']) / 3.1) ** 2)) if abs(z - b['z']) < 3.1 else -3.4
    fine = sorted({*zs, *np.linspace(b['z'] - 3.1, b['z'] + 3.1, 13)}); tp = lambda z: float(np.interp(z, zs, top))
    for z, q in zip(fine, fine[1:]):
        a, c = tp(z), tp(q); X = b['x']; face([(X - W, a, q), (X + W, c, q), (X + W, a, z), (X - W, a, z)] if False else [(X - W, c, q), (X + W, c, q), (X + W, a, z), (X - W, a, z)], [(-W / m2, q / m2), (W / m2, q / m2), (W / m2, z / m2), (-W / m2, z / m2)], 'cobble')
        for s in (-1, 1):
            o, i = X + s * (W + .4), X + s * W; ha, hc = a + .8, c + .8; la, lc = low(z + 1e-3), low(q - 1e-3)
            pts = [(o, la, z), (o, lc, q), (o, hc, q), (o, ha, z)]; uv = [(p[2] / m, p[1] / m) for p in pts]; face(pts[::s * -1], uv[::s * -1], 'stone'); pts = [(i, a, z), (i, c, q), (i, hc, q), (i, ha, z)]; uv = [(p[2] / m, p[1] / m) for p in pts]; face(pts[::s], uv[::s], 'stone')
            pts = [(o, ha, z), (o, hc, q), (i, hc, q), (i, ha, z)]; face(pts[::s * -1], [(p[0] / m, p[2] / m) for p in pts][::s * -1], 'stone', (.85, .85, .85))
        if abs((z + q) / 2 - b['z']) < 3.1: face([(X - W - .4, low(z), z), (X + W + .4, low(z), z), (X + W + .4, low(q), q), (X - W - .4, low(q), q)], [(0, z / m), (2, z / m), (2, q / m), (0, q / m)], 'stone', (.6, .6, .6))
    for s in (-1, 1):
        for e in (-1, 1): z = b['z'] + e * b['long']; y = height(b['x'], z, 1); box('stone', b['x'] + s * (W + .2), y - .6, z, .62, 1.75, .62); box('stone', b['x'] + s * (W + .2), y + 1.15, z, .74, .12, .74, (.85, .85, .85))
    j = L['JETTY']; x = j['end']
    while x < j['x'] + 1.55: y = height(x + .1, j['z']); box('planks', x + .1, y - .06, j['z'] + rng.uniform(-.03, .03), .19, .055, 2 * j['half'] + rng.uniform(-.05, .08), vary((1.15, 1.1, 1))); x += .205
    for x in np.arange(j['end'] + .2, j['x'], 2.3): [tube('bark', (x, -3.4, j['z'] + s * .86), (x, height(x, j['z']) + (.75 if x < j['end'] + 1 else .1), j['z'] + s * .86), .085, 8, (.9, .85, .8)) for s in (-1, 1)]
    for s in (-1, 1): beam((j['end'], -.88, j['z'] + s * .7), (j['x'] + .4, -.90, j['z'] + s * .7), .06)
    lantern(j['end'] + .2, height(j['end'] + .2, j['z']) + .75, j['z'] + .86, 0, 0)
    for t in L['TOWER']:  # the watchtower: courses of stone, more broken the higher they go
        y = height(t['x'], t['z'], 1) - .5; a = math.degrees(-t['a']); h = 0
        while h < t['high'] + .5: d = min(rng.uniform(.5, .8), t['high'] + .5 - h + .1); box('stone', t['x'] + rng.uniform(-.02, .02), y + h, t['z'] + rng.uniform(-.02, .02), 1.0 - .02 * h, d, 1.66 * rng.uniform(.93, 1.0) if h > 1.2 else 1.70, vary((.95, .95, .92), .08), (0, a, 0)); h += d
        if t['high'] > 4: box('beam', t['x'] - .55 * math.cos(t['a']), y + 3.6, t['z'] - .55 * math.sin(t['a']), .7, .16, .16, DARK, (0, a, 0))
    for k in range(16): r = rng.uniform(1.5, 8.5); a = rng.uniform(0, 6.28); x, z = L['RUIN']['x'] + r * math.cos(a), L['RUIN']['z'] + r * math.sin(a); (r < 3.6 or r > 5.6) and box('stone', x, height(x, z, 1) - .12, z, rng.uniform(.3, .7), rng.uniform(.25, .45), rng.uniform(.3, .6), vary((.95, .95, .92)), (rng.uniform(-14, 14), rng.uniform(0, 90), rng.uniform(-14, 14)))
    x, z = L['RUIN']['x'], L['RUIN']['z']; y = height(x, z, 1); lathe('rock', x, y - .1, z, [(.45, 0), (.42, .55), (.5, .6), (.5, .7), (0, .7)], 10, (.9, .9, .9)); lantern(x, y + .6, z, 0, 0)
    for t in L['STONES']: y = height(t['x'], t['z'], 1); box('rock', t['x'], y - .4, t['z'], .95, t['h'] + .4, .55, vary((.85, .85, .85)), (rng.uniform(-5, 5), rng.uniform(0, 180), rng.uniform(-6, 6)), taper=.28)
    x, z = L['GROVE']['x'], L['GROVE']['z'] + 4; y = height(x, z, 1); box('stone', x, y - .3, z, 1.5, .5, 1.3, (.85, .9, .8)); box('stone', x, y + .2, z, 1.0, .75, .8, (.85, .9, .8)); box('rock', x, y + .95, z, 1.25, .16, 1.05); [box('rock', x + s * .5, y + .2, z + .35, .22, 1.9, .22) for s in (-1, 1)]; box('rock', x, y + 2.05, z + .35, 1.6, .2, .4); [candle(x + q, y + 1.11, z - .2 + abs(q) * .3, h, 6, .045) for q, h in ((-.4, .12), (-.22, .2), (.05, .08), (.3, .17), (.45, .1))]
    for k in range(9): a = k / 9 * 6.28; cx, cz = L['GROVE']['x'] + 6.2 * math.cos(a), L['GROVE']['z'] + 6.2 * math.sin(a); abs(a - 4.7) > .6 and box('rock', cx, height(cx, cz, 1) - .15, cz, .6, rng.uniform(.35, .8), .45, vary((.9, .9, .9)), (0, math.degrees(-a), rng.uniform(-8, 8)), taper=.2)
    x, z = -41, -84; y = height(x, z, 1)  # a burnt-out camp by the north road
    for k in range(9): a = k / 9 * 6.28; ball('rock', x + .42 * math.cos(a), y + .04, z + .42 * math.sin(a), .12, vary((.9, .9, .9)), .8, 7)
    [tube('bark', (x - .3 * math.cos(a), y + .05, z - .3 * math.sin(a)), (x + .28 * math.cos(a), y + .16, z + .28 * math.sin(a)), .045, 7, (.3, .26, .24)) for a in (.3, 1.4, 2.5)]
    for f in L['FENCES']:
        for (a, b_), (c, d) in zip(f, f[1:]):
            n = max(1, round(math.dist((a, b_), (c, d)) / 2.2)); q = [(a + (c - a) * i / n, b_ + (d - b_) * i / n) for i in range(n + 1)]
            for i, (x, z) in enumerate(q):
                y = height(x, z, 1); box('beam', x, y - .3, z, .12, 1.5 + rng.uniform(-.05, .05), .12, vary((1.25, 1.1, .95)), (0, rng.uniform(0, 40), rng.uniform(-2, 2)))
                if i: X, Z = q[i - 1]; Y = height(X, Z, 1); [beam((X, Y + h + rng.uniform(-.03, .03), Z), (x, y + h + rng.uniform(-.03, .03), z), .042, (1.2, 1.05, .9)) for h in (.45, .95)]

kit.reset(); t0 = time.time(); tavern(); [cottage(c, i) for i, c in enumerate(L['COTTAGES'])]; stable(); smithy(); yard(); far_things()
S = bpy.context.scene; me = bpy.data.meshes.new('village'); me.from_pydata([kit.P(*p) for p in P], [], F); o = bpy.data.objects.new('village', me); S.collection.objects.link(o); me.polygons.foreach_set('use_smooth', SMOOTH)
print(len(P), 'corners', len(F), 'faces', round(time.time() - t0), 's')
vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi)
for name, kind, v in (('tile', 'FLOAT2', np.array(UV)), ('layer', 'FLOAT', np.array(LAY)), ('tint', 'FLOAT_VECTOR', np.array(TINT)), ('part', 'FLOAT', np.array(PRT))): at = me.attributes.new(name, kind, 'CORNER'); at.data.foreach_set('vector' if v.ndim > 1 else 'value', v[vi].astype(np.float32).ravel())
kit.select(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=.0004)  # joined faces share one piece of the light picture
me = o.data; bpy.ops.object.mode_set(mode='OBJECT'); lm = me.uv_layers.new(name='light'); me.uv_layers.active = lm; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=0, scale_to_bounds=False); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(margin=.0006, rotate=True, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT'); print('unwrapped', round(time.time() - t0), 's')

# ---- light ----
LAYERS = len(SURFACES) + 2; AVERAGE = np.array([[.12, .16, .05], [.24, .18, .13], [.14, .10, .05], [.2, .2, .17], [.22, .21, .18], [.09, .07, .06], [.10, .07, .05], [.62, .52, .38], [.30, .28, .23], [.24, .23, .22], [.2, .15, .1], [.28, .1, .06], [.22, .16, .11], [.17, .07, .03], [.08, .06, .05], [.4, .33, .24], [.2, .18, .13], [.2, .18, .08], [1, 1, 1], [.2, .19, .14], [1, 1, 1], [1, 1, 1]])
get = lambda n, w: (lambda v: (me.attributes[n].data.foreach_get('vector' if w > 1 else 'value', v), v.reshape(-1, w) if w > 1 else v)[1])(np.empty(len(me.loops) * w, np.float32))
LAY, TINT, PRT, TILE = np.round(get('layer', 1)).astype(int), get('tint', 3), np.round(get('part', 1)).astype(int), get('tile', 2); ca = me.color_attributes.new('col', 'FLOAT_COLOR', 'CORNER'); ca.data.foreach_set('color', np.c_[AVERAGE[LAY] * TINT, np.ones(len(LAY))].astype(np.float32).ravel()); starts = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_start', starts); glow = LAY[starts] == LAYER['glow']
def paint(name, colour=None, attr=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 1; b.inputs['Specular IOR Level'].default_value = 0
    if attr: n = m.node_tree.nodes.new('ShaderNodeVertexColor'); n.layer_name = attr; m.node_tree.links.new(n.outputs[0], b.inputs['Base Color'])
    else: b.inputs['Base Color'].default_value = (*colour, 1)
    return m
me.materials.clear(); me.materials.append(paint('all', attr='col')); lit = paint('glow', (1, .5, .2)); lit.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = (1, .42, .14, 1); lit.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 5; me.materials.append(lit); me.polygons.foreach_set('material_index', glow.astype(np.int32)); me.update()
from PIL import Image
im = bpy.data.images.load(str((OUT / 'sky.webp').resolve())); sky = np.asarray(Image.open(OUT / 'sky.webp').convert('RGB').resize((1024, 276)), np.float32) / 255; full = np.zeros((512, 1024, 3), np.float32); full[:276] = sky; full[262:] = (.36, .42, .24); full = np.where(full < .04045, full / 12.92, ((full + .055) / 1.055) ** 2.4); full[262:] *= .55
im = bpy.data.images.new('sky', 1024, 512, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(np.dstack([full[::-1], np.ones((512, 1024, 1), np.float32)]).ravel())
SKY_GAIN, SUN_AT = 1.5, (math.sin(math.radians(139)) * math.cos(math.radians(42.9)), math.sin(math.radians(42.9)), -math.cos(math.radians(139)) * math.cos(math.radians(42.9)))
w = S.world; w.use_nodes = True; nt = w.node_tree; e = nt.nodes.new('ShaderNodeTexEnvironment'); e.image = im; nt.links.new(e.outputs[0], nt.nodes['Background'].inputs[0]); nt.nodes['Background'].inputs[1].default_value = SKY_GAIN
# Blender's panorama has its middle on -y or +x depending on version, so the app's axes are turned to match: u = atan2(x, -z) / 2pi + .5 there, atan2(y, -x) / 2pi + .5 here (up to sign).
co, mp = nt.nodes.new('ShaderNodeTexCoord'), nt.nodes.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (0, 0, math.pi / 2); nt.links.new(co.outputs['Generated'], mp.inputs[0]); nt.links.new(mp.outputs[0], e.inputs[0])
sd = bpy.data.lights.new('sun', 'SUN'); sd.energy = 5.2; sd.color = (1, .87, .68); sd.angle = .012; sun = bpy.data.objects.new('sun', sd); sun.rotation_euler = Vector(kit.P(*SUN_AT)).to_track_quat('Z', 'Y').to_euler(); S.collection.objects.link(sun); lamps = []
for x, y, z, watts, r, c in LAMPS: d = bpy.data.lights.new('l', 'POINT'); d.energy = watts; d.color = c; d.shadow_soft_size = r; q = bpy.data.objects.new('l', d); q.location = kit.P(x, y, z); S.collection.objects.link(q); lamps.append(q)
# The ground round the village, which gets its own picture of the light.
G = 50; grid = np.linspace(-G, G, 101); gv = [kit.P(x, height(x, z, 1), z) for z in grid for x in grid]; N = len(grid); gm = bpy.data.meshes.new('g'); gm.from_pydata(gv, [], [(j * N + i, (j + 1) * N + i, (j + 1) * N + i + 1, j * N + i + 1) for j in range(N - 1) for i in range(N - 1) if not (-7 <= grid[i] < 7 and -22 <= grid[j] < -13)]); gu = gm.uv_layers.new(name='light'); gl = np.empty(len(gm.loops), np.int32); gm.loops.foreach_get('vertex_index', gl); gu.data.foreach_set('uv', np.stack([(gl % N) / (N - 1), 1 - (gl // N) / (N - 1)], 1).astype(np.float32).ravel()); gm.materials.append(paint('ground', (.17, .17, .09))); go = bpy.data.objects.new('g', gm); S.collection.objects.link(go)
far = bpy.data.meshes.new('far'); far.from_pydata([kit.P(x, y, z) for x, y, z in ((-600, -1, 600), (600, -1, 600), (600, -1, -600), (-600, -1, -600))], [], [(0, 1, 2, 3)]); far.materials.append(paint('far', (.13, .15, .06))); fo = bpy.data.objects.new('far', far); S.collection.objects.link(fo)
def light(ob, size, spp, sunspp):
    a = kit.bake(ob, 'light', size, spp); [setattr(l, 'hide_render', True) for l in lamps]; strength = nt.nodes['Background'].inputs[1].default_value; nt.nodes['Background'].inputs[1].default_value = 0; lit.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 0
    S.cycles.max_bounces = 0; S.cycles.diffuse_bounces = 0; b = S.render.bake; keep = b.use_pass_indirect; img = kit.bake(ob, 'light', size, sunspp); S.cycles.max_bounces = 5; S.cycles.diffuse_bounces = 4; [setattr(l, 'hide_render', False) for l in lamps]; nt.nodes['Background'].inputs[1].default_value = strength; lit.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 5; return a, img
if QUICK:
    views = [((3, 1.7, 8), (0, 2.5, -14)), ((2.2, 1.6, -13.6), (-4, 1.1, -19)), ((-4.8, 1.7, -14), (4, 1.2, -19.5)), ((22, 13, 22), (0, 1, -8)), ((9, 2, 40), (4, .3, 56)), ((-12, 3, 0), (-1, 2, -13)), ((112, 17, -45), (95, 13, -62)), ((30, 2.2, 2), (18, 1.5, -11)), ((-10, 2, -3), (-19, 1.4, -12))]
    if len(sys.argv) > 3 and sys.argv[-1] != '--quick': views = [views[int(k)] for k in sys.argv[-1].split(',')]
    kit.look(str(TMP), 'v', views, 24, (720, 405), 65); from PIL import Image; sh = Image.new('RGB', (720 * 3, 405 * -(-len(views) // 3))); [sh.paste(Image.open(TMP / f'v{i}.png').convert('RGB'), (i % 3 * 720, i // 3 * 405)) for i in range(len(views))]; sh.save(TMP / 'village.jpg', quality=88); print(TMP / 'village.jpg'); sys.exit()
SIZE = 2048; total, direct = light(o, SIZE, 40, 6); print('baked the village', round(time.time() - t0), 's', flush=True); gt, gd = light(go, 1024, 48, 8); print('baked the ground', round(time.time() - t0), 's', flush=True); TOP = 4.
sunk = np.array([1, .87, .68]) * 5.2 / math.pi
def write(a, d, name):
    seen = np.clip((d / sunk).mean(2), 0, 1); soft = kit.calm(np.maximum(a - d, 0)); kit.save(soft, OUT / f'{name}-light.webp', TOP, 86); Image.fromarray((np.clip(seen, 0, 1) * 255).astype('u1')).convert('RGB').save(OUT / f'{name}-sun.webp', quality=80); print(f'{name}-sun', (OUT / f'{name}-sun.webp').stat().st_size // 1024, 'KB')
write(total, direct, 'village'); write(gt, gd, 'ground')

# ---- the shape ----
me.calc_loop_triangles(); n = len(me.loops); co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); lv = np.empty(n, np.int32); me.loops.foreach_get('vertex_index', lv); p = co.reshape(-1, 3)[lv]; p = np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1); no = np.empty(n * 3, np.float32); me.corner_normals.foreach_get('vector', no); no = no.reshape(-1, 3); no = np.stack([no[:, 0], no[:, 2], -no[:, 1]], 1)
lu = np.empty(n * 2, np.float32); me.uv_layers['light'].data.foreach_get('uv', lu); lu = lu.reshape(-1, 2); tri = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', tri)
key = np.c_[np.round(p, 4), np.round(no, 2), np.round(lu, 5), np.round(TILE, 3), LAY, PRT, np.round(TINT, 2)]; _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True); tri = back.ravel()[tri]; q = lambda a: a[first]; p, no, lu, TILE, LAY, PRT, TINT = map(q, (p, no, lu, TILE, LAY, PRT, TINT)); lo, hi = p.min(0), p.max(0); tl, th = TILE.min(0), TILE.max(0); b = kit.b64
data = {'lo': lo.tolist(), 'size': (hi - lo).tolist(), 'position': b(np.round((p - lo) / (hi - lo) * 65535).astype('<u2')), 'normal': b(np.round(np.c_[no, np.zeros(len(no))] * 127).astype('i1')), 'light': b(np.round(lu.clip(0, 1) * 65535).astype('<u2')), 'tileLo': tl.tolist(), 'tileSize': (th - tl).tolist(), 'tile': b(np.round((TILE - tl) / (th - tl) * 65535).astype('<u2')),
  'surface': b(np.c_[LAY, PRT].astype('u1')), 'tint': b(np.round(np.c_[TINT / 1.7, np.ones(len(TINT))].clip(0, 1) * 255).astype('u1')), 'index': b(tri.astype('<u4')), 'flames': [[round(float(v), 3) for v in f] for f in FLAMES]}
json.dump(data, open(OUT / 'village.json', 'w'), separators=(',', ':')); print('village.json', (OUT / 'village.json').stat().st_size // 1024, 'KB', len(p), 'corners', len(tri) // 3, 'triangles', round(time.time() - t0), 's')
