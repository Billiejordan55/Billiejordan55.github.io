# The rooms round the living room: bedroom, kitchen, balcony and games room. build.py runs this once the living room stands, and shares its tools.
# The sizes and openings here are also in src/renderer/floor.js (ROOMS and WALLS), and the seats in its HOME_SEATS. Keep them in step.
def begin(name, bounds, floor_, gloss):
    """Everything made from here on belongs to this room."""
    global PARTS, GLOW
    PARTS, GLOW = [], []; SETS[name] = (PARTS, GLOW); FLOORS[name] = (bounds, floor_.astype(np.float32), gloss.astype(np.float32))
def ground_plan(bounds, n, seed):
    """Coordinates of every pixel of a floor picture, and noise to go with them."""
    x0, x1, z0, z1 = bounds; r = np.random.default_rng(seed); w = n; h = int(n * (z1 - z0) / (x1 - x0)); y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    noise = lambda a, b: cv2.resize(r.random((a, b)).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC); return x0 + (x + .5) / w * (x1 - x0), z0 + (y + .5) / h * (z1 - z0), noise, r
def boards(x, z, noise, r, base, wide=.19, long=2.4, gap=.0025, vary=.55):
    row = np.floor(x / wide).astype(int); row -= row.min(); shift = r.random(row.max() + 1)[row] * long; col = np.floor((z + shift) / long).astype(int); col -= col.min(); tone = r.random((row.max() + 1, col.max() + 1))[row, col]
    f = (1 - vary / 2 + tone * vary + (noise(40, 1000) - .5) * .5)[..., None] * np.array(base); gx = np.abs(x / wide - np.round(x / wide)) * wide; gz = np.abs((z + shift) / long - np.round((z + shift) / long)) * long
    return f * (1 - .75 * ((gx < gap) | (gz < gap)))[..., None]
def rugged(f, gloss, x, z, box_, colours, r, noise, pattern):
    """Lays a woven rug on a floor picture. box_: [min x, max x, min z, max z]."""
    a, b, c = (np.array(k) for k in colours); cx, cz = (box_[0] + box_[1]) / 2, (box_[2] + box_[3]) / 2; dx, dz = np.abs(x - cx) - (box_[1] - box_[0]) / 2, np.abs(z - cz) - (box_[3] - box_[2]) / 2; on = (dx < 0) & (dz < 0); e = -np.maximum(dx, dz)
    rug = np.where(pattern(x - cx, z - cz)[..., None], b, a); rug = np.where(((e > .07) & (e < .1))[..., None], c, rug); weave = (.72 + .56 * r.random(x.shape))[..., None] * (.75 + .5 * noise(9, 9))[..., None]
    return np.where(on[..., None], rug * weave, f).clip(0, 1), np.where(on, 0, gloss)
def chair(m, x, z, turn, high=.46, back=.42):
    """A dining chair. turn: the way whoever sits on it faces, 0 being +z."""
    a = (x, z); [box('metal', sx * .19, 0, sz * .19, .025, high - .04, .025, .003, 1, turn, a) for sx in (-1, 1) for sz in (-1, 1)]; cushion(m, 0, high - .06, 0, .46, .08, .44, turn, a, puff=.05)
    [box('metal', sx * .19, high - .04, -.2, .022, back + .02, .022, .003, 1, turn, a) for sx in (-1, 1)]; cushion(m, 0, high + .12, -.2, .44, back - .12, .06, turn, a, puff=.05)
def shade(x, y, z, r, h, power=3.2, colour=WARM, cord=True):
    """A lit lampshade, hanging from the ceiling or standing on something."""
    o = cyl('ceramic', x, y, z, r, h, 36, r * .8, smooth=True); PARTS.remove(o); light_up(o, colour, power)
    if cord: cyl('metal', x, y + h, z, .006, H - y - h, 6)
def picture_(m, along, at, c, y, w, h, colours, seed):
    """A framed abstract picture on a wall: blocks of colour. along: the way the wall runs. at: the wall's face, with the sign of the way it looks."""
    face, look = at; r = random.Random(seed); d = lambda k: face + look * k
    def slab(m_, a, y_, w_, h_, k, t): box(m_, *((a, y_, d(k + t / 2), w_, h_, t) if along == 'x' else (d(k + t / 2), y_, a, t, h_, w_)), bevel=0)
    slab('metal', c, y, w, h, 0, .025); slab('paper', c, y + .03, w - .06, h - .06, .025, .003)
    for i in range(5): ww, hh = w * r.uniform(.18, .55), h * r.uniform(.12, .5); slab(r.choice(colours), c + r.uniform(-.5, .5) * (w - .16 - ww), y + .07 + r.uniform(0, 1) * (h - .14 - hh), ww, hh, .028 + i * .0015, .0015)

