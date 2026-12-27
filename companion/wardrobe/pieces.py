# The clothes themselves: how each is cut, how it hangs, and which go together. Read by build.py. Heights are in metres.
def scoop(front, back, wide):  # a round neckline: lower in front, `wide` from the middle to each side
    def line(x, y): f = min(1, abs(x) / wide); d = front if y < .03 else back; return d + (1.475 - d) * f ** 3 if f < 1 else 9
    return line
loose = lambda chest, waist, hem, zc=1.28, zw=1.06, zh=.94: (lambda P: np.interp(P[:, 2], [zh, zw, zc], [hem, waist, chest]))
made = {}
def piece(name, fn):
    if name not in made: print(name, flush=True); made[name] = fn()
    return made[name]

def bottoms_of(name, fabric, off, hem, shoe, bands, waist=1.045, faces=12000, soft=None):
    def make(): b = bottoms(waist, hem, off); return sew(drape(b, 24, stiff=soft, pin=lambda P: (P[:, 2] > waist - .05).astype(float)) if soft else b, name, fabric, 'legs', bands, faces, gap=.004, under=shoe and shoe.tree)
    return piece(name, make)
at = lambda *zs: (lambda P: np.interp(P[:, 2], *zip(*zs)))
def jeans(shoe): return bottoms_of('jeans', 'denim', at((.06, .017), (.30, .013), (.52, .009), (.75, .006), (1., .005)), .135 if shoe.name == 'sneakers' else .055, shoe, {'waist': .038, 'hem': .022})
def joggers(shoe): return bottoms_of('joggers', 'jersey', at((.10, .008), (.16, .012), (.22, .030), (.50, .026), (.75, .018), (.95, .012), (1.03, .006)), .105, shoe, {'waist': .035, 'hem': .050}, 1.035, soft=2)
def shorts(): return bottoms_of('shorts', 'denim', at((.70, .015), (.80, .009), (.95, .006), (1.05, .004)), .715, None, {'waist': .038, 'hem': .020}, 1.050, 9000)
def liner(): return bottoms_of('liner', 'jersey', at((.60, .003), (.96, .003), (1.03, .001)), .66, None, {'waist': .01, 'hem': .01}, 1.03, 5000)
def crop(): return piece('crop', lambda: sew(top(1.452, .30, 1.112, at((1.11, .005), (1.16, .006), (1.22, .004), (1.35, .004)), rounds=6, arm_loose=.005), 'crop', 'rib', 'top', {'neck': .014, 'hem': .014, 'sleeve': .012}, 9000))
def tee(under): return piece('tee', lambda: sew(drape(top(1.460, .44, .925, loose(.012, .032, .030), rounds=10, voxel=.010, arm_loose=.018), stiff=1.5), 'tee', 'jersey', 'top', {'neck': .018, 'hem': .022, 'sleeve': .018}, 13000, gap=.004, under=under.tree))
def sweater(under): return piece('sweater', lambda: sew(drape(top(1.468, .95, .935, loose(.020, .042, .026), rounds=14, voxel=.011, arm_loose=lambda P: np.interp(along_arm(P), [.2, .6, .82, .93], [.018, .024, .030, .010])), stiff=3), 'sweater', 'knit', 'top', {'neck': .024, 'hem': .055, 'sleeve': .050}, 15000, thick=.004, gap=.005, under=under.tree))
def bomber(under): return piece('bomber', lambda: sew(drape(top(1.480, .96, .985, loose(.024, .044, .012, zh=.99), rounds=30, voxel=.011, arm_loose=lambda P: np.interp(along_arm(P), [.2, .6, .86, .95], [.022, .028, .034, .009])), 14, stiff=6), 'bomber', 'nylon', 'top', {'neck': .030, 'hem': .050, 'sleeve': .045}, 15000, thick=.004, gap=.006, under=under.tree))
def dress(): return piece('dress', lambda: sew(drape(skirt(top(scoop(1.452, 1.462, .10), .05, .985, at((.98, .015), (1.05, .016), (1.12, .012), (1.2, .011), (1.35, .006)), rounds=16), .50, .085), 40, stiff=1., pin=lambda P: (P[:, 2] > 1.00).astype(float)), 'dress', 'satin', 'skirt', {'neck': .010, 'sleeve': .010, 'hem': .016}, 16000, even=60, hold=lambda P: np.maximum(1 - smooth(.86, 1.0, P[:, 2]), .10), under=liner().tree))

def of(name, make): return piece(name, make)
grey = lambda c: (c @ np.array([.3, .59, .11], np.float32))[..., None]
def sneaker_side(uv, z, pic=np.asarray(picture('Female_Adult_12', 'body_color'), np.float32) / 255):  # the shoe without the ankle that is painted above it
    x, y = uv.x, 1 - uv.y; c = pic[min(2047, int(y * 2048)), min(2047, int(x * 2048))]; return y < .30 and min(x, 1 - x) > .13 and not (c[0] - c[2] > .13 and c[0] > c[1])
def sneakers(): return of('sneakers', lambda: shoes('sneakers', 'Female_Adult_12', .25, lambda c: .62 + .36 * np.sqrt(grey(c)) * np.ones(3, np.float32), only=sneaker_side))
def boots(): return of('boots', lambda: shoes('boots', 'Female_Adult_07', .30, lambda c: grey(c) * np.array([.62, .58, .56], np.float32)))
def heels(): return of('heels', lambda: shoes('heels', 'Female_Adult_15', .386, lambda c: grey(c) * .9 * np.ones(3, np.float32), only=lambda uv, z: z < .25 or uv.y < .20))

def with_(shoe, *fs):  # the lowest layer first; each top is fitted over what is under it
    legs = fs[0](shoe); return [legs, *[f(legs) for f in fs[1:]]], shoe
OUTFITS = {
    'crop': lambda: ([shorts(), crop()], sneakers()), 'tee': lambda: with_(sneakers(), jeans, tee), 'sweater': lambda: with_(boots(), jeans, sweater),
    'bomber': lambda: with_(boots(), jeans, bomber), 'lounge': lambda: with_(sneakers(), joggers, sweater), 'dress': lambda: ([liner(), dress()], heels()),
}
if not ONLY or 'skin' in ONLY: body_pictures()
for n, f in OUTFITS.items():
    if ONLY and n not in ONLY: continue
    ps, shoe = f(); show = bare(ps, [shoe]); low = tuck(ps); pack([skin_part(show, low), skin_part(show, low, True), *ps, shoe], n)
    save_pic(shoe.pics['map'], shoe.name, (1024, 1024)); save_pic(shoe.pics['normal'], f'{shoe.name}_normal', (1024, 1024)); made.pop('jeans', None); made.pop('sweater', None)  # these are fitted afresh to the next pair of shoes
