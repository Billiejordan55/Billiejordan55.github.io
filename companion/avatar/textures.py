# Makes the avatar's textures: recoloured Rocketbox skin and hair, and painted hazel eyes, hair strands and brocade.
#   python avatar/textures.py <Rocketbox checkout> <output folder>
import glob, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter, map_coordinates

SRC, OUT = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(3)
src = lambda k, n='07': Image.open(glob.glob(f'{SRC}/Assets/Avatars/Adults/Female_Adult_{n}/Textures/*_{k}.tga')[0])
save = lambda a, n: (a if isinstance(a, Image.Image) else Image.fromarray(np.clip(a * 255 + .5, 0, 255).astype(np.uint8))).save(f'{OUT}/{n}')
lum = lambda a: a @ np.array([.3, .59, .11], np.float32)

# Face: remove the red ear studs, deepen the hair.
f = np.asarray(src('head_color').convert('RGB'), np.float32) / 255
for cx, cy in ((.2575, .387), (.7475, .387)):
    y, x = np.mgrid[0:2048, 0:2048]; d = np.hypot(x - cx * 2048, y - cy * 2048); m = np.clip((38 - d) / 10, 0, 1)[..., None]
    ring = (d > 42) & (d < 60); f = f * (1 - m) + f[ring].mean(0) * m
# Young, even skin: one clear tone under the photograph, without its blotches and freckles. Lips, brows, lashes, ears and hair keep theirs.
y, x = np.mgrid[0:2048, 0:2048].astype(np.float32); blur = lambda a, s: gaussian_filter(a, (s, s, 0) if np.ndim(a) == 3 else s)
soft = blur(f, 11); warm = soft[..., 0] - soft[..., 1] * 1.28; part = ((soft[..., 0] > .50) & (soft[..., 0] - soft[..., 2] > .10) & ((warm < .10) | ((np.abs(x - 1024) < 75) & (y > 520) & (y < 700)))).astype(np.float32)
part *= 1 - np.clip(1.6 * np.exp(-((x - 1024) / 120) ** 4 - ((y - 838) / 52) ** 4), 0, 1); part[(x < 290) & (y > 1190) | (x < 620) & (y > 1480)] = 0; part = blur(part, 5) * part
low = blur(f * part[..., None], 42) / (blur(part, 42)[..., None] + 1e-3); TONE = np.array([.775, .550, .420], np.float32); spots = blur(f, 1.6) - blur(f, 15)
f = np.clip(f + part[..., None] * ((TONE - low) * .82 - spots * .72), 0, 1)
save(f, 'face.png')
n = np.asarray(src('head_normal').convert('RGB'), np.float32) / 255; k = (.55 * np.exp(-((x - 1024) / 420) ** 6 - ((y - 740) / 420) ** 6))[..., None]; save(n * (1 - k) + np.array([.5, .5, 1], np.float32) * k, 'face_normal.png')

b = np.asarray(src('body_color').convert('RGB'), np.float32) / 255
for kind, name in (('body_color', 'hands'), ('body_normal', 'hands_normal')):  # the base's left wrist has a bracelet painted on: cover it with the other wrist, mirrored
    im = src(kind, '17').convert('RGB'); k = im.width / 2048; box = [round(v * k) for v in (1915, 570, 1985, 1050)]; W = im.width
    patch = np.asarray(im.crop((W - box[2], box[1], W - box[0], box[3])))[:, ::-1].copy()
    if 'normal' in kind: patch[..., 0] = 255 - patch[..., 0]
    im.paste(Image.fromarray(patch), box[:2]); im.save(f'{OUT}/{name}.png')
src('body_normal').convert('RGB').save(f'{OUT}/body_normal.png')
g = lum(b)[..., None]; save(np.clip(g * .30, 0, 1) * np.array([.95, .95, 1.05]), 'legs.png')