mat('plum', (.105, .06, .075), (.15, .088, .105), (1.6, 1.6, 1.6), 9, .04); mat('slate', (.07, .10, .105), (.115, .15, .15), (1.4, 1.4, 1.4), 9, .06); mat('ink', (.035, .035, .06), (.062, .058, .098), (1.6, 1.6, 1.6), 9, .05); mat('paper', (.42, .38, .32), (.52, .48, .41), (20, 20, 20), 3)
mat('linen', (.42, .37, .34), (.56, .5, .46), (9, 9, 9), 8, bump=.3); mat('blanket', (.17, .035, .045), (.27, .06, .066), (42, 42, 42), 3, bump=.5); mat('steel', (.24, .25, .26), (.32, .33, .34), (1, 24, 24), 4, .55); mat('oven', (.012, .013, .015), None, gloss=.7)
mat('tile', (.10, .17, .165), (.17, .26, .25), (7, 7, 7), 4, .5); mat('deck', (.12, .07, .042), (.21, .13, .08), (22, 22, 1.2), 7, .12); mat('felt', (.012, .13, .095), (.02, .19, .135), (60, 60, 60), 3, bump=.2); mat('maple', (.13, .045, .022), (.24, .095, .042), (3, 14, 14), 7, .4)
mat('gold', (.42, .26, .08), (.52, .33, .11), (60, 60, 60), 3, bump=.4); mat('ivory', (.6, .56, .46), None, gloss=.5); mat('red', (.42, .03, .03), None, gloss=.5); mat('blue', (.03, .09, .38), None, gloss=.5); mat('black', (.01, .01, .011), None, gloss=.5); mat('rubber', (.02, .02, .022), (.03, .03, .032), (9, 9, 9), 3)
mat('fruit', (.5, .16, .02), (.6, .24, .03), (9, 9, 9), 3, .25); mat('apple', (.35, .03, .03), (.4, .12, .03), (9, 9, 9), 3, .3)
SOFT_PINK, VIOLET, TEAL = (1, .2, .3), (.42, .14, 1), (.1, .8, .72)

# ---- bedroom: past the left wall, with its own window on the city ----
B = (-8.2, -4.12, -3.6, 4.3); x, z, noise, r = ground_plan(B, 1024, 5); f = boards(x, z, noise, r, (.12, .07, .046)); gloss = np.clip(.5 + (noise(50, 40) - .5) * .35, 0, 1)
f, gloss = rugged(f, gloss, x, z, (-7.4, -4.9, -3.05, .25), ((.20, .16, .15), (.27, .215, .195), (.30, .10, .09)), r, noise, lambda a, b: (np.abs(a * 1.4 + b) * 3.2 % 1 < .1) | (np.abs(a * 1.4 - b) * 3.2 % 1 < .1))
begin('bedroom', B, f, gloss)
bx0, bx1, bz0, bz1 = B; cx = (bx0 + bx1) / 2
box('ceiling', cx, H, .35, bx1 - bx0 + .2, .1, 8.1); wall('plum', 'z', bx0, -.1, Z0 - .1, bz1 + .1); wall('plum', 'x', bz1, .1, bx0, bx1); wall('plum', 'z', bx1, -.015, Z0, bz1, [TO_BEDROOM])
for zz in (-1.4, 1.0, 3.2): box('ceiling', cx, H - .14, zz, bx1 - bx0, .14, .18, .008)
# The window, as in the living room
box('concrete', cx, 0, Z0 + .06, bx1 - bx0, .22, .24, .01); box('concrete', cx, 2.78, Z0 + .02, bx1 - bx0, .22, .2, .01); [box('metal', q, .22, Z0 + .03, .07, 2.56, .12) for q in (bx0 + .04, -6.9, -5.2, bx1 - .05)]; box('metal', cx, .22, Z0 + .03, bx1 - bx0, .05, .12); box('metal', cx, 2.73, Z0 + .03, bx1 - bx0, .05, .12)
grid('linen', cloth(-8.12, -7.5, .055, 6), 120, 10); grid('linen', cloth(-4.72, -4.18, .055, 6), 120, 10); box('metal', cx, 2.76, Z0 + .3, bx1 - bx0 - .1, .025, .025)
# Bed: its head on the left wall, looking along the window
BZ = -1.35; box('walnut', -7.13, .1, BZ, 2.06, .2, 1.9, .015, 3); box('metal', -7.1, 0, BZ, 1.7, .1, 1.5); cushion('linen', -7.1, .27, BZ, 2.0, .24, 1.8, puff=.08)
box('walnut', bx0 + .05, .1, BZ, .07, 1.15, 2.9, .01, 2); [cushion('plum', bx0 + .13, .42, BZ + k * .62, .11, .78, .6, puff=.1) for k in (-1, 0, 1)]
[cushion('linen', -7.72, .5, BZ + k * .45, .36, .17, .72, 4 * k, puff=.5) for k in (-1, 1)]; [cushion('gold', -7.44, .52, BZ + k * .2 + .1, .17, .3, .4, 12 * k, tilt=0, puff=.4) for k in (-1, 1)]
def cover(u, v):  # a duvet over the foot of the bed, hanging down on three sides and rucked up a little
    X = -7.25 + 1.24 * u; Z_ = BZ - 1.02 + 2.04 * v; over = max(0, abs(Z_ - BZ) - .9); end = max(0, X + 6.09); k = math.sin(X * 9 + Z_ * 3.1) * .012 + math.sin(Z_ * 13 - X * 4) * .008
    return (X - end * .55, .545 + k - (over * 2.4) - end * 2.2 + (.03 * math.exp(-((u - .02) / .05) ** 2)), Z_ - math.copysign(over * .55, Z_ - BZ))
