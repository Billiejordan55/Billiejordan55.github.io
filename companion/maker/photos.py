# Gives each starting face the skin, brows, lids and lips of one real photograph (web/maker/face-N.webp).
# Each picture holds how the photograph differs from plain skin (plain = 0.5), so any skin colour chosen on the page can be laid under it.
#   python maker/photos.py <folder of photo-N.png from women.py> web/maker [face ...]      (run maker/skin.py first)
import os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, grey_dilation
IN, OUT = sys.argv[1:3]; N = 2048
# Which of the sixteen photographs each face wears, and whether only its left half is clear of hair and has to serve for both.
WHO = [(3, 0), (8, 0), (6, 0), (10, 0), (7, 1), (15, 0), (14, 0), (4, 1), (0, 0)]
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N; yy = 1 - yy  # v goes up, as in the layout
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
def big(a, s):  # a wide blur, made at an eighth of the size
    q = np.atleast_3d(a)[::8, ::8]; b = gaussian_filter(q, (s / 8, s / 8, 0)); return np.stack([np.asarray(Image.fromarray(b[..., c]).resize((N, N), Image.BICUBIC)) for c in range(b.shape[2])], -1)
spot = lambda x, y, rx, ry: np.exp(-(((xx - x) / rx) ** 2 + ((yy - y) / ry) ** 2)).astype(np.float32); both = lambda x, y, rx, ry: spot(x, y, rx, ry) + spot(1 - x, y, rx, ry)
even = (np.asarray(Image.open(f'{os.path.dirname(os.path.abspath(__file__))}/skin.webp').convert('RGB'), np.float32) / 255) ** 2.2 * 2  # the average of them all, for wherever a photograph shows hair or ears
line = np.interp(np.abs(xx - .5), [0, .20, .30, .335, .36, .5], [.915, .885, .80, .66, .60, .60]); below = np.interp(np.abs(xx - .5), [0, .12, .22, .30, .34, .5], [.30, .315, .38, .50, .58, .60])
inside = ((yy < line) & (yy > below) & (np.abs(xx - .5) < .33)).astype(np.float32); inside = smooth(.5, 1, big(inside, 40)[..., 0])
features = np.clip(smooth(.1, .3, both(.34, .800, .165, .040)) + smooth(.1, .3, both(.355, .725, .10, .05)) + smooth(.1, .3, spot(.5, .435, .16, .11)) + smooth(.1, .3, spot(.5, .575, .10, .05)), 0, 1)
hole = smooth(.35, .75, np.exp(-((np.abs(xx - .5) / .062) ** 4 + (np.abs(yy - .432) / .020) ** 4)))
for face in map(int, sys.argv[3:] or range(9)):
    i, half = WHO[face]; a = np.asarray(Image.open(f'{IN}/photo-{i}.png'), np.float32) / 255
    if half: w = smooth(.47, .53, xx)[..., None]; a = a * (1 - w) + a[:, ::-1] * w
    lin = a ** 2.2; cheek = (inside > .9) & (yy > .45) & (yy < .70) & (features < .05); plain = np.median(lin[cheek], 0); r = lin / plain
    lum = r.mean(2); stray = ((lum < .50) | (r[..., 0] < r[..., 2] * .72)) & (features < .5); stray = big(grey_dilation(stray[::8, ::8], 5).repeat(8, 0).repeat(8, 1).astype(np.float32), 24)[..., 0]; keep = inside * smooth(.35, .05, stray)
    # Even out the light of the studio, but keep the colour of cheeks, nose and lids.
    clear = keep * (1 - features) + 1e-3; low = big(r * clear[..., None], 70) / big(clear, 70); r = r / low * (1 + (low - 1) * .40)
    # The studio's shade under the brows is lifted: the page has shade of its own.
    socket = both(.385, .765, .115, .045)[..., None]; near = big(r, 22); r = r * (1 + (np.maximum(near, .97) / near - 1) * socket.clip(0, 1) * .65 * (1 - smooth(.10, .35, both(.34, .803, .15, .017)))[..., None])
    lips = big(r * (spot(.5, .39, .07, .018) + 1e-4)[..., None], 40) / big(spot(.5, .39, .07, .018) + 1e-4, 40); r = r * (1 - hole[..., None]) + lips * hole[..., None]
    r = np.maximum(r, np.array([.34, .20, .16]) * (.12 + .88 * smooth(.1, .3, spot(.5, .56, .075, .035)))[..., None]); k = keep[..., None]; r = r * k + even * (1 - k)
    Image.fromarray(np.uint8(np.clip(r * .5, 0, 1) ** (1 / 2.2) * 255 + .5)).save(f'{OUT}/face-{face}.webp', quality=88, method=4); print(face, plain.round(3), 'kept', keep[inside > .9].mean().round(2))
