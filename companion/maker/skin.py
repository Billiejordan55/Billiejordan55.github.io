# Paints the pictures the creator's faces share: maker/skin.webp (how skin colour varies over a face, around plain skin = 0.5), marks.webp (lips, brows, freckles),
# and fine.webp (pores and creases: bumps in red and green, shine in blue). Colours are chosen on the page, so one set of pictures serves everybody.
#   python maker/skin.py /tmp/raw.npy web/maker      (raw.npy: an average of nine photographed faces laid out for this head, from women.py)
import sys  # run from companion/
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, zoom

raw = np.load(sys.argv[1]) / 255; OUT = sys.argv[2]; N = 2048; rng = np.random.default_rng(8)
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N; yy = 1 - yy  # the same directions as the layout: v goes up
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
def g(a, s):  # wide blurs at a quarter of the size
    s2 = s if a.ndim == 2 else (s, s, 0)
    if s < 12: return gaussian_filter(a, s2)
    q = a[::4, ::4]; b = gaussian_filter(q, s / 4 if a.ndim == 2 else (s / 4, s / 4, 0)); return np.asarray([np.asarray(Image.fromarray(c).resize((N, N), Image.BICUBIC)) for c in (b[None] if a.ndim == 2 else b.transpose(2, 0, 1))]).transpose(1, 2, 0).squeeze()
spot = lambda x, y, rx, ry: np.exp(-(((xx - x) / rx) ** 2 + ((yy - y) / ry) ** 2)).astype(np.float32); both = lambda x, y, rx, ry: spot(x, y, rx, ry) + spot(1 - x, y, rx, ry)

lin = raw ** 2.2; plain = np.median(lin[int(.33 * N):int(.42 * N), int(.22 * N):int(.30 * N)].reshape(-1, 3), 0); lum = lin.mean(2)
# Where the photographs show a face: not hair, ears, the shade under the jaw or the neck.
line = np.interp(np.abs(xx - .5), [0, .20, .30, .335, .36, .5], [.925, .90, .82, .66, .60, .60]); below = np.interp(np.abs(xx - .5), [0, .12, .22, .30, .34, .5], [.315, .33, .40, .50, .58, .60])
inside = g(((yy < line) & (yy > below) & (np.abs(xx - .5) < .315)).astype(np.float32), 26); inside = g(smooth(.45, .98, inside), 40); edge = (inside > .05) & (inside < .5); plain = np.median(lin[edge & (yy > .45) & (yy < .75)], 0)  # plain skin: the side of the face

# ---- brows: taken out of the skin and kept as a mask, with every hair drawn ----
zone = both(.34, .800, .155, .034); zone = smooth(.25, .7, zone); around = g(lum * (1 - zone), 60) / np.maximum(g(1 - zone, 60), 1e-3)
photo = np.clip(1 - lum / np.maximum(around, 1e-3) - .10, 0, 1) * zone; photo = np.clip(photo / np.percentile(photo[zone > .5], 99), 0, 1)
im = Image.new('L', (N * 2, N * 2)); d = ImageDraw.Draw(im); im2 = Image.new('L', (N * 2, N * 2)); d2 = ImageDraw.Draw(im2)
mid = lambda t: np.interp(t, [0, .25, .5, .75, 1], [.800, .8065, .813, .8145, .806]); half = lambda t: np.interp(t, [0, .10, .35, .65, 1], [.0085, .0125, .0125, .0080, .0025])
for side in (0, 1):
    for i in range(900):  # t runs from the inner end to the tail
        t = rng.beta(1.25, 1.25); o = rng.uniform(-1, 1) * (1 - .25 * rng.random()); x = .462 - .235 * t; y0 = mid(t) + o * half(t); lean = np.interp(t, [0, .15, .4, 1], [66, 40, 16, 0]) - 26 * o * smooth(.1, .4, t) + rng.normal(0, 7); l = np.interp(t, [0, .2, .7, 1], [.013, .021, .019, .013]) * rng.uniform(.6, 1.1); pts = []
        for k in range(6):
            q = k / 5; a = np.radians(lean - 26 * q); pts.append((x, y0)); x -= np.cos(a) * l / 5; y0 += np.sin(a) * l / 5
        P = [((p if side else 1 - p) * 2 * N, (1 - q) * 2 * N) for p, q in pts]; (d if rng.random() < .7 else d2).line(P, fill=int(rng.uniform(130, 235)), width=3 if rng.random() < .5 else 2)
hairs = np.maximum(np.asarray(im.resize((N, N), Image.LANCZOS), np.float32), np.asarray(im2.resize((N, N), Image.LANCZOS), np.float32)) / 255
soft = g(hairs, 9); fade = smooth(.036, .080, np.abs(xx - .5)); brows = np.clip(hairs * (.5 + .5 * fade) + soft * .45 * fade, 0, 1)

# ---- lips ----
def poly(pts, blur):
    m = Image.new('L', (N, N)); ImageDraw.Draw(m).polygon([(x * N, (1 - y) * N) for x, y in pts], fill=255); return g(np.asarray(m, np.float32) / 255, blur)
up = [(.386, .442), (.40, .470), (.424, .4925), (.448, .505), (.469, .512), (.485, .510), (.5, .506)]; dn = [(.5, .354), (.47, .355), (.444, .3605), (.42, .372), (.40, .392), (.388, .425)]
ring = up + [(1 - x, y) for x, y in up[::-1]] + [(1 - x, y) for x, y in dn[::-1]] + dn; lips = poly(ring, 5)