grid('blanket', lambda u, v: cover(u, 1 - v), 60, 60)  # this way round it faces up
for s in (-1, 1): box('walnut', -7.93, .22, BZ + s * 1.24, .42, .26, .44, .008, 2); box('metal', -7.93, 0, BZ + s * 1.24, .05, .22, .3); shade(-7.95, .56, BZ + s * 1.24, .11, .2, 4.2, cord=False); cyl('brass', -7.95, .48, BZ + s * 1.24, .02, .09, 12)
box('book1', -7.82, .48, BZ - 1.14, .13, .022, .19, .002, 1, 20); cyl('ceramic', -7.82, .48, BZ + 1.12, .032, .1)
glow([(bx0 + .03, 1.45, BZ - 1.45), (bx0 + .03, 1.45, BZ + 1.45)], .008, SOFT_PINK, 24); moon = [(bx0 + .05, 2.05 + .33 * math.sin(a), BZ + .33 * math.cos(a)) for a in np.linspace(.9, 5.6, 44)] + [(bx0 + .05, 2.05 + .27 * math.sin(a), BZ + .16 + .27 * math.cos(a)) for a in np.linspace(5.3, 1.05, 34)]; glow(moon, .009, WARM, 26)
# Dresser across from the bed
box('walnut', -4.42, .12, -1.3, .5, .62, 1.7, .006, 2); box('metal', -4.4, 0, -1.3, .4, .12, 1.5); [box('metal', -4.675, .16 + i * .19, -1.3 + k * .42, .008, .008, .3, 0) for i in (0, 1, 2) for k in (-1, 1)]; [box('metal', -4.674, .32 + i * .2, -1.3, .004, .006, 1.66, 0) for i in (0, 1)]
cyl('ceramic', -4.42, .74, -.75, .06, .2, top=.035); [cyl('walnut', -4.42 + a * .4, .92, -.75 + b * .4, .003, .42, 6) for a, b in ((.03, .02), (-.02, .04), (.01, -.05))]; box('book4', -4.42, .74, -1.75, .2, .03, .27, .003, 1, 8); box('book5', -4.42, .77, -1.75, .18, .025, .25, .003, 1, -6); ball('brass', -4.4, .84, -1.75, .045); cyl('pot', -4.42, .74, -1.3, .1, .04, top=.13)
picture_('paper', 'z', (bx1 - .015, -1), -1.3, 1.25, 1.1, .8, ('blanket', 'gold', 'slate', 'plum'), 5)
# A chair by the window, and a plant
A = (-4.85, -2.72); T_ = -40
box('metal', 0, .1, 0, .6, .05, .6, .01, 2, T_, A); [box('metal', sx * .27, 0, sz * .27, .03, .12, .03, .003, 1, T_, A) for sx in (-1, 1) for sz in (-1, 1)]; cushion('chair', 0, .15, .03, .58, .27, .62, T_, A); cushion('chair', 0, .3, -.27, .66, .5, .18, T_, A); [cushion('chair', sx * .35, .15, 0, .13, .4, .66, T_, A) for sx in (-1, 1)]
plant(-7.72, -3.0, 1.5, 12, .07)
# Dressing corner: an open wardrobe with a lit rail, drawers and a pouffe
W0, W1 = 1.25, 4.2; box('walnut', bx0 + .02, .0, (W0 + W1) / 2, .03, 2.45, W1 - W0, .003); [box('walnut', bx0 + .32, 0, q, .62, 2.45, .035, .004) for q in (W0, W0 + 1.0, W1 - .98, W1)]; box('walnut', bx0 + .32, 2.45, (W0 + W1) / 2, .62, .04, W1 - W0 + .03, .004); box('walnut', bx0 + .32, .06, (W0 + W1) / 2, .6, .035, W1 - W0, .003)
glow([(bx0 + .56, 2.43, W0 + .06), (bx0 + .56, 2.43, W1 - .06)], .006, WARM, 26)
for a, b in ((W0, W0 + 1.0), (W1 - .98, W1)):
    c = bpy.ops; o = cyl('brass', bx0 + .32, 2.0, (a + b) / 2, .011, b - a, 12); o.rotation_euler = (math.radians(90), 0, 0); o.location = P(bx0 + .32, 2.12, (a + b) / 2); q = a + .1
    while q < b - .1:
        m = rnd.choice(['blanket', 'gold', 'linen', 'slate', 'plum', 'pillow', 'curtain', 'book3', 'book0']); l = rnd.choice([.8, .95, 1.25, 1.4]); t = rnd.uniform(-5, 5); ph = rnd.uniform(0, 6)
        grid(m, (lambda q, l, ph: lambda u, v: (bx0 + .32 + (u - .5) * (.4 + .06 * v) * (1 if v > .001 else .8), 2.06 - l * v - .05 * abs(u - .5) * 2 * (1 - v), q + .018 * math.sin(u * 14 + ph) * (.3 + v) + .012 * math.sin(u * 31 + ph)))(q, l, ph), 18, 6); cyl('metal', bx0 + .32, 2.06, q, .003, .07, 6); q += rnd.uniform(.055, .085)
mid = (W0 + 1.0 + W1 - .98) / 2; wd = W1 - .98 - W0 - 1.0
for i in range(4): box('cabinet', bx0 + .33, .1 + i * .21, mid, .58, .2, wd - .05, .004); box('brass', bx0 + .625, .19 + i * .21, mid, .012, .012, .2, 0)
for y in (.96, 1.36, 1.76): box('walnut', bx0 + .3, y, mid, .56, .025, wd - .03, .003); [box(rnd.choice(['linen', 'blanket', 'slate', 'gold', 'chair']), bx0 + .33, y + .025 + k * .045, mid + s * wd * .23, .34, .042, .3, .014, 3, rnd.uniform(-3, 3)) for s in (-1, 1) for k in range(rnd.randrange(2, 5))]
[box('black', bx0 + .4 + k * .0, .095, W0 + .2 + k * .14, .26, .09, .09, .03, 3) for k in range(5)]
cyl('gold', -6.35, .0, 2.55, .33, .06, 40); o = cyl('gold', -6.35, .06, 2.55, .34, .36, 40); o.modifiers.new('b', 'BEVEL').width = .05; o.modifiers['b'].segments = 4; o.modifiers['b'].limit_method = 'ANGLE'
shade(-6.35, 2.12, 2.55, .24, .2, 6); picture_('paper', 'x', (bz1, -1), -5.7, 1.15, .75, 1.0, ('gold', 'blanket', 'paper', 'ink'), 9); picture_('paper', 'z', (bx1 - .015, -1), 1.35, 1.2, .7, .95, ('slate', 'ink', 'gold'), 14)
lamp(cx, 1.5, Z0 + .22, 3.6, 2.4, (.34, .66, .9), 40, (cx, .8, 4)); lamp(-7.4, 1.0, Z0 + .22, 1, 1.6, (1, .18, .42), 9, (-5.5, .6, 1)); lamp(cx, 2.9, 1.6, 1, 1, (1, .74, .5), 16, (cx, 0, 1.6))

