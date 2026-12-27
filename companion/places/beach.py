# Builds the beach and writes web/beach/: python places/sky.py /tmp/places && python places/beach.py /tmp/places web/beach
# Models the things on the sand in Blender, bakes the light the sky gives them, and works out the pictures for sand, sea and the far coast.
# The sun itself is a live light in the app, so shadows fall on her and she casts her own. Keep the numbers marked "app" in step with renderer/beach.js.
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from sky import fbm, noise, SKIES
from numba import njit, prange
from scipy import ndimage

TMP, OUT = sys.argv[1:3]; DRAFT = '--draft' in sys.argv; ONLY = [a for a in sys.argv[3:] if not a.startswith('--')]; os.makedirs(OUT, exist_ok=True); do = lambda n: not ONLY or n in ONLY
SUN = [math.radians(v) for v in SKIES['beach']['sun']]; sky = np.load(f'{TMP}/sky-beach.npy').astype(np.float32); H, W = sky.shape[:2]
v = (np.arange(H) + .5) / H; low = np.exp(-(np.maximum(0, .5 - v) / .07))[:, None, None]; sky *= 1 + low * (np.array([1.10, .90, .74]) - 1)  # warmer toward the horizon

# ---- the ground: flat where people walk, sloping into the sea, rising to dunes behind (app: ground()) ----
@njit(cache=True)
def smooth(a, b, x): t = min(1.0, max(0.0, (x - a) / (b - a))); return t * t * (3 - 2 * t)
@njit(cache=True)
def ground(x, z):
    out = -0.07 * (math.sqrt((z + 5.6) ** 2 + .6) - (z + 5.6)) / 2 * 1.0
    y = out + .035 - .0; y = min(0.0, y) if z > -5 else out
    side = smooth(9.5, 26, abs(x)) * smooth(-6, 2, z)
    y += side * (fbm(x / 9, 0, z / 9, 3, 3) - .38) * 1.6
    back = smooth(8.0, 26.0, z + 2.5 * (noise(x / 11, 1, 0, 8) - .5) * 2)
    return y + back * (2.0 + 3.2 * fbm(x / 13, 0, z / 13, 21, 4))
@njit(parallel=True, cache=True)
def heights(xs, zs):
    a = np.zeros((len(zs), len(xs)))
    for j in prange(len(zs)):
        for i in range(len(xs)): a[j, i] = ground(xs[i], zs[j])
    return a

# ---- the far coast, seen over the water and behind the dunes ----
@njit(parallel=True, cache=True, fastmath=True)
def coast(W, H, rows, top, sun):
    out = np.zeros((rows, W, 5), np.float32) # colour, how much of it, distance
    for i in prange(W):
        az = ((i + .5) / W - .5) * 2 * math.pi; dx, dz = math.sin(az), -math.cos(az); best = -9.0; j = rows - 1; t = 90.0; first = True
        while t < 5200 and j >= 0:
            x, z = dx * t, dz * t; deg = az * 57.2958
            # Land: a headland reaching out on the left, low hills all along behind.
            head = smooth(-2300, -700, -abs(z + 1100) * 1.0 - 0) * smooth(-500, -1100, x) * smooth(-2700, -2000, x)
            head = max(head, .62 * smooth(-900, -1500, x) * smooth(-2600, -600, z) * smooth(300, 0, z))
            hills = smooth(40, 420, z) * (.35 + .65 * smooth(60, 900, z))
            n = fbm(x / 520, 0, z / 520, 31, 7); r = fbm(x / 150, 0, z / 150, 47, 6)
            h = head * (42 + 190 * max(0.0, n - .22) + 26 * (r - .5)) + hills * (12 + 170 * max(0.0, n - .30) + 14 * (r - .5)) - 3
            e = math.atan2(h - 1.6 - t * t / 1.27e7, t)
            if h > 0 and e > best:
                hx = 0.0; d = 5.0 + t * .003
                best = e
                # How the slope faces the sun, from nearby heights.
                g = (fbm((x + sun[0] * d) / 150, 0, (z + sun[2] * d) / 150, 47, 6) - r) * 40 / d * 2.0 + (fbm((x + sun[0] * 40) / 520, 0, (z + sun[2] * 40) / 520, 31, 6) - n) * 260 / 40 * 1.5
                lit = min(1.0, max(0.0, .30 - g * 1.6)); green = smooth(.30, .50, fbm(x / 40, 0, z / 40, 55, 5) + .10 * smooth(2, 30, h)); rockc = .8 + .5 * fbm(x / 14, h / 6, z / 14, 61, 5)
                cr = (.14 * rockc) * (1 - green) + .034 * green * rockc; cg = .105 * rockc * (1 - green) + .040 * green * rockc; cb = .078 * rockc * (1 - green) + .020 * green * rockc
                row = int((top - e) / math.pi * H)
                if first: j = min(rows - 1, int((top + (1.6 + t * t / 1.27e7) / t) / math.pi * H)) if x < 0 and z < 0 else rows - 1; first = False
                while j >= max(row, 0):
                    out[j, i, 0] = cr * (.55 + lit * 2.6); out[j, i, 1] = cg * (.60 + lit * 1.75); out[j, i, 2] = cb * (.78 + lit * .95); out[j, i, 3] = 1; out[j, i, 4] = t; j -= 1
            t *= 1.0035
    return out