# ---- skin with brows and lips taken off ----
r = lin / plain; clear = np.clip(1 - zone * 1.0 - poly(ring, 9) * 1.4, 0, 1); fill = g(r * clear[..., None], 34) / np.maximum(g(clear, 34), 1e-3)[..., None]; clear2 = np.clip(clear - smooth(.30, .22, lum / lum[inside > .9].mean()) * poly(ring, 3), 0, 1); r = r * clear2[..., None] + fill * (1 - clear2[..., None])
r = 1 + (r - 1) * inside[..., None]
low = g(r, 60); r = r / low * (1 + (low - 1) * .62)  # even out the largest blotches: even skin reads as rested
r = 1 + (r - 1) * np.array([.9, .95, 1.0])
lid = both(.355, .735, .062, .020); r = r * (1 - lid[..., None] * np.array([.03, .10, .10])); r *= 1 - both(.355, .706, .055, .006)[..., None] * np.array([.05, .16, .16])  # lids and their rims are a little pinker
nose = spot(.5, .60, .055, .045); cheeks = both(.27, .60, .085, .07); r *= 1 - (cheeks * .8 + nose * .45)[..., None] * np.array([-.01, .055, .045]); ear = both(.06, .60, .09, .16); r *= 1 - ear[..., None] * np.array([.0, .13, .12])
def noise(s): q = gaussian_filter(rng.standard_normal((N, N)).astype(np.float32), s); return q / q.std()
r *= 1 + .016 * noise(3)[..., None] * np.array([.5, 1, 1.1]) + .020 * noise(14)[..., None] * np.array([.4, 1, 1.1])
Image.fromarray(np.uint8(np.clip(r * .5, 0, 1) ** (1 / 2.2) * 255 + .5)).save(f'{os.path.dirname(os.path.abspath(__file__))}/skin.webp', quality=90, method=6)

# ---- freckles ----
fr = np.zeros((N, N), np.float32); where = np.clip(cheeks * 1.1 + spot(.5, .62, .10, .05) + .30 * spot(.5, .86, .22, .07) + .2 * inside, 0, 1) * inside
for s, n, a in ((2.0, 2600, .5), (3.4, 900, .8), (5.0, 220, .9)):
    m = np.zeros((N, N), np.float32); px, py = rng.integers(0, N, n * 3), rng.integers(0, N, n * 3); ok = rng.random(n * 3) < where[py, px]; m[py[ok], px[ok]] = rng.uniform(.4, 1, ok.sum()); fr = np.maximum(fr, np.clip(g(m, s) * s * s * 2 * np.pi * a, 0, 1))
fr *= .75 + .25 * noise(2).clip(-1, 1)
Image.fromarray(np.uint8(np.clip(np.stack([lips, brows, fr], -1), 0, 1) * 255 + .5)).save(f'{OUT}/marks.webp', quality=92, method=6)

# ---- pores and creases ----
h = np.zeros((N, N), np.float32); n = 110000; px, py = rng.integers(0, N, n), rng.integers(0, N, n); size = rng.uniform(.6, 1.0, n)
for s, lo, hi in ((1.0, .6, .80), (1.45, .80, .94), (2.0, .94, 1.0)):
    m = np.zeros_like(h); k = (size >= lo) & (size < hi); np.add.at(m, (py[k], px[k]), 1.0); h -= g(m, s) * s * s * 4.2
pit = .40 + .85 * nose + .60 * both(.36, .60, .08, .07) + .25 * spot(.5, .87, .2, .06); eyesz = np.clip(both(.355, .715, .075, .03), 0, 1)
def grain(ax, ay): q = gaussian_filter(rng.standard_normal((N, N)).astype(np.float32), (ay, ax)); return q / q.std()
weave = -np.abs(grain(1.1, 3.0)) - np.abs(grain(3.0, 1.1)); weave -= g(weave, 8)
photoFine = g(lum, 1.2) - g(lum, 5); photoFine /= photoFine[inside > .9].std()  # what the photographs themselves hold
crease = -np.abs(grain(2.4, 16)); crease -= g(crease, 14); crease2 = -np.abs(grain(1.4, 9)); crease2 -= g(crease2, 9)
H = (h * pit + weave * .15 + photoFine * .10 * inside) * (1 - lips) * (1 - .7 * eyesz) + lips * (crease * 1.15 + crease2 * .5) + eyesz * (1 - lips) * -np.abs(grain(9, 1.3)) * .16 + brows * .5
dx, dy = np.gradient(H, axis=1), np.gradient(H, axis=0); k = .55; shine = .5 + np.clip(-(h * pit) * .10, 0, .22) + .10 * eyesz - .16 * spot(.5, .60, .04, .10) - .08 * spot(.5, .87, .16, .05) + .05 * cheeks - lips * .10 + brows * .15
Image.fromarray(np.uint8(np.clip(np.stack([.5 - dx * k * .5, .5 - dy * k * .5, shine], -1), 0, 1) * 255 + .5)).save(f'{OUT}/fine.webp', quality=88, method=6)

# Her eyes start from the painted eye in Mira's model; the page recolours the iris.
import base64, io, json
G = json.load(open('web/character.json')); im = next(i for i in G['images'] if i['name'] == 'eye'); v = G['bufferViews'][im['bufferView']]; at = v.get('byteOffset', 0)
Image.open(io.BytesIO(base64.b64decode(G['buffers'][0]['uri'].split(',')[1])[at:at + v['byteLength']])).convert('RGB').save(f'{OUT}/iris.webp', quality=90, method=6)
print('painted')