# ---- kitchen: behind the counter ----
K = (-4, 4, 4.92, 8.6); x, z, noise, r = ground_plan(K, 1280, 6); gx = np.abs(x / .6 - np.round(x / .6)) * .6; gz = np.abs(z / .6 - np.round(z / .6)) * .6; tone = r.random((60, 60))[np.floor(x / .6).astype(int) + 20, np.floor(z / .6).astype(int)]
f = ((.75 + .3 * tone + (noise(26, 60) - .5) * .5 + (noise(300, 500) - .5) * .2)[..., None] * np.array([.075, .082, .082])) * (1 - .55 * ((gx < .003) | (gz < .003)))[..., None]; begin('kitchen', K, f.clip(0, 1), np.clip(.8 + (noise(40, 60) - .5) * .3, 0, 1) * (1 - .8 * ((gx < .003) | (gz < .003))))
kz0, kz1 = K[2:]; SIDE = (5.7, 7.6, 1.0, 2.35)
box('ceiling', 0, H, (kz0 + kz1) / 2, 8.24, .1, kz1 - kz0 + .2); wall('slate', 'z', -4, -THICK, kz0 - .1, kz1 + .1, [SIDE]); wall('slate', 'z', 4, THICK, kz0 - .1, kz1 + .1); wall('slate', 'x', kz1, .1, -4, 4); wall('slate', 'x', kz0, .015, -4, 4, [HATCH, TO_KITCHEN]); lining('z', -4, -THICK, SIDE); box('metal', -4.06, 1.0, 6.65, .05, 1.35, .04, .002)
# Along the back: tall unit, cupboards, oven, hood and sink
BX0, BX1 = -4, .6; box('cabinet', (BX0 + BX1) / 2, .1, kz1 - .31, BX1 - BX0, .8, .6, .004); box('metal', (BX0 + BX1) / 2, 0, kz1 - .29, BX1 - BX0 - .05, .1, .5); box('counter', (BX0 + BX1) / 2, .9, kz1 - .32, BX1 - BX0 + .02, .04, .65, .006, 2); [box('metal', q, .12, kz1 - .614, .006, .76, .006, 0) for q in np.arange(-3.4, .5, .6)]; [box('brass', q, .8, kz1 - .622, .14, .012, .014, 0) for q in np.arange(-3.7, .5, .6)]
q = BX0  # tiles on the wall
while q < BX1 - .01:
    for i in range(6): box('tile', q + .075, .945 + i * .108, kz1 - .008, .146, .104, .016, .002)
    q += .15
box('walnut', -3.0, 1.62, kz1 - .15, 1.95, .035, .28, .004); box('walnut', -3.0, 2.02, kz1 - .15, 1.95, .035, .28, .004); box('walnut', -.05, 1.62, kz1 - .15, 1.2, .035, .28, .004); box('walnut', -.05, 2.02, kz1 - .15, 1.2, .035, .28, .004); glow([(-3.95, 1.612, kz1 - .06), (-2.05, 1.612, kz1 - .06)], .006, WARM, 26); glow([(-.63, 1.612, kz1 - .06), (.53, 1.612, kz1 - .06)], .006, WARM, 26)
for a, b in ((-3.9, -2.1), (-.58, .48)):
    for y in (1.655, 2.055):
        q = a + .06
        while q < b:
            k = rnd.random(); w = .1
            if k < .4: [cyl('ceramic', q, y + i * .012, kz1 - .15, .07, .012, 24, .085) for i in range(rnd.randrange(3, 8))]; w = .2
            elif k < .7: m = rnd.choice(['pot', 'pillow', 'book2', 'linen', 'brass']); cyl(m, q, y, kz1 - .15, .045, rnd.uniform(.1, .17), 20); w = .13
            elif k < .9: cyl('ceramic', q, y, kz1 - .15, .036, .085, 20, .04); w = .11
            else: ball('brass', q, y + .07, kz1 - .15, .07); w = .18
            q += w + rnd.uniform(0, .05)
