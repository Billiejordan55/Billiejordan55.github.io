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
# Travelling clothes, for the adventure world. Each layer is fitted over the one before.
def breeches(shoe): return bottoms_of('breeches', 'jersey', at((.06, .006), (.30, .008), (.46, .014), (.60, .020), (.80, .016), (1., .006)), .10, shoe, {'waist': .03, 'hem': .02}, 1.035, 7000)
def eased(bm, under):  # stiff leather bridges what it lies on instead of showing every fold
    clear_of(bm, .013, under.tree)
    for _ in range(12): bmesh.ops.smooth_vert(bm, verts=[v for v in bm.verts if not v.is_boundary], factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    return bm
def gaiters(under):  # tall boot shafts, turned over at the top
    def make():
        bm = form(.008, 5); cut(bm, (0, 0, .455), (0, .12, 1)); cut(bm, (0, 0, .085), (0, 0, -1)); puff(bm, at((.08, .010), (.14, .010), (.30, .014), (.40, .018), (.46, .024))); neat_edges(bm); return sew(eased(bm, under), 'gaiters', 'leather', 'legs', {'hem': .035}, 5000, thick=.004, gap=.007, under=under.tree)
    return piece('gaiters', make)
def lie_flat(bm):  # under the jerkin the tunic lies close, so that its folds can't come through
    f = form(.008, 14); smoothed = BVHTree.FromBMesh(f); f.free()
    for v in bm.verts:
        q = np.array(v.co); k = float(1 - smooth(1.36, 1.40, q[2])) * (0 if in_arm(q) else 1)
        if k and (her.you or q[2] > .84): p, n, _, _ = smoothed.find_nearest(v.co); v.co = v.co.lerp(p + n * float(np.interp(q[2], [.84, .93], [.024, .006])), k * (1 if her.you else float(smooth(.84, .87, q[2]))))
    for _ in range(3): bmesh.ops.smooth_vert(bm, verts=[v for v in bm.verts if not v.is_boundary], factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    return bm
hang = lambda bm, **how: bm if her.you else drape(bm, **how)  # over the user's own jacket cloth would only catch on it
settle = lambda bm, under: eased(lie_flat(bm), under) if her.you else lie_flat(bm)
def tunic(under): return piece('tunic', lambda: sew(settle(hang(top(1.468, .93, .800, loose(.016, .020, .040, zh=.80), rounds=12, voxel=.010, arm_loose=lambda P: np.interp(along_arm(P), [.2, .6, .84, .93], [.018, .026, .030, .008])), stiff=1.5), under), 'tunic', 'jersey', 'top', {'neck': .018, 'hem': .022, 'sleeve': .040}, 11000, gap=.005, under=under.tree))
def jerkin(under): return piece('jerkin', lambda: sew(eased(top(scoop(1.27, 1.455, .085), .0, .865, at((.86, .034), (.96, .022), (1.06, .012), (1.2, .020), (1.4, .012)), rounds=14), under), 'jerkin', 'leather', 'top', {'neck': .016, 'hem': .024, 'sleeve': .018}, 9000, thick=.005, even=14, gap=.009, under=under.tree))
def belt(under):
    def make():
        bm = form(.008, 14); body = lambda c: not in_arm(np.array(c)); cut(bm, (0, 0, 1.040), (0, 0, 1), lambda c: body(c) or c.z > 1.2); cut(bm, (0, 0, .996), (0, 0, -1)); bmesh.ops.delete(bm, geom=[v for v in bm.verts if abs(v.co.x) > .24], context='VERTS'); biggest(bm); puff(bm, at((.9, .024), (1.1, .024))); neat_edges(bm); return sew(bm, 'belt', 'leather', 'legs', {'waist': .004, 'hem': .004}, 3000, thick=.004, gap=.012, under=under.tree, seams=False)
    return piece('belt', make)
def cowl(under, shirt):
    """A hood pushed back: a deep roll of wool round the neck that runs out over the shoulders."""
    def make():
        n, rings = 96, 26; both = BVHTree.FromPolygons([V3(p) for p in np.concatenate([under.P0, shirt.P0])], np.concatenate([under.T0, shirt.T0 + len(under.P0)]).tolist()); bm = bmesh.new(); rows = []; cy = .045; near = []
        for k in range(n):  # how far out her neck is, all the way round
            d = Vector((math.cos(2 * math.pi * k / n), math.sin(2 * math.pi * k / n), 0)); near.append(max(.2 - (BODY.ray_cast(Vector((0, cy, z)) + d * .2, -d)[3] or .15) for z in (1.46, 1.475, 1.49)))
        near = np.minimum(near, np.median(near) * 1.35); near = np.convolve(np.r_[near[-8:], near, near[:8]], np.ones(17) / 17, 'valid') + .012
        for r in range(rings + 1):
            u = r / rings; row = []
            for k in range(n):
                a = 2 * math.pi * k / n; back = .5 + .5 * math.sin(a); side = abs(math.cos(a)) ** 2; fold = math.sin(a * 3 + u * 5) * .5 + math.sin(a * 7 - u * 7) * .3  # a runs round from her left; a quarter turn is her back
                rin = near[k] + .006 * back; out = np.interp(u, [0, .15, .35, .55, .75, 1], [0, .002, .022, .052 + .03 * back, .072 + .035 * back, .105 + .03 * back]) + fold * .011 * math.sin(math.pi * u); z = np.interp(u, [0, .18, .35, .55, .78, 1], [1.478, 1.505, 1.512 + .008 * back, 1.488 + .012 * back, 1.440 + .012 * side, 1.375 - .02 * back + .040 * side]) + fold * .012 * math.sin(math.pi * u)
                x = math.cos(a) * (rin + out * .90); y = cy + math.sin(a) * (rin + out * .85); row.append(bm.verts.new((x, y, z - .014 * (1 - back))))
            rows.append(row)
        for p, q in zip(rows, rows[1:]):
            for k in range(n): bm.faces.new((p[k], q[k], q[(k + 1) % n], p[(k + 1) % n]))
        for _ in range(4): bmesh.ops.smooth_vert(bm, verts=[v for v in bm.verts if not v.is_boundary], factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        bm.normal_update()
        if sum(f.normal.dot(f.calc_center_median() - Vector((0, cy, 1.40))) for f in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
        return sew(bm, 'cowl', 'jersey', 'top', {'neck': .006, 'hem': .012}, 9000, thick=.004, gap=.010, under=both, seams=False)
    return piece('cowl', make)
def travelling(shoe):
    legs = breeches(shoe); shafts, shirt = gaiters(legs), tunic(legs); vest = jerkin(shirt); return [legs, shafts, shirt, vest, belt(vest), cowl(vest, shirt)], shoe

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
    'bomber': lambda: with_(boots(), jeans, bomber), 'lounge': lambda: with_(sneakers(), joggers, sweater), 'dress': lambda: ([liner(), dress()], heels()), 'traveller': lambda: travelling(boots()),
}
if her.you:
    ps, _ = travelling(None); pack(ps, f'traveller-{her.you}', covers=covered(ps)); raise SystemExit
if not ONLY or 'skin' in ONLY: body_pictures()
for n, f in OUTFITS.items():
    if ONLY and n not in ONLY: continue
    ps, shoe = f(); show = bare(ps, [shoe]); low = tuck(ps); pack([skin_part(show, low), skin_part(show, low, True), *ps, shoe], n)
    save_pic(shoe.pics['map'], shoe.name, (1024, 1024)); save_pic(shoe.pics['normal'], f'{shoe.name}_normal', (1024, 1024)); made.pop('jeans', None); made.pop('sweater', None)  # these are fitted afresh to the next pair of shoes