if do('sky'):
    rows, top = int(H * .055), .045 * math.pi; r0 = int(H * (.5 - .045)); sun = np.array([math.sin(SUN[0]) * math.cos(SUN[1]), math.sin(SUN[1]), -math.cos(SUN[0]) * math.cos(SUN[1])])
    big = coast(W * 2, H * 2, rows * 2, top, sun); c = cv2.resize(big[..., :3] * big[..., 3:4], (W, rows), interpolation=cv2.INTER_AREA); a = cv2.resize(big[..., 3], (W, rows), interpolation=cv2.INTER_AREA)[..., None]; far = cv2.resize(big[..., 4], (W, rows), interpolation=cv2.INTER_NEAREST)[..., None]
    haze = cv2.GaussianBlur(np.hstack([sky[int(H * .492)][None]] * 3), (0, 0), 90, sigmaY=.1)[:, W:2 * W]; k = np.exp(-far / 1500); part = sky[r0:r0 + rows]; sky[r0:r0 + rows] = part * (1 - a) + (c * k + haze * .82 * (1 - k) * a)
    sky[r0 + rows:] = np.array([.16, .13, .10]); keep = int(H * .54); save(sky[:keep], f'{OUT}/sky.webp', 4.0, 86)
    np.save(f'{TMP}/beach-all.npy', sky.astype(np.float16)); cv2.imwrite(f'{TMP}/coast.jpg', (np.clip(sky[int(H * .40):keep, ::-1][:, ::-1][..., ::-1], 0, 1) ** (1 / 2.2) * 255).astype(np.uint8))

