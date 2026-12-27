"""Paints the twigs the trees of the adventure world are made of: an oak sprig on the left, a fir branch on the right.

    python adventure/leaves.py web/adventure
"""
import math, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
rng = np.random.default_rng(8); K = 4; N = 512 * K; im = Image.new('RGBA', (N * 2, N), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
def tone(lo, hi, dark): t = rng.uniform(); return tuple(int(255 * dark * (a + (b - a) * t)) for a, b in zip(lo, hi)) + (255,)
def leaf(x, y, a, l, dark):  # a lobed oak leaf with a pale vein
    c = tone((.22, .33, .08), (.42, .50, .13), dark); pts = []
    for s in (1, -1):
        ts = np.linspace(0, 1, 22) if s > 0 else np.linspace(1, 0, 22)
        for t in ts: w = s * l * .30 * math.sin(math.pi * t ** .8) * (1 + .24 * math.sin(t * 22)); pts.append((x + math.cos(a) * t * l - math.sin(a) * w, y + math.sin(a) * t * l + math.cos(a) * w))
    d.polygon(pts, fill=c); half = [(x, y)] + pts[:22]; d.polygon(half, fill=tuple(int(v * .84) for v in c[:3]) + (255,)); d.line([(x, y), (x + math.cos(a) * l * .92, y + math.sin(a) * l * .92)], fill=tuple(min(255, int(v * 1.35)) for v in c[:3]) + (255,), width=K)
twigs = []
def twig(x, y, a, l, n):
    for i in range(8):
        X, Y = x + math.cos(a) * l / 8, y + math.sin(a) * l / 8; d.line([(x, y), (X, Y)], fill=(70, 52, 34, 255), width=int(K * (1.2 + n))); x, y = X, Y; a += rng.uniform(-.16, .16); twigs.append((x, y, a))
        if n and i in (1, 2, 3, 4, 5, 6): twig(x, y, a + rng.choice([-1, 1]) * rng.uniform(.5, 1.1), l * rng.uniform(.4, .62), n - 1)
twig(N * .5, N * .98, -math.pi / 2, N * .72, 2)
order = [(rng.uniform(.45, 1.05), *twigs[int(k)]) for k in rng.integers(0, len(twigs), 1000)]
for dark, x, y, a in sorted(order):
    a += rng.choice([-1, 1]) * rng.uniform(.3, 1.3); l = N * rng.uniform(.05, .08); ex, ey = x + math.cos(a) * l, y + math.sin(a) * l
    if (ex - N / 2) ** 2 + (ey - N * .5) ** 2 < (N * .485) ** 2: leaf(x, y, a, l, dark)
# the fir: a stem with side shoots, all bristling
def shoot(x, y, a, l, depth, dark):
    n = int(l / (K * 1.6)); X, Y = x + math.cos(a) * l, y + math.sin(a) * l
    if depth:
        for i in range(3, 19):
            t = i / 20; s = -1 if i % 2 else 1; shoot(x + math.cos(a) * l * t, y + math.sin(a) * l * t, a + s * rng.uniform(.75, .95), l * .46 * (1.08 - t) + N * .03, depth - 1, rng.uniform(.6, 1.05))
    d.line([(x, y), (X, Y)], fill=(74, 56, 38, 255), width=K * (2 + depth * 2))
    for i in range(n):
        t = i / n
        for s in (-1, 1): b = a + s * rng.uniform(.45, .95); q = N * rng.uniform(.022, .034); px, py = x + math.cos(a) * l * t, y + math.sin(a) * l * t; d.line([(px, py), (px + math.cos(b) * q, py + math.sin(b) * q)], fill=tone((.09, .19, .08), (.20, .32, .13), dark), width=K)
shoot(N * 1.5, N * .985, -math.pi / 2, N * .93, 1, .95)
im = im.resize((1024, 512), Image.BOX); a = np.asarray(im, np.float32) / 255; rgb, al = a[..., :3], a[..., 3:]  # the colour is carried past the edges so that no dark rim shows
flat = np.dstack([np.asarray(Image.fromarray((np.dstack([rgb * al, al]) * 255).astype('u1'), 'RGBA').filter(ImageFilter.GaussianBlur(9)), np.float32)]); fill = flat[..., :3] / np.maximum(flat[..., 3:], 1); fill = np.where(flat[..., 3:] > 1, fill, np.array([.24, .32, .11])); rgb = np.where(al > .02, rgb, np.clip(fill, 0, 1))
out = Path(sys.argv[1]) / 'leaves.webp'; Image.fromarray((np.dstack([rgb, al]) * 255).astype('u1'), 'RGBA').save(out, quality=82, exact=True); print(out.stat().st_size // 1024, 'KB')