OX = -1.35; box('steel', OX, .1, kz1 - .32, .9, .8, .63, .004); box('oven', OX, .22, kz1 - .642, .74, .42, .012, .003); box('steel', OX, .7, kz1 - .665, .7, .02, .02, .006, 2); [cyl('black', OX - .3 + i * .15, .79, kz1 - .645, .02, .02, 16) for i in range(5)]; glow([(OX - .3, .6, kz1 - .652), (OX + .3, .6, kz1 - .652)], .004, AMBER, 12)
box('oven', OX, .942, kz1 - .33, .84, .012, .54, .003); [cyl('metal', OX + sx * .2, .954, kz1 - .33 + sz * .13, .085, .015, 28) for sx in (-1, 1) for sz in (-1, 1)]; cyl('blanket', OX - .2, .97, kz1 - .2, .11, .12, 32); cyl('blanket', OX - .2, 1.09, kz1 - .2, .113, .012, 32); ball('brass', OX - .2, 1.115, kz1 - .2, .015); cyl('steel', OX + .2, .97, kz1 - .46, .1, .07, 32)
box('steel', OX, 1.72, kz1 - .27, .9, .08, .52, .006, 2); box('steel', OX, 1.8, kz1 - .16, .32, 1.2, .3, .004); glow([(OX - .3, 1.716, kz1 - .27), (OX + .3, 1.716, kz1 - .27)], .006, WARM, 22)
box('steel', -3.0, .936, kz1 - .32, .7, .008, .44, .004); box('black', -3.0, .938, kz1 - .32, .62, .008, .36, .004); cyl('steel', -3.0, .94, kz1 - .08, .014, .34, 12); box('steel', -3.0, 1.27, kz1 - .18, .024, .024, .24, .006, 2); cyl('pillow', -2.5, .94, kz1 - .14, .03, .16, 16)
box('walnut', -2.15, .94, kz1 - .12, .3, .42, .022, .006, 2, 0, None, 8); cyl('pot', .2, .94, kz1 - .25, .07, .15, 24, .08); [cyl('walnut', .2 + a, 1.0, kz1 - .25 + b, .006, .26, 6) for a, b in ((.03, .01), (-.03, .02), (0, -.03), (.02, .04))]
box('steel', 1.08, .03, kz1 - .36, .9, 1.95, .7, .01, 2); box('metal', 1.08, .04, kz1 - .712, .006, 1.93, .006, 0); [box('black', 1.08 + s * .05, .8, kz1 - .735, .018, .7, .02, .006, 2) for s in (-1, 1)]; box('cabinet', 1.08, 1.99, kz1 - .32, .94, .5, .6, .004); glow([(1.3, 1.42, kz1 - .714), (1.42, 1.42, kz1 - .714)], .005, CYAN, 9); box('cabinet', 1.56, 0, kz1 - .32, .04, 2.49, .64, .004)
# Island with stools, under three lamps
IX, IZ = -1.5, 6.75; box('cabinet', IX, .08, IZ + .08, 2.2, .82, .62, .006, 2); box('metal', IX, 0, IZ + .08, 2.1, .08, .54); box('counter', IX, .9, IZ, 2.4, .045, .9, .008, 3)
def stool(x, z): cyl('metal', x, 0, z, .19, .015, 32); cyl('metal', x, .015, z, .02, .6, 12); cyl('sofa', x, .6, z, .17, .065, 32, .16); ring_ = [(x + .13 * math.cos(a), .25, z + .13 * math.sin(a)) for a in np.linspace(0, 6.28, 9)]; [box('metal', x, .245, z, .27, .012, .012, 0, 1, a) for a in (0, 90)]
[stool(IX + k * .75, 6.12) for k in (-1, 0, 1)]
[shade(IX + k * .75, 1.78, IZ, .13, .2, 9) for k in (-1, 0, 1)]
cyl('walnut', IX + .6, .945, IZ + .1, .15, .035, 40, .19); [ball(rnd.choice(['fruit', 'apple']), IX + .6 + a, 1.0, IZ + .1 + b, .042) for a, b in ((.06, .03), (-.05, .05), (0, -.06), (-.07, -.03), (.07, -.05))]; ball('apple', IX + .6, 1.055, IZ + .1, .042); box('walnut', IX - .5, .945, IZ + .05, .42, .022, .28, .006, 2, 8); box('steel', IX - .42, .967, IZ + .1, .02, .003, .3, .001, 1, 30)
# Table for four, and the front door
TX, TZ = 2.65, 6.35; box('walnut', TX, .71, TZ, .86, .04, 1.5, .01, 3); [box('metal', TX + sx * .36, 0, TZ + sz * .66, .04, .71, .04) for sx in (-1, 1) for sz in (-1, 1)]
[chair('chair', TX + sx * .84, TZ + sz * .36, -90 * sx) for sx in (-1, 1) for sz in (-1, 1)]; shade(TX, 1.62, TZ, .22, .2, 7.5)
cyl('ceramic', TX, .75, TZ + .05, .055, .17, 28, .035); [grid('leaf', (lambda a: lambda u, v: (TX + math.cos(a) * .2 * v + (u - .5) * .05 * math.sin(a) * math.sin(math.pi * v), .9 + .26 * v * (1.2 - .7 * v), TZ + .05 + math.sin(a) * .2 * v - (u - .5) * .05 * math.cos(a) * math.sin(math.pi * v)))(a), 2, 7) for a in np.linspace(0, 6.28, 8)[:7]]; [cyl('ceramic', TX + sx * .22, .75, TZ + sz * .36, .105, .012, 32, .12) for sx in (-1, 1) for sz in (-1, 1)]
picture_('paper', 'z', (4, -1), TZ, 1.2, 1.3, .8, ('tile', 'fruit', 'gold', 'slate', 'blanket'), 21)
box('metal', 2.9, 0, kz1 - .03, 1.12, 2.24, .08, .006); box('door', 2.9, 0, kz1 - .06, 1.0, 2.18, .06, .006); box('metal', 3.28, 1.0, kz1 - .11, .02, .3, .03); glow([(3.62, 1.25, kz1 - .02), (3.62, 1.33, kz1 - .02)], .012, (1, .05, .04), 12); box('rubber', 2.9, 0, kz1 - .5, .9, .012, .55, .004); glow([(2.3, .02, kz1 - .05), (2.3, 2.28, kz1 - .05), (3.5, 2.28, kz1 - .05), (3.5, .02, kz1 - .05)], .005, AMBER, 9)
[cyl('brass', 2.0 + i * .11, 1.62, kz1 - .05, .012, .05, 10) for i in range(2)]
lamp(-4.3, 1.7, 6.65, 1.8, 1.3, (.36, .72, .9), 38, (0, .8, 6.8)); lamp(0, 2.92, 6.7, 3, 1.4, (1, .8, .6), 42, (0, 0, 6.7))