# ---- sand: every footprint and ripple as height, then slopes and the shade they cast under a low sun ----
if do('sand'):
    N, S0 = 2048, 20.0; r = np.random.default_rng(8); px = S0 / N  # app: SAND, the 20 m square round the middle
    def soft(s, seed):  # smooth random field, wrapping round
        q = np.random.default_rng(seed).standard_normal((N, N)); q = ndimage.gaussian_filter(q, s, mode='wrap'); return (q / q.std()).astype(np.float32)
    zz, xx = np.mgrid[0:N, 0:N].astype(np.float32); xx = (xx + .5) * px - S0 / 2; zz = (zz + .5) * px - S0 / 2
    hgt = soft(60, 1) * .010 + soft(22, 2) * .0045 + soft(8, 3) * .0022 + soft(2.5, 4) * .0006
    wind = np.clip(soft(110, 5) * .8 + .1, 0, 1); hgt += wind * .0028 * np.sin((zz * .92 + xx * .38 + soft(50, 6) * .035) / .085 * 2 * np.pi)
    def print_at(x, z, ang, left, deep):
        w = int(.24 / px); cx, cz = int((x + S0 / 2) / px), int((z + S0 / 2) / px)
        if not (w < cx < N - w and w < cz < N - w): return
        sl = (slice(cz - w, cz + w), slice(cx - w, cx + w)); X, Z = xx[sl] - x, zz[sl] - z; c, s = math.cos(ang), math.sin(ang); f, sd = X * s + Z * c, (X * c - Z * s) * (1 if left else -1)
        ball_ = ((f - .062) / .066) ** 2 + ((sd - .004) / .050) ** 2; heel = ((f + .085) / .046) ** 2 + (sd / .036) ** 2; arch = (f / .09) ** 2 + ((sd + .010) / .030) ** 2; toes = np.full_like(f, 9)
        for t in range(5): toes = np.minimum(toes, ((f - .142 + .011 * t) / .017) ** 2 + ((sd - .034 + .0185 * t) / .0105) ** 2)
        d = np.exp(-ball_ ** 2) + 1.1 * np.exp(-heel ** 2) + .55 * np.exp(-arch ** 2) + .8 * np.exp(-toes ** 2); d = np.minimum(d, 1.1); rim = np.exp(-(np.sqrt(np.minimum(ball_, heel)) - 1.45) ** 2 * 6) * .28; hgt[sl] = hgt[sl] * (1 - .75 * np.minimum(d, 1)) - deep * d + deep * rim
    def walk(pts, step=.62):
        pts = np.array(pts, float); left = True
        for a, b in zip(pts, pts[1:]):
            L = np.linalg.norm(b - a); ang = math.atan2(*(b - a))
            for k in range(int(L / step)): q = a + (b - a) * (k * step + r.uniform(-.04, .04)) / L; o = .085 * (1 if left else -1); print_at(q[0] + o * math.cos(ang), q[1] - o * math.sin(ang), ang + r.uniform(-.12, .12), left, r.uniform(.011, .019)); left = not left
    walk([(-9.6, -5.6), (-5, -5.2), (-1.8, -4.9), (3.5, -5.5), (9.6, -5.1)]); walk([(9.6, -4.5), (4.6, -4.4), (-.5, -4.1), (-9.6, -4.7)], .58); walk([(-2.2, 9.5), (-1.7, 4.8), (-.75, 1.0)]); walk([(3.0, 9.5), (2.8, 5), (1.6, .9)], .66); walk([(-1.0, .5), (-2.8, 1.4), (-4.4, -.6), (-3.0, -4.4)])
    for _ in range(240): print_at(r.normal(.3, 1.5), r.normal(-.2, 1.1), r.uniform(0, 6.28), r.random() < .5, r.uniform(.005, .012))
    wet = np.clip((-5.7 - zz) / .9, 0, 1); hgt *= 1 - wet * .82
    dx, dz = np.gradient(hgt, px, axis=1), np.gradient(hgt, px, axis=0)
    # How much of the low sun reaches each spot: walk toward it and see what stands in the way.
    el = math.radians(9); ax, az_ = math.sin(SUN[0]), -math.cos(SUN[0]); shade = np.full_like(hgt, -9)
    for k in np.unique(np.geomspace(1, 46, 22).astype(int)): q = ndimage.shift(hgt, (-az_ * k, -ax * k), order=1, mode='nearest'); shade = np.maximum(shade, (q - hgt) / (k * px))
    lit = 1 - np.clip((shade - math.tan(el) + .05) / .11, 0, 1); hollow = np.clip(1 + (hgt - cv2.GaussianBlur(hgt, (0, 0), 7)) * 26, .45, 1.15)
    save(np.dstack([dx * .8 + .5, dz * .8 + .5, .5 * lit + .5 * lit * 0 + 0 * hollow]) + np.dstack([0 * lit, 0 * lit, .5 * (hollow / 1.15)]) , f'{OUT}/sand.webp', None, 86)
    # A small tile of grains, for close up and far away: colour in r, slope in g and b.
    n = 512; q = np.random.default_rng(3); g = lambda s, sd: (lambda a: a / a.std())(ndimage.gaussian_filter(np.random.default_rng(sd).standard_normal((n, n)), s, mode='wrap'))
    tone = .5 + .10 * g(.7, 1) + .035 * g(3, 2) + .04 * g(14, 3); tone[q.random((n, n)) < .004] += .3; tone[q.random((n, n)) < .006] -= .28; f = g(.9, 1) * .5 + g(3.2, 5) + g(11, 6) * 1.6
    gx, gz = np.roll(f, -1, 1) - np.roll(f, 1, 1), np.roll(f, -1, 0) - np.roll(f, 1, 0); save(np.dstack([tone, gx * .22 + .5, gz * .22 + .5]), f'{OUT}/grain.webp', None, 88)