a = src('opacity_color').convert('RGBA'); al = np.asarray(a)[..., 3]; z = np.zeros((*al.shape, 4), np.uint8); z[..., :3] = (18, 12, 9); z[..., 3] = al; Image.fromarray(z).save(f'{OUT}/lashes.png')

# Eye: polar layout, centre = pupil, edge = back of the eyeball (radius .5 = 180 degrees).
n = 1024; y, x = np.mgrid[0:n, 0:n] / (n - 1) - .5; r = np.hypot(x, y); t = np.arctan2(y, x); ang = r / .5 * 180
noise = lambda s, sh=(n, n): (lambda q: (q - q.mean()) / q.std())(gaussian_filter(rng.standard_normal(sh).astype(np.float32), s, mode='wrap'))
IR, PU = 29.5, 10.5
rays = gaussian_filter(rng.standard_normal((64, 1440)), (6, 1.1), mode='wrap'); rays += .7 * gaussian_filter(rng.standard_normal((64, 1440)), (14, 3), mode='wrap') * 2; rays /= rays.std()
k = np.clip((ang - PU) / (IR - PU), 0, 1); ray = map_coordinates(rays, [k * 63, (t / (2 * np.pi) % 1) * 1439], order=1, mode='wrap')
mix = lambda A, B, w: np.asarray(A, np.float32) * (1 - w[..., None]) + np.asarray(B, np.float32) * w[..., None]
amber, green, rim = (.40, .235, .10), (.285, .24, .125), (.075, .075, .06)
iris = mix(amber, green, np.clip((k + ray * .10 - .30) / .35, 0, 1)); iris = iris * (1 + .24 * ray[..., None]) * (1.15 - .25 * k[..., None])
iris = mix(iris, rim, np.clip((k - .80) / .20, 0, 1) ** 1.3 * .9); iris = mix((.008, .007, .007), iris, np.clip((ang - PU + .5) / 1.4 + ray * .06, 0, 1))
scl = mix((.77, .735, .70), (.62, .40, .34), np.clip((ang - 42) / 50, 0, 1)); v = np.zeros((n, n), np.float32)
vi = Image.new('L', (n, n)); dr = ImageDraw.Draw(vi)
for _ in range(110):
    th = rng.uniform(0, 2 * np.pi); q = .30; pts = []
    while q > rng.uniform(.10, .16): pts.append((n / 2 + q * n * np.cos(th), n / 2 + q * n * np.sin(th))); q -= .006; th += rng.normal(0, .035)
    if len(pts) > 1: dr.line(pts, fill=int(rng.uniform(40, 130)), width=int(rng.integers(1, 3)))
v = np.asarray(vi.filter(ImageFilter.GaussianBlur(1)), np.float32) / 255; scl = mix(scl, (.62, .20, .16), v * .55 * np.clip((ang - 32) / 25, 0, 1))
save(mix(iris, scl, 1 / (1 + np.exp(-(ang - IR) / 1.0))), 'eye.png')

