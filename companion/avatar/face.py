# Makes the close-up pictures of her face: 2.8 times finer than the base picture, with every brow hair, pore and lip crease drawn in.
#   python avatar/face.py <texture folder>     (run after textures.py)
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter

T = sys.argv[1]; rng = np.random.default_rng(8)
X0, Y0, S, N = 655, 389, 738, 2048  # the square of face.png these cover; look.js uses the same numbers
K = N / 1476                        # points below were read off a 1476 pixel view
g = lambda a, s: gaussian_filter(a, s if np.ndim(a) == 2 or np.ndim(s) else (s, s, 0))
crop = lambda f, r=Image.LANCZOS: np.asarray(Image.open(f'{T}/{f}').convert('RGB').crop((X0, Y0, X0 + S, Y0 + S)).resize((N, N), r), np.float32) / 255
c = crop('face.png'); yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / K
spot = lambda x, y, rx, ry: np.exp(-(((xx - x) / rx) ** 2 + ((yy - y) / ry) ** 2))
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))

# Where things are.
red = c[..., 0] - c[..., 1] * 1.28
lips = g(smooth(.06, .16, g(red, 3)) * (spot(738, 893, 205, 95) > .37), 3)
eyes = np.clip(spot(450, 385, 120, 62) + spot(1028, 385, 120, 62), 0, 1)
lids = np.clip(spot(450, 330, 130, 45) + spot(1028, 330, 130, 45), 0, 1)
nose = spot(738, 610, 150, 110); cheeks = np.clip(spot(330, 620, 230, 210) + spot(1150, 620, 230, 210), 0, 1)
hairy = np.clip(1 - smooth(.28, .50, g(c.mean(2), 5)), 0, 1)

# Even out the large red blotches a little, and crisp up what the photograph holds.
flat = (1 - lips) * (1 - hairy) * (1 - np.clip(eyes * 1.5, 0, 1)); mid, low = g(c, 10), g(c, 95)
c = c - ((mid - low) * .80 * flat[..., None]); c = c + (c - g(c, 3.2)) * .45

# Rested skin: lift the brown shade painted round the eyes and beside the nose and mouth, and add a little colour high on the cheeks.
tired = np.clip(spot(450, 330, 190, 75) + spot(1028, 330, 190, 75) + .8 * spot(470, 470, 170, 50) + .8 * spot(1008, 470, 170, 50) + .5 * spot(560, 760, 60, 130) + .5 * spot(918, 760, 60, 130) + .9 * spot(738, 785, 210, 60) + .9 * spot(510, 900, 80, 90) + .9 * spot(966, 900, 80, 90) + .6 * spot(738, 1010, 200, 45), 0, 1) * (1 - hairy) * (1 - lips)
clear = np.median(low[int(560 * K):int(700 * K), int(250 * K):int(420 * K)].reshape(-1, 3), 0); c = c + (clear - low) * (.95 * tired)[..., None]
# The corners of the mouth: the photograph holds a dark crease there, which would show as a line when her lips narrow.
corner = np.clip(spot(533, 885, 34, 15) + spot(939, 885, 34, 15), 0, 1) * .85; c = c + np.maximum(0, g(c, 26) - c) * corner[..., None]
blush = (spot(360, 590, 240, 130) + spot(1118, 590, 240, 130) + .6 * spot(738, 600, 90, 80))[..., None]; c = c * (1 + blush * np.array([.030, -.095, -.080]))

# Freckles: small, pale and uneven, over the nose and the tops of the cheeks.
dots = np.zeros((N, N), np.float32); where = np.clip(spot(738, 560, 260, 90) + .8 * spot(400, 590, 170, 110) + .8 * spot(1078, 590, 170, 110), 0, 1)
for s, n, a in ((1.6, 900, .9), (2.6, 330, 1.0), (3.6, 60, 1.1)): m = np.zeros((N, N), np.float32); m[rng.integers(0, N, n), rng.integers(0, N, n)] = rng.uniform(.3, 1, n); dots += g(m, s) * s * s * 6.28 * a
c = c * (1 - np.clip(dots, 0, 1)[..., None] * (where * (1 - lips))[..., None] * np.array([.20, .34, .42]))

# Pores: small pits, denser and larger on the nose and inner cheeks.
h = np.zeros((N, N), np.float32); n = 30000; px, py = rng.integers(0, N, n), rng.integers(0, N, n); size = rng.uniform(.6, 1.0, n)
for s, lo, hi in ((1.1, .6, .78), (1.6, .78, .92), (2.2, .92, 1.0)):
    m = np.zeros_like(h); k = (size >= lo) & (size < hi); np.add.at(m, (py[k], px[k]), 1.0); h -= g(m, s) * s * s * 5.0
where = .35 + .75 * nose + .55 * cheeks + .25 * spot(738, 150, 400, 120); where = where * (1 - lips) * (1 - eyes * .85); pits = h * where
# The faint criss-cross grain between pores.
def grain(ax, ay):
    q = g(rng.standard_normal((N, N)).astype(np.float32), (ay, ax)); return q / q.std()
weave = -np.abs(grain(1.2, 3.4)) - np.abs(grain(3.4, 1.2)); weave -= g(weave, 8); lump = grain(6, 6)
# Creases run up and down the lips, and lie flat along the eyelids.
crease = -np.maximum(0, grain(2.0, 17) - .15) - .5 * np.maximum(0, grain(4.5, 26) - .3)
lidline = -np.abs(grain(16, 1.7)) * lids * (1 - np.clip(hairy, 0, 1))
height = pits * 1.0 + weave * .16 * (1 - lips) + lump * .10 * (1 - lips) + crease * lips * .8 + lidline * .28
photo = c.mean(2); height += np.clip((photo - g(photo, 4)) * 9, -1, .6) * (1 - hairy) * .5
c *= (1 + .055 * np.clip(pits, -1.6, 0) + .018 * weave * (1 - lips) + .035 * crease * lips)[..., None]
c = c * (1 + (np.array([.96, .90, .82]) - 1) * lips[..., None])