# ---- sea: slopes from a real wave spectrum in r and g, foam lace in b, on a tile that repeats ----
if do('sea'):
    n, L = 512, 9.0; r = np.random.default_rng(4); k = np.fft.fftfreq(n, L / n) * 2 * np.pi; kx, kz = np.meshgrid(k, k); kk = np.hypot(kx, kz); kk[0, 0] = 1
    wind = 5.5; big = wind ** 2 / 9.81; c = (kx * .35 + kz * .94) / kk; sp = np.exp(-1 / (kk * big) ** 2) / kk ** 4 * (.25 + .75 * c ** 2) * np.exp(-(kk * .012) ** 2); sp[0, 0] = 0
    f = (r.standard_normal((n, n)) + 1j * r.standard_normal((n, n))) * np.sqrt(sp); sx, sz = np.fft.ifft2(1j * kx * f).real, np.fft.ifft2(1j * kz * f).real; m = np.sqrt((sx ** 2 + sz ** 2).mean()); print('steepness is stored as', m)
    def cells(count, seed):  # distance to the edges between random cells: the strings of foam between bubbles of clear water
        q = np.random.default_rng(seed).random((count, 2)) * n; y, x = np.mgrid[0:n, 0:n]; wx, wy = [ndimage.gaussian_filter(np.random.default_rng(seed + i).standard_normal((n, n)), 14, mode='wrap') for i in (1, 2)]; x = x + wx / wx.std() * 7; y = y + wy / wy.std() * 7
        d1 = np.full((n, n), 1e9); d2 = d1.copy()
        for a, b in q: d = np.hypot((x - a + n / 2) % n - n / 2, (y - b + n / 2) % n - n / 2); d2 = np.where(d < d1, d1, np.minimum(d2, d)); d1 = np.minimum(d1, d)
        return d2 - d1
    lace = np.maximum(np.exp(-cells(130, 9) / 4.0), .75 * np.exp(-cells(520, 19) / 2.2)); lace = np.clip(lace * (.75 + .3 * ndimage.gaussian_filter(r.standard_normal((n, n)), 1, mode='wrap') / .28), 0, 1)
    save(np.dstack([sx / m * .13 + .5, sz / m * .13 + .5, lace]), f'{OUT}/sea.webp', None, 90)

