# Weaves the fabrics: small repeating pictures of thread and knit, made here. Colour is added on the page.
#   python wardrobe/cloth.py web/wardrobe
# <name>.webp holds shade in red, roughness in green and the darker weft of denim in blue; <name>_normal.webp the surface.
import os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True); rng = np.random.default_rng(9); N = 512; Y, X = np.mgrid[0:N, 0:N] / N
wave = lambda a: np.sin(2 * np.pi * a)
def noise(s):
    a = gaussian_filter(rng.standard_normal((N, N)), s, mode='wrap'); return (a - a.mean()) / a.std()
def save(name, height, shade, rough, extra=None, deep=2.0):
    gy, gx = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * N / 2, (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * N / 2; k = deep / 100
    n = np.dstack([-gx * k, gy * k, np.ones_like(gx)]); n /= np.linalg.norm(n, axis=2, keepdims=True); q = lambda a: (np.clip(a, 0, 1) * 255).astype(np.uint8)
    Image.fromarray(q(n * .5 + .5)).save(f'{OUT}/{name}_normal.webp', quality=88, method=6)
    Image.fromarray(q(np.dstack([shade, rough * np.ones_like(shade), extra if extra is not None else np.ones_like(shade)]))).save(f'{OUT}/{name}.webp', quality=86, method=6)
    print(name, [os.path.getsize(f'{OUT}/{name}{k}.webp') // 1000 for k in ('', '_normal')], 'KB')
def knit(cols, rows, lean=.33):
    """Rows of V-shaped stitches."""
    x, y = X * cols, Y * rows; u = x % 1; s = np.where(u < .5, 1, -1); d = np.abs(u - .5) * 2  # d: 0 in the middle of the V, 1 at its edges
    v = (y + d * lean * 2) % 1; leg = np.exp(-((d - .5) / .36) ** 4); loop = np.sin(np.pi * v) ** .6; ply = .12 * wave(v * 2 + d * 1.5) ; return leg * loop * (1 + ply), s
fuzz = lambda k: noise(.8) * k + noise(3) * k * .7
h, _ = knit(36, 48); save('jersey', h * .9 + fuzz(.06), .80 + .16 * h + fuzz(.025), .9, deep=.9)                       # 512 px = 4 cm
h, _ = knit(8, 11); f = noise(.7) * .07 + noise(2) * .05; save('knit', h * 4 + f * 3, .55 + .38 * h + f * .7, .95, deep=1.5)     # 512 px = 6 cm
r = .5 + .5 * np.cos(2 * np.pi * X * 12); h2, _ = knit(48, 40); rib = np.clip(r * 1.5, 0, 1) ** .7; save('rib', rib * 2.6 + h2 * .35 + fuzz(.05), .52 + .40 * rib + .07 * h2 + fuzz(.02), .88, deep=1.5)  # 512 px = 4 cm
# Denim: a 3-over-1 twill, blue warp over white weft, with uneven yarn.
W = 64; x, y = X * W, Y * W; ix, iy = np.floor(x), np.floor(y); over = ((ix + iy) % 4 != 0).astype(float); yarnx = np.repeat(rng.uniform(-1, 1, W), N // W)[None, :]; yarny = np.repeat(rng.uniform(-1, 1, W), N // W)[:, None]
warp = np.sin(np.pi * (x % 1)) ** .7; weft = np.sin(np.pi * (y % 1)) ** .7; hh = np.where(over > 0, .5 + .5 * warp, .45 * weft); slub = gaussian_filter(rng.standard_normal((N, N)), (26, 1.2), mode='wrap'); slub /= slub.std()
save('denim', gaussian_filter(hh, .7, mode='wrap') * 1.4 + slub * .08, .62 + .24 * gaussian_filter(hh, .5, mode='wrap') + .06 * yarnx + .055 * slub + noise(.7) * .03, .86, np.clip(gaussian_filter(over, .7, mode='wrap') + yarnx * .05, 0, 1), deep=1.2)  # 512 px = 3 cm
g = noise(9) * .5 + noise(4) * .35; cell = np.abs(noise(5)); crease = np.exp(-(cell / .16) ** 2); save('leather', -crease * .8 + g * .1 + noise(1.2) * .04, .82 - .10 * crease + g * .03, np.clip(.46 + .16 * crease + g * .04, 0, 1), deep=1.2)       # 512 px = 5 cm
rip = np.maximum(np.exp(-(((X * 8) % 1 - .5) / .06) ** 2), np.exp(-(((Y * 8) % 1 - .5) / .06) ** 2)); w = .5 + .25 * wave(X * 128) + .25 * wave(Y * 128); save('nylon', rip * .5 + w * .12 + noise(12) * .1, .86 + .05 * rip + .03 * w, .62, deep=.9)           # 512 px = 4 cm
s = gaussian_filter(rng.standard_normal((N, N)), (24, .8), mode='wrap'); s /= s.std(); save('satin', s * .10, .9 + s * .02, np.clip(.56 + s * .02, 0, 1), deep=.8)                                            # 512 px = 4 cm