# ---- balcony: past the right wall, open to the city on two sides, with a roof against the rain ----
Y = (4.12, 8.6, -3.6, -.56); x, z, noise, r = ground_plan(Y, 1024, 7); f = boards(z, x, noise, r, (.13, .08, .052), .14, 1.9, .005); begin('balcony', Y, f.clip(0, 1), np.clip(.35 + (noise(9, 12) > .52) * .5 + (noise(60, 80) - .5) * .3, 0, 1) * (.3 + .7 * np.clip((-1.5 - z) / 1.6, 0, 1)))
yx0, yx1, yz0, yz1 = Y; mx = (yx0 + yx1) / 2; GARDEN, GLASS_ = (7.35, 8.4, 0, 2.3), (4.7, 6.95, .5, 2.4)
box('deck', mx, H, -2.1, yx1 - yx0 + .1, .1, 3.2, .004); [box('metal', mx, H - .07, q, yx1 - yx0, .07, .05) for q in np.arange(-3.4, -.6, .7)]; box('concrete', mx, 2.86, yz0 + .04, yx1 - yx0 + .1, .26, .1, .006); box('concrete', yx1 - .02, 2.86, -2.1, .1, .26, 3.1, .006); wall('concrete', 'z', yx0, .015, yz0, yz1, [TO_BALCONY]); box('concrete', yx1 - .05, 0, yz0 + .06, .14, H, .14, .01)
box('concrete', mx, -.12, yz0 + .02, yx1 - yx0 + .1, .16, .12, .006); box('concrete', yx1 - .02, -.12, -2.1, .12, .16, 3.1, .006)
def railing(a, b, n):
    for i in range(n + 1): box('metal', a[0] + (b[0] - a[0]) * i / n, 0, a[1] + (b[1] - a[1]) * i / n, .04, 1.05, .04, .003)
    for y, t in ((1.05, .045), (.86, .01), (.67, .01), (.48, .01), (.29, .01), (.1, .014)): box('metal', (a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, max(abs(b[0] - a[0]), t), t, max(abs(b[1] - a[1]), t), .002)
railing((yx0 + .05, yz0 + .08), (yx1 - .08, yz0 + .08), 4); railing((yx1 - .08, yz0 + .08), (yx1 - .08, yz1 - .02), 3)
glow([(yx0 + .1, 1.035, yz0 + .115), (yx1 - .16, 1.035, yz0 + .115)], .005, AMBER, 16); glow([(yx1 - .115, 1.035, yz0 + .2), (yx1 - .115, 1.035, yz1 - .1)], .005, AMBER, 16)
# A bench against the house, a low table and candles
QX, QZ = 5.75, -1.0; box('deck', QX, .06, QZ, 2.1, .22, .72, .008, 2); [cushion('chair', QX + k * .52, .27, QZ - .04, 1.02, .17, .68, puff=.12) for k in (-1, 1)]; [cushion('chair', QX + k * .52, .42, QZ + .28, 1.0, .4, .18, puff=.12) for k in (-1, 1)]; cushion('gold', QX - .85, .45, QZ + .1, .38, .34, .13, 18); cushion('pillow', QX + .86, .45, QZ + .1, .38, .34, .13, -20)
cyl('counter', 5.75, .36, -2.35, .34, .035, 44); cyl('metal', 5.75, 0, -2.35, .03, .36, 14); cyl('metal', 5.75, 0, -2.35, .2, .015, 32)
for a, b, h in ((5.65, -2.4, .1), (5.86, -2.27, .07), (5.8, -2.47, .13)): cyl('ceramic', a, .395, b, .032, h, 20); o = ball('ceramic', a, .395 + h + .022, b, .012, 1.9); PARTS.remove(o); light_up(o, (1, .5, .16), 60)
for px, pz, s in ((4.5, -.95, 1.35), (8.15, -3.05, 1.2), (4.45, -3.12, 1.0)): plant(px, pz, s, 13, .07)
box('pot', 8.2, 0, -1.6, .36, .42, .9, .012, 2)
for i in range(34): a = rnd.uniform(0, 6.28); l = rnd.uniform(.25, .5); px, pz = 8.2 + rnd.uniform(-.1, .1), -1.6 + rnd.uniform(-.38, .38); grid('leaf', (lambda a, l, px, pz: lambda u, v: (px + math.cos(a) * l * .55 * v * v + (u - .5) * .022 * math.sin(a) * (1 - v), .4 + l * v, pz + math.sin(a) * l * .55 * v * v - (u - .5) * .022 * math.cos(a) * (1 - v)))(a, l, px, pz), 1, 5)
def sag(a, b, n, drop):  # warm bulbs on a wire under the roof
    pts = [(a[0] + (b[0] - a[0]) * t, 2.72 - drop * 4 * t * (1 - t), a[1] + (b[1] - a[1]) * t) for t in np.linspace(0, 1, n)]
    for p_, q_ in zip(pts, pts[1:]): grid('black', (lambda p_, q_: lambda u, v: tuple(p_[i] + (q_[i] - p_[i]) * u + (.004 if i == 1 else 0) * v for i in range(3)))(p_, q_), 1, 1)
    for p_ in pts[1:-1]: cyl('black', p_[0], p_[1] - .035, p_[2], .011, .04, 8); o = ball('ceramic', p_[0], p_[1] - .06, p_[2], .026); PARTS.remove(o); light_up(o, WARM, 16)
sag((4.2, -.7), (8.5, -3.4), 10, .22); sag((4.2, -3.4), (8.5, -.7), 10, .22)
lamp(mx, 1.6, yz0 - .3, 4.4, 2.6, (.34, .7, .9), 34, (mx, .9, 0)); lamp(yx1 + .3, 1.6, -2.1, 2.8, 2.6, (1, .3, .5), 13, (5, .8, -2)); lamp(mx, 2.88, -2, 2.5, 1.5, (1, .72, .42), 14, (mx, 0, -2))

# ---- games room: past the right wall, behind the balcony ----
G = (4.12, 8.6, -.44, 4.8); x, z, noise, r = ground_plan(G, 1024, 8); f = boards(x, z, noise, r, (.055, .042, .046)); gloss = np.clip(.6 + (noise(50, 40) - .5) * .35, 0, 1)
f, gloss = rugged(f, gloss, x, z, (5.0, 7.75, .15, 3.95), ((.045, .04, .085), (.09, .05, .16), (.30, .07, .16)), r, noise, lambda a, b: (np.abs((a * 1.6) % 1 - .5) + np.abs((b * 1.6) % 1 - .5) < .13)); begin('games', G, f, gloss)
gx0, gx1, gz0, gz1 = G; gx = (gx0 + gx1) / 2
box('ceiling', gx, H, 2.1, gx1 - gx0 + .1, .1, gz1 - gz0 + .2); wall('ink', 'z', gx1, .1, gz0 - .1, gz1 + .1); wall('ink', 'x', gz1, .1, gx0, gx1 + .1); wall('ink', 'x', gz0, -THICK, gx0, gx1 + .1, [GLASS_, GARDEN]); wall('ink', 'z', gx0, .015, gz0, gz1, [TO_GAMES]); lining('x', gz0, -THICK, GLASS_); lining('x', gz0, -THICK, GARDEN)
[box('ceiling', gx, H - .14, q, gx1 - gx0, .14, .18, .008) for q in (.4, 3.7)]
# Pool table: top of the cloth at 0.8 m
PX, PZ, PW, PL = 6.45, 2.05, 1.12, 2.08; box('maple', PX, .52, PZ, PW + .26, .24, PL + .26, .012, 3); box('felt', PX, .76, PZ, PW, .04, PL, 0); [box('maple', PX + s * (PW / 2 + .085), .74, PZ, .1, .1, PL + .27, .014, 3) for s in (-1, 1)]; [box('maple', PX, .74, PZ + s * (PL / 2 + .085), PW + .27, .1, .1, .014, 3) for s in (-1, 1)]
for s in (-1, 1): [box('felt', PX + s * (PW / 2 + .012), .79, PZ + k * PL * .25, .05, .036, PL * .5 - .13, .012, 2) for k in (-1, 1)]; box('felt', PX, .79, PZ + s * (PL / 2 + .012), PW - .13, .036, .05, .012, 2)
[cyl('black', PX + sx * (PW / 2 + (.02 if sz else .035)), .8, PZ + sz * (PL / 2 + .02), .055, .008, 24) for sx in (-1, 1) for sz in (-1, 0, 1)]; [cyl('maple', PX + sx * .48, 0, PZ + sz * .9, .05, .53, 24, .085) for sx in (-1, 1) for sz in (-1, 1)]
k = 0; tones = ['gold', 'blue', 'red', 'ink', 'fruit', 'tile', 'blanket', 'black']
for i in range(5):
    for j in range(i + 1): ball(tones[k % 8], PX + (j - i / 2) * .058, .8285, PZ + .42 + i * .0503, .0286, 1); k += 1
ball('ivory', PX + .06, .8285, PZ - .55, .0286)
def cue(a, b):
    from mathutils import Vector
    p_, q_ = Vector(P(*a)), Vector(P(*b)); o = cyl('maple', 0, 0, 0, .014, (q_ - p_).length, 12, .006); o.rotation_euler = (q_ - p_).to_track_quat('Z', 'Y').to_euler(); o.location = (p_ + q_) / 2
cue((PX - .42, .87, PZ - .8), (PX + .1, .86, PZ + .5)); [cue((7.0 + i * .1, .02, gz1 - .12), (7.0 + i * .1, 1.46, gz1 - .04)) for i in range(4)]; box('maple', 7.15, 1.05, gz1 - .03, .5, .07, .06, .006, 2); box('maple', 7.15, 0, gz1 - .09, .5, .05, .14, .006, 2)
box('metal', PX, 1.86, PZ, .3, .07, 1.5, .01, 2); glow([(PX - .06, 1.852, PZ - .7), (PX - .06, 1.852, PZ + .7)], .01, WARM, 30); glow([(PX + .06, 1.852, PZ - .7), (PX + .06, 1.852, PZ + .7)], .01, WARM, 30); [cyl('metal', PX, 1.93, PZ + s * .6, .006, 1.07, 6) for s in (-1, 1)]
# Sofa on the near wall, looking at the table
SZ = 1.0; S_ = (4.62, SZ); box('metal', 0, .06, 0, 1.75, .06, .8, .01, 2, 90, S_); [cushion('sofa', k * .42, .25, .06, .84, .19, .66, 90, S_, puff=.12) for k in (-1, 1)]; [cushion('sofa', k * .42, .4, -.3, .82, .42, .2, 90, S_, tilt=0) for k in (-1, 1)]; [cushion('sofa', k * .92, .1, 0, .16, .48, .84, 90, S_, puff=.1) for k in (-1, 1)]; cushion('sofa', 0, .11, -.4, 1.84, .58, .12, 90, S_, puff=.1); cushion('pillow', .6, .44, -.1, .36, .34, .13, 72, S_)
# Two arcade machines on the far wall. Their screens are drawn by the app.
def machine(z, m, trim, colour):
    side = [(0, 0), (.74, 0), (.74, .82), (.86, .95), (.84, 1.02), (.6, 1.12), (.5, 1.52), (.7, 1.64), (.7, 1.86), (0, 1.86)]
    def slab_(z0, z1, mm, k=0): n = len(side); c = [(gx1 - .04 - min(max(a, k), .86 - k * 1.2), max(b, k)) for a, b in side]; v = [P(a, b, z0) for a, b in c] + [P(a, b, z1) for a, b in c]; me = bpy.data.meshes.new('s'); me.from_pydata(v, [], [tuple(range(n)), tuple(range(n, 2 * n))[::-1]] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]); o = bpy.data.objects.new('s', me); C.objects.link(o); finish(o, mm); select_ = bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    slab_(z - .33, z + .33, 'black', .02); [slab_(z + s * .33 - .012, z + s * .33 + .012, m) for s in (-1, 1)]
    for s in (-1, 1): e = [(gx1 - .04 - a, b, z + s * .345) for a, b in side[1:9]]; glow(e, .004, colour, 12)
    cyl('metal', gx1 - .8, .985, z - .14, .007, .08, 8); ball('red', gx1 - .8, 1.075, z - .14, .02); [cyl(c_, gx1 - .8, .99, z + .02 + i * .065, .016, .016, 14) for i, c_ in enumerate(('gold', 'blue', 'red'))]
    box('metal', gx1 - .782, .42, z, .01, .22, .3, .004)