# Hair: eight locks side by side, root at the top, dense to wispy.
W, H = 256, 2048; img = np.zeros((H, W * 8, 4), np.float32)
base = np.array([.120, .082, .062]); warm = np.array([.27, .180, .118])
for c in range(8):
    dense = [330, 270, 210, 140, 90, 56, 30, 12][c]; layer = Image.new('RGBA', (W * 2, H), (0, 0, 0, 0)); cols = np.zeros((H, W, 3), np.float32); A = np.zeros((H, W), np.float32)
    lay = Image.new('L', (W * 2, H)); 
    order = rng.permutation(dense); shade = np.zeros((H, W * 2), np.float32); D = Image.new('F', (W * 2, H), 0.0); d1, d2 = ImageDraw.Draw(lay), ImageDraw.Draw(D)
    for i in order:
        x0 = 30 + (W * 2 - 60) * (i + rng.uniform(0, 1)) / dense; pull = rng.uniform(.0, .55) + (.18 if c > 4 else 0); ln = 1 - rng.uniform(0, 1) ** 1.4 * (.45 if c < 2 else .55); st = rng.uniform(0, .05); ph, am, fr = rng.uniform(0, 6.3), rng.uniform(1, 10), rng.uniform(2, 6)
        ys = np.linspace(st, ln, 40); xs = x0 + (W - x0) * pull * ys ** 2 + am * ys * np.sin(ph + fr * ys); w = 4 if c < 3 else 3; tone = .18 + .62 * rng.uniform(0, 1) ** 1.3
        P = [(float(a), float(b * H)) for a, b in zip(xs, ys)]; d1.line(P, fill=255, width=w); d2.line(P, fill=float(tone), width=w)
    A = np.asarray(lay.filter(ImageFilter.GaussianBlur(.6)).resize((W, H), Image.LANCZOS), np.float32) / 255
    T = np.asarray(D.resize((W, H), Image.BILINEAR), np.float32); yy = np.linspace(0, 1, H)[:, None]
    A *= np.clip(yy / .10, 0, 1) if c > 2 else np.clip(yy / .05, 0, 1) ** .7
    rgb = base * (.35 + 1.25 * T[..., None]) + (warm - base) * (T[..., None] * (.25 + .75 * yy[..., None] ** 1.3)) * .9
    # Single hairs let more light through, so the thin locks are paler.
    rgb = rgb * [1, 1, 1.05, 1.1, 1.2, 1.3, 1.4, 1.5][c]; fill = base * [.8, .8, .85, .9, 1.0, 1.1, 1.2, 1.3][c]; known = np.clip(A * 3, 0, 1)[..., None]; img[:, c * W:(c + 1) * W, :3] = rgb * known + fill * (1 - known); img[:, c * W:(c + 1) * W, 3] = np.clip(A * 1.15, 0, 1)
save(img, 'hair.png')

# Brocade: our own scrolling leaf and blossom pattern, tiling, woven in gold on black with red flowers.
n = 2048; gold = Image.new('L', (n, n)); red = Image.new('L', (n, n)); line = Image.new('L', (n, n))
def tiled(dr, fn):
    for ox in (-n, 0, n):
        for oy in (-n, 0, n): fn(dr, ox, oy)
def spiral(cx, cy, R, a0, sgn, turns=1.35):
    th = np.linspace(0, turns * 2 * np.pi, 90); rr = R * (1 - th / th[-1]) ** .8 + 6; return [(cx + q * np.cos(a0 + sgn * h), cy + q * np.sin(a0 + sgn * h)) for q, h in zip(rr, th)]
def leaf(cx, cy, l, w, a):
    s = np.linspace(0, 1, 16); up = w * np.sin(np.pi * s) ** .8 * (1 - .35 * s); X = np.r_[s * l, s[::-1] * l]; Y = np.r_[up, -up[::-1]] + np.r_[s, s[::-1]] ** 2 * l * .25; c, q = np.cos(a), np.sin(a); return list(zip(cx + X * c - Y * q, cy + X * q + Y * c))
dg, drd, dl = map(ImageDraw.Draw, (gold, red, line)); sh = lambda P, ox, oy: [(float(a + ox), float(b + oy)) for a, b in P]
def scroll(cx, cy, R, a0, sgn):
    P = spiral(cx, cy, R, a0, sgn)
    def go(d, ox, oy):
        Q = sh(P, ox, oy); m = len(Q)
        for i in range(m - 1): d.line(Q[i:i + 2], fill=255, width=int(8 + 20 * np.sin(np.pi * i / m)))
    tiled(dg, go)
    for i in range(6, 66, 9):
        x, y = P[i]; dx, dy = P[i + 1][0] - P[i - 1][0], P[i + 1][1] - P[i - 1][1]; a = np.arctan2(dy, dx) - sgn * rng.uniform(.6, 1.0); L = leaf(x, y, R * .55 * (1 - i / 110), R * .13, a)
        tiled(dg, lambda d, ox, oy: d.polygon(sh(L, ox, oy), fill=255)); tiled(dl, lambda d, ox, oy: d.line(sh([L[0], L[8], L[15]], ox, oy), fill=255, width=5))