if not do('things'): sys.exit()
# ---- the things on the sand ----
S = reset()
mat('drift', (.20, .165, .135), (.47, .41, .35), (1.6, 34, 34), 9, .85, bump=.012, warp=.6); mat('drift2', (.20, .165, .135), (.47, .41, .35), (30, 1.7, 30), 9, .85, bump=.012, warp=.6); mat('driftend', (.24, .18, .13), (.42, .33, .25), (20, 20, 20), 6, .9, bump=.004); mat('stone', (.115, .105, .10), (.27, .25, .235), (6, 6, 6), 12, .8, bump=.012); mat('rock', (.10, .085, .072), (.26, .215, .175), (2.2, 2.2, 5), 14, .8, bump=.03)
mat('char', (.008, .007, .007), (.05, .045, .042), (14, 14, 14), 6, .95, bump=.01); mat('ash', (.10, .095, .09), (.26, .25, .24), (18, 18, 18), 8, 1, bump=.01); mat('trunk', (.11, .085, .065), (.27, .22, .175), (12, 12, 5), 9, .92, bump=.012); mat('nut', (.13, .085, .03), (.23, .16, .06), (9, 9, 9), 4, .7)
mat('rug1', (.52, .46, .38), (.62, .56, .47), (90, 90, 90), 2, 1, bump=.002); mat('rug2', (.30, .075, .05), (.38, .10, .065), (90, 90, 90), 2, 1, bump=.002); mat('rug3', (.055, .12, .135), (.08, .16, .175), (90, 90, 90), 2, 1, bump=.002)
mat('wicker', (.17, .10, .045), (.34, .215, .105), (120, 120, 60), 2, .8, bump=.006); mat('board', (.70, .66, .57), (.76, .72, .64), (3, 3, 3), 3, .28); mat('stripe', (.05, .17, .19), (.06, .19, .21), (3, 3, 3), 3, .28); mat('brass', (.32, .20, .08), (.45, .30, .13), (5, 5, 5), 5, .35, .9); mat('ceramic', (.55, .51, .45), (.66, .61, .54), (6, 6, 6), 3, .45); mat('cloth', (.60, .55, .47), (.70, .65, .57), (60, 60, 60), 3, 1, bump=.002); mat('fruit', (.45, .06, .03), (.62, .22, .05), (12, 12, 12), 3, .4)

def log(ax, az, bx, bz, r, seed, m='drift', up=0):
    q = random.Random(seed); n = 26; pts, rs = [], []
    for i in range(n): t = i / (n - 1); s = math.sin(t * math.pi); pts.append((ax + (bx - ax) * t + math.sin(t * 5 + seed) * .035, r * .72 + up + .012 * math.sin(t * 9 + seed), az + (bz - az) * t + math.sin(t * 4 + seed * 2) * .05)); rs.append(r * (1.06 - .16 * t + .05 * math.sin(t * 11 + seed)) * (1 if 0 < i < n - 1 else .93))
    o = tube(m, pts, rs, 22, lambda i, a: 1 + .035 * math.sin(a * 3 + i * .22 + seed) + .02 * math.sin(a * 7 - i * .4)); rough_up(o, .035, .11, 1); return pts