machine(3.3, 'red', 'gold', SOFT_PINK); machine(4.2, 'blue', 'gold', CYAN)
# Dartboard with its light, a shelf of boxed games, and neon
DX, DY = 5.35, 1.73
def disc(m, r0, k): o = cyl(m, 0, 0, 0, r0, .012, 40, smooth=False); o.rotation_euler = (math.radians(90), 0, 0); o.location = P(DX, DY, gz1 - .012 - k); return o
disc('rubber', .33, 0); disc('black', .228, .01); [disc(m, q, .012 + i * .002) for i, (m, q) in enumerate((('red', .17), ('ivory', .162), ('tile', .107), ('black', .099), ('ivory', .06), ('tile', .016), ('red', .008)))]; [box('metal', DX, DY - .17, gz1 - .036, .002, .34, .002, 0, 1, 0) if i == 0 else None for i in range(1)]
halo_ = [(DX + .37 * math.cos(a), DY + .37 * math.sin(a), gz1 - .03) for a in np.linspace(0, 2 * math.pi, 48, endpoint=False)]; glow(halo_, .007, WARM, 18, True); box('rubber', DX, 0, gz1 - 1.1, .7, .008, 1.9, .003)
glow([(gx1 - .05, 2.35, .3), (gx1 - .05, 1.95, .75), (gx1 - .05, 2.35, 1.2), (gx1 - .05, 1.95, 1.65), (gx1 - .05, 2.35, 2.1)], .011, VIOLET, 34); glow([(gx1 - .05, 2.2, .3), (gx1 - .05, 1.8, .75), (gx1 - .05, 2.2, 1.2), (gx1 - .05, 1.8, 1.65), (gx1 - .05, 2.2, 2.1)], .011, SOFT_PINK, 30)
for y in (.3, .7, 1.1): box('cabinet', gx1 - .17, y, 1.2, .32, .03, 1.7, .003)
[box('metal', gx1 - .17, 0, q, .32, 1.13, .02, .002) for q in (.35, 2.05)]
for y in (.33, .73):
    q = .42
    while q < 1.85:
        n = rnd.randrange(2, 5); w = rnd.uniform(.26, .34)
        for i in range(n): box(rnd.choice(['book0', 'book1', 'book2', 'book5', 'book6', 'blue', 'gold', 'paper']), gx1 - .17, y + i * .062, q + w / 2, .24, .058, w, .004, 1, rnd.uniform(-3, 3))
        q += w + .05
