# The clothes themselves: how each is cut, how it hangs, and which go together. Read by build.py. Heights are in metres.
def scoop(front, back, wide):  # a round neckline: lower in front, `wide` from the middle to each side
    def line(x, y): f = min(1, abs(x) / wide); d = front if y < .03 else back; return d + (1.475 - d) * f ** 3 if f < 1 else 9
    return line
loose = lambda chest, waist, hem, zc=1.28, zw=1.06, zh=.94: (lambda P: np.interp(P[:, 2], [zh, zw, zc], [hem, waist, chest]))
made = {}
def piece(name, fn):
    if name not in made: print(name, flush=True); made[name] = fn()
    return made[name]

def jeans(name='jeans', wide=0.): return piece(name, lambda: sew(bottoms(1.045, .055, lambda P: np.interp(P[:, 2], [.06, .30, .52, .75, 1.0], [.017 + wide, .013 + wide, .009 + wide * .8, .006 + wide * .5, .005])), name, 'denim', 'legs', {'waist': .038, 'hem': .022}, 12000, gap=.004))
def shorts(): return piece('shorts', lambda: sew(bottoms(1.050, .715, lambda P: np.interp(P[:, 2], [.70, .80, .95, 1.05], [.015, .009, .006, .004])), 'shorts', 'denim', 'legs', {'waist': .038, 'hem': .020}, 9000, gap=.004))
def crop(): return piece('crop', lambda: sew(top(1.452, .30, 1.112, lambda P: np.interp(P[:, 2], [1.11, 1.16, 1.22, 1.35], [.005, .006, .004, .004]), rounds=6, arm_loose=.005), 'crop', 'rib', 'top', {'neck': .014, 'hem': .014, 'sleeve': .012}, 9000))
def tee():
    return piece('tee', lambda: sew(drape(top(1.460, .46, .945, loose(.012, .030, .030), rounds=10, voxel=.010, arm_loose=.016), 40, heavy=.18, stiff=4), 'tee', 'jersey', 'top', {'neck': .018, 'hem': .022, 'sleeve': .018}, 13000, under=jeans().tree))

OUTFITS = {'crop': lambda: [crop(), shorts()], 'tee': lambda: [tee(), jeans()]}
if not ONLY or 'skin' in ONLY: body_pictures()
sn = shoes('sneakers', 'Female_Adult_12', .115, grey=1, gain=1.5, lift=.12)
save_pic(sn.pics['map'], 'sneakers', (1024, 1024)); save_pic(sn.pics['normal'], 'sneakers_normal', (1024, 1024))
for n, f in OUTFITS.items():
    if not ONLY or n in ONLY: ps = f(); pack([skin_part(bare(ps, [sn])), *ps, sn], n)