# Her log takes the place of the sofa, so she sits down in the same way: top at 0.44, front near z = -1.95 (app: SEAT)
log(-1.45, -2.30, 1.35, -2.22, .262, 1); tube('drift', [(-1.1, .30, -2.38), (-1.32, .58, -2.62), (-1.38, .86, -2.70), (-1.56, 1.05, -2.82)], [.075, .055, .038, .012], 10); tube('drift', [(-1.37, .74, -2.67), (-1.25, .92, -2.80), (-1.22, 1.02, -2.92)], [.03, .02, .007], 8)
# The fire, with a shorter log facing it
F = (1.95, -.75); log(2.78, -.95, 3.32, .42, .245, 5, 'drift2'); log(-3.3, 2.75, -2.0, 3.3, .13, 9)
for i in range(11): a = i / 11 * 6.283 + rnd.uniform(-.1, .1); rock('stone', F[0] + math.cos(a) * .43, .035, F[1] + math.sin(a) * .43, rnd.uniform(.085, .125), i)
cyl('ash', F[0], -.02, F[1], .36, .035, 32)
for i in range(6): a = i * 1.05 + .2; tube('char' if i % 3 else 'drift', [(F[0] + math.cos(a) * .32, .05, F[1] + math.sin(a) * .32), (F[0] + math.cos(a) * .12, .19, F[1] + math.sin(a) * .12), (F[0] - math.cos(a) * .06, .33, F[1] - math.sin(a) * .06)], [.042, .038, .026], 9)
for i in range(7): tube('drift', [(3.55 + rnd.uniform(-.1, .1), .05 + .055 * (i // 3), -1.35 + i % 3 * .11), (4.05 + rnd.uniform(-.1, .1), .06 + .055 * (i // 3), -1.45 + i % 3 * .11)], [.045, .04], 9)
# A blanket for two, with a basket and a lantern
B, T = (-2.25, -.25), 17
def blanket(u, w):
    x, z = (u - .5) * 1.9, (w - .5) * 1.45; X, Z = turned(x, z, B, T); return X, .014 + .016 * fbm(X * 3.3, 0, Z * 3.3, 7, 3) + .02 * max(0, math.sin(x * 5 + z * 3 + 1)) ** 6 + .012 * math.exp(-min(.95 - abs(x), .72 - abs(z)) * 30) * math.sin(x * 11 + z * 9), Z
o = grid('rug1', blanket, 95, 72); o.data.flip_normals(); o.data.materials.append(MATS['rug2'][0]); o.data.materials.append(MATS['rug3'][0])
for i, p in enumerate(o.data.polygons): c = i % 95 / 95; p.material_index = 1 if min(abs(c - q) for q in (.12, .88, .5)) < .035 else 2 if min(abs(c - q) for q in (.19, .81, .43, .57)) < .012 else 0
bx, bz = turned(-.62, -.42, B, T)
box('wicker', bx, .03, bz, .42, .23, .29, .03, 3, T + 8); box('wicker', bx, .262, bz, .44, .022, .31, .008, 2, T + 8); tube('wicker', [(bx + math.cos(a) * .19, .2 + math.sin(a) * .25, bz - math.cos(a) * .03) for a in np.linspace(0, math.pi, 18)], .010, 8); cushion('cloth', *turned(-.18, -.52, B, T)[:1], .02, turned(-.18, -.52, B, T)[1], .36, .06, .28, T - 20)
px_, pz_ = turned(.30, -.40, B, T); cyl('ceramic', px_, .03, pz_, .07, .012, 36, .12)
for i in range(6): ball('fruit', px_ + math.cos(i * 1.2) * .05 * (i > 0), .072 + .03 * (i == 0), pz_ + math.sin(i * 1.2) * .05 * (i > 0), .034)
lx, lz = turned(.80, -.52, B, T)
cyl('brass', lx, .02, lz, .075, .02, 32); cyl('brass', lx, .23, lz, .07, .05, 32, .025); [cyl('brass', lx + .062 * math.cos(a), .04, lz + .062 * math.sin(a), .005, .2, 8) for a in np.linspace(0, 6.283, 5)[:4]]; tube('brass', [(lx + math.cos(a) * .055, .27 + math.sin(a) * .075, lz) for a in np.linspace(0, math.pi, 14)], .005, 6); cyl('ceramic', lx, .04, lz, .027, .085, 20)
# A surfboard stood in the sand
def deck(side):
    def f(u, w): t = w; wide = .27 * (math.sin(min(1, t * 1.02) ** .62 * math.pi)) ** .55 + .002; k = (u - .5) * 2; y = -.28 + 2.1 * t; return -3.75 + k * wide, y, -2.75 - .10 * t ** 3 - .06 * t + side * .035 * math.sqrt(max(0, 1 - k * k)) * math.sin(min(1, t * 1.04) * math.pi) ** .4
    return f
for sd in (1, -1):
    o = grid('board', deck(sd), 24, 60); o.data.materials.append(MATS['stripe'][0])
    for i, p in enumerate(o.data.polygons): p.material_index = int(abs(i % 24 - 11.5) < 1 or i // 24 in (40, 41, 44))
    if sd > 0: o.data.flip_normals()
# Rocks at the water's edge
for i, (x, z, r_) in enumerate([(-6.6, -5.6, .62), (-7.6, -5.0, .42), (-7.5, -6.5, .85), (-6.0, -6.3, .26), (-9.0, -6.2, 1.1), (6.9, 4.9, .36), (7.4, 5.4, .22), (-5.7, -5.2, .16), (9.3, -6.9, .7), (10.4, -6.2, .45)]): rock('rock', x, ground(x, z) + r_ * .22, z, r_, 40 + i, 4)
# Palms. The trunks are baked with everything else; the leaves are a mesh of their own, so that the wind can move them.
PALMS = [(-5.1, -3.0, 6.4, 1.5, -.5, 1), (-6.3, -1.9, 7.6, .5, -1.4, 2), (6.5, -2.9, 5.8, -1.6, -.4, 3), (8.8, 6.6, 7.4, -.9, .6, 4), (-9.2, 6.0, 8.0, .8, -.6, 5)]  # app: BLOCKS
leaf, FRONDS, LIFTS = [], [], (1.15, .75, .35, -.05, -.5)  # five shapes of leaf, from upright to hanging, each placed many times
def frond(top, a, lift, long, tone):
    d = np.array([math.cos(a), 0, math.sin(a)]); p = np.array(top, float); e = lift; n = 26; q = random.Random(int(lift * 1000)); step = long / n; roll = q.uniform(-.25, .25); spine = []
    for i in range(n + 1): spine.append((p.copy(), e)); p += (d * math.cos(e) + np.array([0, math.sin(e), 0])) * step; e -= (.035 + .055 * (i / n)) * (1.2 + .4 * q.random())
    across = np.array([-d[2], 0, d[0]])
    for i in range(n): leaf.append((spine[i][0], spine[i + 1][0], across * .020 * (1 - i / n), i / n, tone * .8, 1)) # the stalk
    for i in range(2, n * 2 + 1):
        t = i / (n * 2); j = min(n - 1, i // 2); c, e0 = spine[j]; c = c + (spine[j + 1][0] - c) * (i % 2) / 2; fwd = d * math.cos(e0) + np.array([0, math.sin(e0), 0]); up = np.cross(fwd, across); up *= np.sign(up[1]) or 1
        l = .62 * math.sin(min(1, .16 + t * .9) * math.pi) ** .7 * (long / 2.6)
        for s in (-1, 1):
            if q.random() < .04: continue
            w = across * s * math.cos(roll) + up * (.30 + .1 * q.random()); out = w * .80 + fwd * (.55 + .5 * t); out /= np.linalg.norm(out); mid = c + out * l * .5; tip = c + out * l * .93 - np.array([0, .16 + .15 * q.random(), 0]) * l * 1.2; wide = np.cross(out, up); wide /= np.linalg.norm(wide); tn = tone * q.uniform(.8, 1.2)
            leaf.append((c, mid, wide * .017, t, tn, 0)); leaf.append((mid, tip, wide * .015, t, tn, 2))
for x, z, h, lx_, lz_, sd in PALMS:
    q = random.Random(sd); y0 = ground(x, z) - .15; n = 34; pts = [(x + lx_ * (i / n) ** 1.7, y0 + h * i / n, z + lz_ * (i / n) ** 1.7) for i in range(n + 1)]; tube('trunk', pts, [(.17 * (1 - .42 * i / n) + .10 * math.exp(-i / 2.2)) * (1 + .055 * (i % 2)) for i in range(n + 1)], 14); top = pts[-1]
    for i in range(7): a = i * .9 + sd; ball('nut', top[0] + math.cos(a) * .16, top[1] - .17 - .05 * (i % 2), top[2] + math.sin(a) * .16, .085, 1.15, 12)
    ball('trunk', top[0], top[1] - .02, top[2], .13, 1.3, 14)
    for i in range(25): e = 1.15 - 1.75 * (i / 25) ** .85; FRONDS.append([round(float(top[0]), 3), round(float(top[1]) + .04, 3), round(float(top[2]), 3), round(i * 2.39996 + q.uniform(-.2, .2), 3), round(q.uniform(.9, 1.15), 3), round((1.0 - .35 * (i / 25)) * q.uniform(.85, 1.15), 3), int(np.argmin([abs(e - l) for l in LIFTS]))])
things = join(PARTS)
# Sand under it all, so its light bounces up. It is left out of the bake itself.
me = bpy.data.meshes.new('s'); me.from_pydata([P(-60, -.003, 60), P(60, -.003, 60), P(60, -.003, -9), P(-60, -.003, -9)], [], [(0, 1, 2, 3)]); so = bpy.data.objects.new('s', me); S.collection.objects.link(so); mat('sandy', (.46, .37, .27)); me.materials.append(MATS['sandy'][0])
world(np.load(f'{TMP}/beach-all.npy'), 1.0)
if '--look' in sys.argv: look(TMP, 'beach-look', [((-1, 1.7, 5.5), (0, 1.0, -3)), ((2.5, 1.5, 2.6), (-1.2, .3, -1.2))], 16)
size = 1024 if DRAFT else 2048; save(bake(things, 'colour', size, 2), f'{OUT}/things.webp', 1.0, 86); save(bake(things, 'normal', size, 2) * 1.0, f'{OUT}/things-normal.webp', None, 86); save(calm(bake(things, 'light', 1024, 16 if DRAFT else 72)), f'{OUT}/things-light.webp', 4.0, 88)
out = {'things': shape(things)}
out['fronds'] = FRONDS; out['leaves'] = []
for lift in LIFTS:
    leaf.clear(); frond((0, 0, 0), 0, lift, 2.6, 1); v, n_, c_, idx = [], [], [], []
    for a, b, w, t, tone, kind in leaf:
        k = len(v); f = np.cross(b - a, w); f /= np.linalg.norm(f) + 1e-9; f *= np.sign(f[1]) or 1; w2 = w * (0.12 if kind == 2 else 1); v += [a - w, a + w, b + w2, b - w2]; n_ += [f] * 4; base = (np.array([.095, .125, .032]) if kind != 1 else np.array([.20, .19, .07])) * tone; c_ += [[*base, t]] * 4; idx += [k, k + 1, k + 2, k, k + 2, k + 3]
    v, n_, c_ = np.array(v, np.float32), np.array(n_), np.array(c_, np.float32); lo, hi = v.min(0), v.max(0); c_[:, :3] = encode(c_[:, :3], 1)
    out['leaves'].append({'lo': lo.tolist(), 'size': (hi - lo).tolist(), 'position': b64(np.round((v - lo) / (hi - lo) * 65535).astype(np.uint16)), 'normal': b64(np.round(np.c_[n_, np.zeros(len(n_))] * 127).astype(np.int8)), 'colour': b64(np.round(c_.clip(0, 1) * 255).astype(np.uint8)), 'index': b64(np.array(idx, np.uint32))})
# The lie of the land, close together near the middle and wide apart far off.
xs = np.sinh(np.linspace(-1, 1, 161) * 4.2); xs = xs / xs[-1] * 420; zs = np.concatenate([np.linspace(-26, 8, 70), 8 + (np.linspace(0, 1, 71)[1:] ** 2.2) * 190]); y = heights(xs, zs)
out['land'] = {'x': xs.round(3).tolist(), 'z': zs.round(3).tolist(), 'lo': float(y.min()), 'size': float(y.max() - y.min()), 'y': b64(np.round((y - y.min()) / (y.max() - y.min()) * 65535).astype(np.uint16))}
# Tufts of grass on the dunes: x, y, z, size
r = np.random.default_rng(2); t = []
while len(t) < 1500:
    x, z = r.normal(0, 34), 8.5 + abs(r.normal(0, 17)); p = fbm(x / 5, 0, z / 5, 77, 3)
    if r.random() < (p - .34) * 4 * min(1, (z - 8) / 5): t.append([round(float(x), 2), round(float(ground(x, z)) - .03, 2), round(float(z), 2), round(float(r.uniform(.55, 1.15)), 2)])
out['grass'] = t; json.dump(out, open(f'{OUT}/beach.json', 'w'), separators=(',', ':')); print('beach.json', os.path.getsize(f'{OUT}/beach.json') // 1024, 'KB')