# Brows: soften the painted ones, then lay about four hundred hairs along each.
line = np.array([(646, 238), (600, 229), (548, 221), (478, 210), (405, 207), (335, 222), (264, 254)], float); thick = np.array([7, 18, 24, 22, 16, 9, 2])
band = Image.new('L', (N, N)); D = ImageDraw.Draw(band); ss = 2; hair = Image.new('L', (N * ss, N * ss)); H = ImageDraw.Draw(hair)
tone = Image.new('L', (N * ss, N * ss), 128); TD = ImageDraw.Draw(tone)
at = lambda t: np.array([np.interp(t * 6, range(7), line[:, 0]), np.interp(t * 6, range(7), line[:, 1])])
for mirror in (False, True):
    fx = (lambda x: 1478 - x) if mirror else (lambda x: x)
    for t in np.linspace(0, 1, 120):
        p = at(t); r = np.interp(t * 6, range(7), thick) + 8; D.ellipse([(fx(p[0]) - r) * K, (p[1] - r) * K, (fx(p[0]) + r) * K, (p[1] + r + 22) * K], fill=255)
    for i in range(1800):
        t = rng.uniform(0, 1) ** .92; v = rng.uniform(-1, 1); r = np.interp(t * 6, range(7), thick); p = at(t) + (rng.normal(0, 1.5), v * r)
        # Hairs stand up by the nose, then comb outward; low ones rise and high ones fall, meeting along the middle.
        a = np.interp(t, [0, .10, .25, .6, 1], [84, 62, 34, 14, -16]) + v * np.interp(t, [0, .2, .5, 1], [4, 16, 24, 10]) + rng.normal(0, 7); a = np.radians(a)
        l = np.interp(t, [0, .3, .8, 1], [30, 38, 34, 22]) * rng.uniform(.65, 1.1); bend = rng.normal(-.18, .12); pts = []
        for q in np.linspace(0, 1, 9): b = a + bend * q; pts.append(((fx(p[0] - np.cos(b) * l * q)) * K * ss, (p[1] - np.sin(b) * l * q) * K * ss))
        edge = .12 + .88 * min(1, t / .26, (1 - abs(v)) * 2 + .2); f = int(rng.uniform(195, 255) * edge); w = rng.uniform(2.4, 4.2); sh = int(rng.uniform(40, 220))
        for j in range(8): H.line(pts[j:j + 2], fill=max(20, int(f * (1 - .5 * (j / 8) ** 2))), width=max(1, round(w * (1 - j / 10)))); TD.line(pts[j:j + 2], fill=sh, width=4)
band = np.asarray(band.filter(ImageFilter.GaussianBlur(11)), np.float32) / 255
strands = np.asarray(hair.resize((N, N), Image.LANCZOS), np.float32) / 255; tone = np.asarray(tone.resize((N, N), Image.BILINEAR), np.float32) / 255
clean = g(c, 26); clean = clean * (1 + .25 * (1 - smooth(.3, .55, clean.mean(2)))[..., None]) + (c - g(c, 3)) * .4
c = c * (1 - .80 * band[..., None]) + clean * .80 * band[..., None]; c = c * (1 - .20 * g(strands, 8)[..., None] * np.array([.8, 1, 1.1]))
tint = np.array([.070, .040, .026]) + (np.array([.16, .092, .058]) - np.array([.070, .040, .026])) * tone[..., None]
c = c * (1 - (.96 * strands)[..., None]) + tint * (.96 * strands)[..., None]; height += strands * .5

# Eyes: a soft dark line along the upper lashes that widens toward the outer corner, and a hint of shade in the crease.
raw = crop('face.png'); hole = g(((raw[..., 0] > raw[..., 1] * 1.75) & (raw[..., 0] < .62) & (np.abs(yy - 385) < 60) & ((np.abs(xx - 450) < 120) | (np.abs(xx - 1028) < 120))).astype(np.float32), 2)
wing = np.clip(np.abs(xx - 739) / 380, 0, 1) ** 3; up = lambda d: np.roll(hole, -int(d * K), 0); liner = np.clip(g(np.clip(np.maximum(up(5), up(9) * (.5 + .5 * wing)) - hole, 0, 1), 3), 0, 1)
c = c * (1 - .78 * liner[..., None]) * (1 - (.16 * np.clip(g(np.clip(up(30) - hole, 0, 1), 9), 0, 1))[..., None] * np.array([.7, 1, 1.1]))

# Red = lean left or right, green = lean up or down, blue = how rough: pits and creases dull, lips and lids smoother.
gy, gx = np.gradient(g(height, .7)); lean = lambda a: np.clip(.5 - a * .5, 0, 1)
rough = .5 - .16 * np.clip(-pits, 0, 1.5) * -1 + .05 * lump * (1 - lips) + .04 * weave - .17 * lips - .10 * nose - .06 * np.clip(eyes, 0, 1) + .25 * strands + .1 * np.clip(-crease, 0, 1) * lips
fine = np.dstack([lean(gx), lean(-gy), np.clip(rough, 0, 1)])
save = lambda a, n: Image.fromarray(np.clip(a * 255 + .5, 0, 255).astype(np.uint8)).save(f'{T}/{n}')
save(c, 'face_close.png'); save(fine, 'face_fine.png')