cyl('brass', gx1 - .17, 1.13, .75, .05, .03, 24); cyl('brass', gx1 - .17, 1.16, .75, .012, .1, 12); cyl('brass', gx1 - .17, 1.26, .75, .03, .11, 24, .06); box('walnut', gx1 - .17, 1.13, 1.5, .26, .025, .26, .004); [box('ivory' if (i + j) % 2 else 'black', gx1 - .17 + (i - 3.5) * .03, 1.155, 1.5 + (j - 3.5) * .03, .03, .003, .03, 0) for i in range(8) for j in range(8)]
picture_('paper', 'z', (gx0 + .015, 1), 1.0, 1.35, 1.2, .75, ('red', 'blue', 'gold', 'ink'), 33); plant(4.52, 4.38, 1.3, 11, .065)
glow([(gx0 + .03, 2.86, gz0 + .1), (gx0 + .03, 2.86, 2.55)], .008, VIOLET, 22); glow([(gx0 + .1, 2.86, gz1 - .03), (gx1 - .1, 2.86, gz1 - .03)], .008, VIOLET, 22)
lamp(5.8, 1.5, gz0 - .1, 2.2, 1.8, (.34, .7, .9), 10, (6.2, .8, 3)); lamp(gx, 2.92, 2.2, 1.4, 1.6, (.85, .72, 1), 24, (gx, 0, 2.2))

VIEWS = [((-4.4, 1.6, 2.2), (-7.2, .9, -1.8)), ((-5.0, 1.6, -2.2), (-7.4, 1.0, 3.6)), ((3.5, 1.7, 5.2), (-2.2, .9, 7.6)), ((-3.4, 1.7, 5.3), (3, .9, 7.4)), ((8.2, 1.7, -.9), (4.6, .9, -3.0)), ((4.5, 1.6, -3.2), (7.4, 1.0, -.6)), ((4.5, 1.7, 4.4), (7.6, .9, .6)), ((8.0, 1.7, .2), (5, 1.0, 4.4)), ((0, 1.5, 1), (2, 1.2, 5)), ((-1, 1.5, 1), (4.5, 1.2, 1))]