def flower(cx, cy, R):
    for ringi, (rr, m) in enumerate(((1, 7), (.68, 6), (.4, 5))):
        for j in range(m):
            a = 2 * np.pi * j / m + ringi * .5; px, py = cx + np.cos(a) * R * rr * .55, cy + np.sin(a) * R * rr * .55; q = R * rr * .47
            tiled(drd, lambda d, ox, oy: d.ellipse([px - q + ox, py - q + oy, px + q + ox, py + q + oy], fill=[150, 205, 255][ringi], outline=0, width=7))
            tiled(dl, lambda d, ox, oy: d.arc([px - q + ox, py - q + oy, px + q + ox, py + q + oy], float(np.degrees(a) - 100), float(np.degrees(a) + 100), fill=255, width=9))
for i in range(6):
    for j in range(6): scroll((i + .5 * (j % 2) + .25) * n / 6, (j + .5) * n / 6, 168, i * 1.7 + j * 2.3, 1 if (i + j) % 2 else -1)
for i in range(6):
    for j in range(6):
        cx, cy = (i + .5 * (j % 2) + .75) * n / 6, j * n / 6
        for k in range(5): L = leaf(cx, cy, 92, 21, k * 1.257 + i); tiled(dg, lambda d, ox, oy: d.polygon(sh(L, ox, oy), fill=255)); tiled(dl, lambda d, ox, oy: d.line(sh([L[0], L[8], L[15]], ox, oy), fill=255, width=5))
for cx, cy, R in ((.14, .22, 150), (.62, .47, 165), (.30, .74, 140), (.86, .93, 130)): flower(cx * n, cy * n, R)
G, Rm, Ln = (np.asarray(m.filter(ImageFilter.GaussianBlur(1.5)), np.float32) / 255 for m in (gold, red, line)); fl = np.clip(Rm * 3, 0, 1); G = np.clip(np.maximum(G * (1 - fl), 0) - Ln * (1 - fl), 0, 1); G = np.maximum(G, Ln * fl)
yy, xx = np.mgrid[0:n, 0:n]; warp = .5 + .5 * np.sin(2 * np.pi * (xx + yy * .5) / 8); weft = .5 + .5 * np.sin(2 * np.pi * (yy - xx * .25) / 8); thread = warp * .5 + weft * .5; grain = np.clip(noise(1.2, (n, n)) * .18 + 1, .3, 1.6); patch = np.clip(noise(90, (n, n)) * .5 + .5, 0, 1)
lay = (np.array([.020, .017, .022]) + thread[..., None] * .018); goldc = np.array([.62, .50, .29]) * (.55 + .55 * thread * grain)[..., None] * (.75 + .35 * patch)[..., None]
redc = mix(np.array([.36, .035, .06]), np.array([.50, .13, .06]), patch) * (.35 + .75 * Rm * (.7 + .4 * thread))[..., None]
col = lay * (1 - fl[..., None]) + redc * fl[..., None]; col = col * (1 - G[..., None]) + goldc * G[..., None]; save(col, 'brocade.png')
ht = gaussian_filter(G * 1.0 + fl * .6, 2, mode='wrap') * 3.2 + thread * .35 * (.4 + G) + noise(70, (n, n)) * 3.0
gy, gx = np.gradient(ht.astype(np.float32)); N = np.dstack([-gx, gy, np.ones_like(ht)]); N /= np.linalg.norm(N, axis=2, keepdims=True); save(N * .5 + .5, 'brocade_normal.png')
save(np.dstack([np.ones_like(G), np.clip(.62 - .24 * G - .1 * fl + .1 * (grain - 1), 0, 1), np.clip(G * .92 + fl * .25, 0, 1)]), 'brocade_orm.png')
