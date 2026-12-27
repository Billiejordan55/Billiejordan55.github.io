# Builds Mira's apartment: models it, bakes its lighting with Cycles, and writes web/room/ (room.json and its pictures, then the same for each room in rooms.py).
# Add --only=bedroom,games to bake just some of them (the living room is `room`). The others still light them and are lit by them.
#   pip install bpy numpy pillow opencv-python-headless
#   python room/city.py /tmp/room && python room/build.py /tmp/room web/room
# Coordinates below are the app's own: x to her left, y up, z the way she faces, in metres.
import bpy, base64, json, math, random, sys, os
import numpy as np, cv2
from PIL import Image

TMP, OUT = sys.argv[1:3]; DRAFT = '--draft' in sys.argv; ONLY = next((a[7:].split(',') for a in sys.argv if a.startswith('--only=')), None); os.makedirs(OUT, exist_ok=True)
SIZE = 1024 if DRAFT else 2048; SPP = 24 if DRAFT else 64
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene; rnd = random.Random(4); C = S.collection
X0, X1, Z0, Z1, H = -4, 4, -3.6, 4.8, 3.0  # keep in step with ROOM in src/renderer/room.js
P = lambda x, y, z: (x, -z, y)

# ---- materials: plain colours with some variation, and how strongly the surface mirrors the room ----
MATS = {}
def mat(name, a, b=None, scale=(3, 3, 3), detail=6, gloss=0.0, kind='noise', bump=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; bs = t.nodes['Principled BSDF']; bs.inputs['Roughness'].default_value = 1; bs.inputs['Specular IOR Level'].default_value = 0
    co = t.nodes.new('ShaderNodeTexCoord'); mp = t.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = scale; t.links.new(co.outputs['Object'], mp.inputs[0])
    n = t.nodes.new('ShaderNodeTexNoise'); n.inputs['Detail'].default_value = detail; n.inputs['Scale'].default_value = 1; t.links.new(mp.outputs[0], n.inputs[0])
    r = t.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .3; r.color_ramp.elements[1].position = .7
    r.color_ramp.elements[0].color = (*a, 1); r.color_ramp.elements[1].color = (*(b or a), 1); t.links.new(n.outputs[0], r.inputs[0]); t.links.new(r.outputs[0], bs.inputs['Base Color'])
    if bump:
        bu = t.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = bump; bu.inputs['Distance'].default_value = .02; t.links.new(n.outputs[0], bu.inputs['Height']); t.links.new(bu.outputs[0], bs.inputs['Normal'])
    MATS[name] = (m, gloss); return m
mat('concrete', (.13, .135, .14), (.24, .24, .235), (1.3, 1.3, 1.3), 12, .05)
mat('ceiling', (.09, .1, .105), (.13, .135, .14), (1, 1, 1), 8)
mat('metal', (.028, .03, .033), (.045, .047, .05), (4, 4, 4), 3, .35)
mat('walnut', (.10, .045, .022), (.23, .115, .058), (22, 22, 1.1), 7, .1)
mat('cabinet', (.04, .028, .022), (.085, .05, .034), (1.4, 20, 20), 7, .3)
mat('counter', (.05, .055, .058), (.16, .165, .17), (5, 5, 5), 14, .6)
mat('sofa', (.115, .05, .036), (.20, .088, .058), (7, 7, 7), 8, .05, bump=.35)
mat('pillow', (.05, .16, .17), (.09, .24, .245), (60, 60, 60), 3, bump=.4)
mat('pillow2', (.42, .27, .1), (.55, .36, .15), (60, 60, 60), 3, bump=.4)
mat('chair', (.08, .11, .115), (.13, .165, .17), (50, 50, 50), 4, bump=.4)
mat('curtain', (.13, .11, .105), (.18, .155, .145), (3, 3, .6), 5)
mat('leaf', (.02, .075, .035), (.05, .15, .07), (9, 9, 9), 4, .22)
mat('pot', (.2, .17, .15), (.28, .24, .21), (8, 8, 8), 6, .12)
mat('ceramic', (.5, .47, .42), (.6, .57, .52), (6, 6, 6), 3, .3)
mat('brass', (.32, .19, .07), (.42, .26, .1), (4, 4, 4), 3, .5)
mat('door', (.03, .055, .06), (.055, .085, .09), (1, 1, 6), 8, .25)
for i, c in enumerate([(.28, .05, .04), (.05, .13, .18), (.4, .3, .17), (.09, .09, .1), (.35, .33, .29), (.06, .14, .1), (.3, .14, .05)]): mat(f'book{i}', c, tuple(v * 1.25 for v in c), (9, 9, 9), 3)

# Floor: dark boards, with a rug painted on so her feet meet it exactly.
def floor_image(n=2048):
    r = np.random.default_rng(3); W, D = X1 - X0, Z1 - Z0; y, x = np.mgrid[0:n, 0:n].astype(np.float32); x, z = X0 + (x + .5) / n * W, Z0 + (y + .5) / n * D
    row = np.floor(x / .19).astype(int); shift = r.random(200)[row + 60] * 2.4; col = np.floor((z + shift) / 2.4).astype(int); tone = r.random((200, 20))[row + 60, col + 5]
    def noise(h, w):
        return cv2.resize(r.random((h, w)).astype(np.float32), (n, n), interpolation=cv2.INTER_CUBIC)
    grain = noise(30, 1400) * .5 + noise(90, 2048) * .5; base = np.array([.085, .05, .032]); f = (.62 + tone * .55 + (grain - .5) * .55)[..., None] * base
    gx = np.abs(x / .19 - np.round(x / .19)) * .19; gz = np.abs((z + shift) / 2.4 - np.round((z + shift) / 2.4)) * 2.4; f *= (1 - .75 * ((gx < .0025) | (gz < .0025)))[..., None]
    gloss = np.clip(.62 + (noise(60, 60) - .5) * .35, 0, 1)
    dx, dz = np.abs(x) - 1.85, np.abs(z + .35) - 1.45; on = (dx < 0) & (dz < 0); e = -np.maximum(dx, dz)
    a, b, c = np.array([.055, .075, .08]), np.array([.20, .055, .045]), np.array([.36, .24, .11])
    weave = (.72 + .56 * r.random((n, n)))[..., None]; rug = np.where((((x * 1.05) ** 2 + ((z + .35) * 1.35) ** 2) ** .5 * 5 % 1 < .1)[..., None], c * .55, a)
    rug = np.where(((e > .10) & (e < .16))[..., None], b, rug); rug = np.where(((e > .185) & (e < .195))[..., None], c, rug); worn = (.75 + .5 * noise(9, 9))[..., None]
    f = np.where(on[..., None], rug * weave * worn, f); gloss = np.where(on, 0, gloss); return np.clip(f, 0, 1).astype(np.float32), gloss.astype(np.float32)
FLOOR, FLOOR_GLOSS = floor_image()

# ---- modelling ----
PARTS, GLOW = [], []
def finish(o, m, bevel=0, seg=2, smooth=False):
    o.data.materials.clear(); o.data.materials.append(MATS[m][0]); o['gloss'] = MATS[m][1]
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'
    if smooth or seg > 2: [setattr(p, 'use_smooth', True) for p in o.data.polygons]
    PARTS.append(o); return o
def box(m, x, y, z, w, h, d, bevel=.004, seg=1, turn=0, about=None, tilt=0):
    """A box centred on x, z with its base at y."""
    bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.scale = (w, d, h); bpy.ops.object.transform_apply(scale=True, location=False, rotation=False)
    o.rotation_euler = (math.radians(tilt), 0, math.radians(turn)); px, pz = x, z
    if about: a = math.radians(turn); dx, dz = x, z; px = about[0] + dx * math.cos(a) + dz * math.sin(a); pz = about[1] - dx * math.sin(a) + dz * math.cos(a)
    o.location = P(px, y + h / 2, pz); return finish(o, m, bevel, seg)
def cushion(m, x, y, z, w, h, d, turn=0, about=None, tilt=0, puff=.16):
    o = box(m, x, y, z, w, h, d, 0, 1, turn, about, tilt); o.modifiers.clear(); PARTS.pop()
    b = o.modifiers.new('b', 'BEVEL'); b.width = min(w, h, d) * .32; b.segments = 5; b.limit_method = 'NONE'
    s = o.modifiers.new('s', 'SUBSURF'); s.levels = s.render_levels = 1; tx = bpy.data.textures.new('c', 'CLOUDS'); tx.noise_scale = .22
    q = o.modifiers.new('d', 'DISPLACE'); q.texture = tx; q.strength = puff * .16; q.texture_coords = 'GLOBAL'; return finish(o, m, 0, 3, True)
def cyl(m, x, y, z, r, h, n=28, top=None, smooth=True):
    bpy.ops.mesh.primitive_cone_add(vertices=n, radius1=r, radius2=r if top is None else top, depth=h, location=P(x, y + h / 2, z)); o = bpy.context.object; finish(o, m)
    if smooth:
        for p in o.data.polygons: p.use_smooth = abs(p.normal.z) < .9
    return o
def ball(m, x, y, z, r, flat=1): bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, radius=r, location=P(x, y, z)); o = bpy.context.object; o.scale.z = flat; bpy.ops.object.transform_apply(scale=True, location=False); return finish(o, m, smooth=True)
def grid(m, f, nu, nv, both=False):
    v = [P(*f(i / nu, j / nv)) for j in range(nv + 1) for i in range(nu + 1)]; q = [(j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i) for j in range(nv) for i in range(nu)]
    me = bpy.data.meshes.new('g'); me.from_pydata(v, [], q); o = bpy.data.objects.new('g', me); C.objects.link(o); return finish(o, m, smooth=True)
def glow(points, r, colour, power, closed=False, n=8):
    """A neon tube through some points. It lights the room when baked, and is drawn bright and unlit in the app."""
    cu = bpy.data.curves.new('n', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 2; cu.use_fill_caps = True; s = cu.splines.new('POLY'); s.points.add(len(points) - 1); s.use_cyclic_u = closed
    for p, q in zip(s.points, points): p.co = (*P(*q), 1)
    o = bpy.data.objects.new('n', cu); C.objects.link(o); o['line'] = [list(p) for p in points] + ([list(points[0])] if closed else []); return light_up(o, colour, power, r)
def light_up(o, colour, power, r=0):
    m = bpy.data.materials.new('glow'); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); e = t.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value = (*colour, 1); e.inputs[1].default_value = power
    t.links.new(e.outputs[0], t.nodes.new('ShaderNodeOutputMaterial').inputs[0]); o.data.materials.clear(); o.data.materials.append(m); o['colour'] = colour; o['r'] = r; GLOW.append(o); return o
def lamp(x, y, z, w, d, colour, watts, to):
    from mathutils import Vector
    l = bpy.data.lights.new('l', 'AREA'); l.shape = 'RECTANGLE'; l.size = w; l.size_y = d; l.color = colour; l.energy = watts; o = bpy.data.objects.new('l', l); o.location = P(x, y, z); o.rotation_euler = (Vector(P(*to)) - o.location).to_track_quat('-Z', 'Y').to_euler(); C.objects.link(o); return o
AMBER, PINK, CYAN, WARM = (1, .42, .11), (1, .07, .34), (.08, .75, 1), (1, .62, .32)

# Shell
THICK = .12  # how thick the walls between the rooms are. Openings are [from, to, bottom, top] along the wall, and floor.js has the same ones.
def wall(m, along, at, thick, a, b, holes=(), top=H):
    """A wall along x or z whose near face is at `at`, with openings cut out of it."""
    def piece(a0, a1, y0, y1):
        if a1 - a0 < 1e-3 or y1 - y0 < 1e-3: return
        c, w = (a0 + a1) / 2, a1 - a0; box(m, *((c, y0, at + thick / 2, w, y1 - y0, abs(thick)) if along == 'x' else (at + thick / 2, y0, c, abs(thick), y1 - y0, w)), bevel=0)
    x = a
    for h0, h1, y0, y1 in sorted(holes): piece(x, h0, 0, top); piece(h0, h1, 0, y0); piece(h0, h1, y1, top); x = h1
    piece(x, b, 0, top)
def lining(along, at, thick, h, m='metal', w=.035):
    """A slim frame round an opening, with a sill where it reaches the floor."""
    h0, h1, y0, y1 = h; d = abs(thick) + .05; c = at + thick / 2
    for a, y, l, t in ((h0 + w / 2, y0, w, y1 - y0), (h1 - w / 2, y0, w, y1 - y0), ((h0 + h1) / 2, y1 - w, h1 - h0, w), ((h0 + h1) / 2, y0 - (.012 if y0 == 0 else 0), h1 - h0, .015 if y0 == 0 else w)):
        box(m, *((a, y, c, l, t, d) if along == 'x' else (c, y, a, d, t, l)), bevel=.002)
TO_BEDROOM, TO_BALCONY, TO_GAMES, TO_KITCHEN, HATCH = (3.05, 4.05, 0, 2.25), (-2.55, -1.62, 0, 2.3), (2.65, 3.75, 0, 2.3), (1.8, 2.8, 0, 2.24), (-2.85, .1, .985, 1.57)
box('ceiling', 0, H, .6, 8.24, .1, 8.64); wall('concrete', 'z', X0, -THICK, Z0 - .1, Z1 + THICK, [TO_BEDROOM]); wall('concrete', 'z', X1, THICK, Z0 - .1, Z1 + THICK, [TO_BALCONY, TO_GAMES]); wall('concrete', 'x', Z1, THICK, X0, X1, [HATCH, TO_KITCHEN])
lining('z', X0, -THICK, TO_BEDROOM); lining('z', X1, THICK, TO_BALCONY); lining('z', X1, THICK, TO_GAMES); lining('x', Z1, THICK, TO_KITCHEN); lining('x', Z1, THICK, HATCH)
for x in (-2.4, .2, 2.8): box('ceiling', x, H - .16, .6, .22, .16, 8.4, .008)
for z in (-.2, 1.8, 3.9):  # seams between the concrete panels
    box('metal', X1 - .004, 0, z, .012, H, .012, 0)
[box('metal', X1 - .004, 1.55, (a + b) / 2, .012, .012, b - a, 0) for a, b in ((-3.6, -2.6), (-1.57, 2.6), (3.8, 4.8))]
# Window: low sill, slim dark frame, off-centre bars so none stands behind her head
box('concrete', 0, 0, Z0 + .06, 8, .22, .24, .01); box('concrete', 0, 2.78, Z0 + .02, 8, .22, .2, .01)
for x in (X0 + .05, -2.25, 1.62, X1 - .05): box('metal', x, .22, Z0 + .03, .07, 2.56, .12)
box('metal', 0, .22, Z0 + .03, 8, .05, .12); box('metal', 0, 2.73, Z0 + .03, 8, .05, .12); box('metal', 2.8, .95, Z0 + .03, 2.4, .04, .08); box('metal', -3.12, 2.1, Z0 + .03, 1.75, .04, .08)
def cloth(x0, x1, amp, waves): return lambda u, v: (x0 + (x1 - x0) * u, .03 + 2.75 * v, Z0 + .3 + amp * math.sin(u * waves * 2 * math.pi + math.sin(u * 9) * .8) * (.75 + .25 * v) + .02 * math.sin(u * 31))
grid('curtain', cloth(3.05, 3.94, .055, 7), 150, 10); grid('curtain', cloth(-3.94, -3.35, .055, 5), 110, 10); box('metal', 0, 2.76, Z0 + .3, 7.9, .025, .025)

# Left wall: walnut slats washed by a hidden amber strip, with a low cabinet
z = Z0 + .5
while z < 1.7: box('walnut', X0 + .06, .02, z, .045, 2.86, .045, .004); z += .088
box('metal', X0 + .1, 2.88, -.75, .2, .1, 4.9); glow([(X0 + .16, 2.87, -3.1), (X0 + .16, 2.87, 1.65)], .008, AMBER, 26)
box('cabinet', X0 + .33, .12, -.9, .46, .5, 2.7, .006, 2); box('metal', X0 + .33, 0, -.9, .4, .12, 2.5); [box('metal', X0 + .562, .14, zz, .006, .46, .006, 0) for zz in (-1.8, -.9, 0)]
ring = [(X0 + .13, 1.62 + .46 * math.sin(a), -1.0 + .46 * math.cos(a)) for a in np.linspace(0, 2 * math.pi, 64, endpoint=False)]; glow(ring[4:58], .011, AMBER, 30)
cyl('ceramic', X0 + .33, .62, .12, .07, .22, top=.045); [cyl('walnut', X0 + .33 + dx * .5, .8, .12 + dz * .5, .004, .5 + dx, 6) for dx, dz in ((.02, .03), (-.03, .01), (.01, -.04))]
y = .62
for i in (3, 0, 4, 2): box(f'book{i}', X0 + .32, y, -.45, .2, .03, .28, .003, 1, rnd.uniform(-9, 9)); y += .031
ball('brass', X0 + .3, y + .05, -.45, .05); box('metal', X0 + .33, .62, -1.75, .36, .07, .42, .01, 2); cyl('metal', X0 + .33, .69, -1.75, .15, .012, 40); cyl('book0', X0 + .33, .702, -1.75, .05, .002, 24)
o = ball('ceramic', X0 + .3, .74, -1.2, .1); PARTS.remove(o); light_up(o, WARM, 5)

# Right wall: neon, shelves and a reading chair
glow([(X1 - .06, 2.45, -1.55), (X1 - .06, 1.15, -1.55), (X1 - .06, 1.15, -.75), (X1 - .06, 2.05, -.75)], .012, PINK, 34); glow([(X1 - .06, 2.45, -1.35), (X1 - .06, 1.35, -1.35), (X1 - .06, 1.35, -.95), (X1 - .06, 2.45, -.95)], .012, PINK, 34)
for y in (.45, 1.0, 1.55, 2.1):
    box('cabinet', X1 - .17, y, 1.2, .32, .035, 2.3, .003); glow([(X1 - .05, y - .008, .12), (X1 - .05, y - .008, 2.28)], .005, CYAN if y > 1 else AMBER, 11)
    z = .16
    while z < 2.2:
        k = rnd.random()
        if k < .62:
            for _ in range(rnd.randrange(3, 9)):
                w = rnd.uniform(.018, .045); h = rnd.uniform(.19, .29)
                if z + w > 2.25: break
                box(f'book{rnd.randrange(7)}', X1 - .16, y + .035, z + w / 2, rnd.uniform(.14, .19), h, w, .002); z += w + .002
        elif k < .75: cyl('ceramic', X1 - .17, y + .035, z + .09, .06, .17, top=.03); z += .2
        elif k < .87: ball('brass', X1 - .17, y + .1, z + .08, .065); z += .18
        else: cyl('pot', X1 - .17, y + .035, z + .08, .055, .1, top=.07); [grid('leaf', (lambda a, l: lambda u, v: (X1 - .17 + math.cos(a) * l * v * .6 + (u - .5) * .03 * math.sin(a) * math.sin(math.pi * v), y + .13 + l * v * (1.1 - v), z + .08 + math.sin(a) * l * v * .6 + (u - .5) * .03 * math.cos(a) * math.sin(math.pi * v)))(a, .22), 2, 6) for a in np.linspace(0, 6.28, 9)]; z += .2
        z += rnd.uniform(.03, .2)
[box('metal', X1 - .17, .0, zz, .32, 2.135, .02, .002) for zz in (.05, 2.35)]
A = (2.75, -.75); T = -62
box('metal', 0, .1, 0, .62, .05, .62, .01, 2, T, A); [box('metal', sx * .29, 0, sz * .29, .03, .12, .03, .003, 1, T, A) for sx in (-1, 1) for sz in (-1, 1)]
cushion('chair', 0, .15, .03, .62, .26, .66, T, A); cushion('chair', 0, .3, -.3, .72, .52, .2, T, A); cushion('chair', -.37, .15, 0, .15, .44, .72, T, A); cushion('chair', .37, .15, 0, .15, .44, .72, T, A); cushion('pillow2', .05, .42, -.13, .4, .34, .12, T, A, tilt=12)

# Sofa behind her: seat top at 0.44, front edge at z = -1.9, back from z = -2.45
box('metal', 0, .06, -2.36, 2.2, .06, .86, .01, 2); [box('metal', sx * 1.0, 0, zz, .05, .07, .05) for sx in (-1, 1) for zz in (-2.0, -2.72)]
for sx in (-1, 1):
    cushion('sofa', sx * .5, .255, -2.2, .99, .19, .62, puff=.12); cushion('sofa', sx * .5, .4, -2.57, .97, .42, .24, tilt=9); cushion('sofa', sx * 1.09, .11, -2.36, .17, .5, .9, puff=.1)
box('sofa', 0, .1, -2.36, 2.04, .18, .84, .02, 3); cushion('sofa', 0, .11, -2.75, 2.2, .6, .15, puff=.1)
cushion('pillow', -.78, .43, -2.36, .42, .38, .14, 24, tilt=0); cushion('pillow2', .8, .43, -2.38, .38, .34, .13, -28)
# Lamp and side table
cyl('metal', 1.62, 0, -2.6, .15, .02, 36); cyl('metal', 1.62, .02, -2.6, .012, 1.3, 10); o = cyl('ceramic', 1.62, 1.22, -2.6, .17, .34, 36, .14, smooth=True); PARTS.remove(o); light_up(o, WARM, 3.2)
cyl('counter', -1.6, .42, -2.45, .24, .03, 40); cyl('metal', -1.6, 0, -2.45, .02, .42, 12); cyl('metal', -1.6, 0, -2.45, .16, .015, 32); cyl('ceramic', -1.53, .45, -2.4, .04, .09, top=.043); box('book1', -1.68, .45, -2.5, .15, .025, .21, .002, 1, 25)
# Low table on the far side of the rug
box('counter', -2.55, .3, .9, .62, .045, 1.1, .012, 3); [box('metal', -2.55 + sx * .25, 0, .9 + sz * .47, .03, .3, .03) for sx in (-1, 1) for sz in (-1, 1)]; box('book2', -2.5, .345, 1.15, .22, .03, .3, .003, 1, 12); box('book0', -2.5, .375, 1.15, .2, .025, .27, .003, 1, -4); cyl('ceramic', -2.62, .345, .7, .05, .06, top=.075)

# Plants by the window
def plant(x, z, h, n, w):
    cyl('pot', x, 0, z, .15, .36, 32, .2)
    for i in range(n):
        a = i * 2.4 + rnd.uniform(-.3, .3); l = h * rnd.uniform(.6, 1); lean = rnd.uniform(.12, .42); ww = w * rnd.uniform(.7, 1.1)
        def f(u, v, a=a, l=l, lean=lean, ww=ww):
            s = (v - .42) / .58; wide = .008 if s < 0 else .008 + ww * math.sin(math.pi * min(1, s) ** .75) ** .8; out = lean * l * v ** 1.7 + .03; yy = .33 + l * v * (1 - .28 * v * v * (1 + lean)); k = (u - .5) * 2
            return (x + math.cos(a) * out - math.sin(a) * k * wide, yy + abs(k) * wide * .35, z + math.sin(a) * out + math.cos(a) * k * wide)
        grid('leaf', f, 4, 14)
plant(-2.75, -2.75, 1.75, 15, .075); plant(3.35, -2.75, 1.35, 12, .065)

# Behind the viewer: the counter, open to the kitchen behind it, and the way through
box('cabinet', -1.75, .1, Z1 - .32, 3.9, .8, .6, .004); box('metal', -1.75, 0, Z1 - .3, 3.8, .1, .5); box('counter', -1.75, .9, Z1 - .33, 3.96, .04, .66, .006, 2); box('cabinet', -1.75, 1.6, Z1 - .19, 3.9, .75, .36, .004)
[box('metal', x, .12, Z1 - .624, .006, .76, .006, 0) for x in np.arange(-3.05, .1, .65)]; [box('metal', x, 1.62, Z1 - .374, .006, .72, .006, 0) for x in np.arange(-3.05, .1, .65)]
glow([(-3.6, 1.592, Z1 - .33), (.1, 1.592, Z1 - .33)], .006, WARM, 26); cyl('metal', -2.3, .94, Z1 - .22, .012, .3, 12); box('metal', -2.3, 1.22, Z1 - .3, .022, .022, .2); cyl('brass', -.7, .94, Z1 - .3, .09, .15, top=.06); [cyl('ceramic', -1.2 + i * .12, .94, Z1 - .2, .04, .09, top=.045) for i in range(3)]; box('walnut', -3.2, .94, Z1 - .14, .28, .4, .02, .006, 2, 0, None, 8)
glow([(1.7, .02, Z1 - .05), (1.7, 2.28, Z1 - .05), (2.9, 2.28, Z1 - .05), (2.9, .02, Z1 - .05)], .006, CYAN, 9)
glow([(3.1, 1.25, Z1 - .02), (3.1, 1.33, Z1 - .02)], .012, (1, .05, .04), 12)

# Light that comes in from the city: teal overall, with signs' colour from both sides
lamp(0, 1.5, Z0 + .22, 7.4, 2.5, (.32, .72, .85), 62, (0, .9, 4)); lamp(2.9, 1.3, Z0 + .22, 1.6, 2, (1, .16, .42), 26, (-1, .6, 2)); lamp(-3, .7, Z0 + .22, 1.4, 1, (1, .45, .16), 12, (1, .8, 2)); lamp(0, 2.9, 1.2, 1.2, 1.2, (.75, .86, .92), 13, (0, 0, .6))
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.01, .016, .02, 1)

# ---- the other rooms ----
SETS = {'room': (PARTS, GLOW)}; FLOORS = {'room': ((X0, X1, Z0, Z1), FLOOR, FLOOR_GLOSS)}
exec(compile(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'rooms.py')).read(), 'rooms.py', 'exec'))

# ---- join, unwrap, bake ----
def select(*obs):
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in obs]; bpy.context.view_layer.objects.active = obs[0]
def join(parts):
    for o in parts:
        select(o); bpy.ops.object.convert(target='MESH'); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        a = o.data.attributes.new('gloss', 'FLOAT', 'POINT'); a.data.foreach_set('value', [o['gloss']] * len(o.data.vertices)); [o.data.uv_layers.remove(l) for l in list(o.data.uv_layers)]
    select(*parts); bpy.ops.object.join(); o = bpy.context.object; o.data.uv_layers.new(name='uv')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=.0008, scale_to_bounds=False); bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(margin=.0009, rotate=True, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT'); return o
def lay_floor(name, box_, image):
    x0, x1, z0, z1 = box_; h, w = image.shape[:2]; me = bpy.data.meshes.new(name); me.from_pydata([P(x0, 0, z1), P(x1, 0, z1), P(x1, 0, z0), P(x0, 0, z0)], [], [(0, 1, 2, 3)]); l = me.uv_layers.new(); l.data.foreach_set('uv', [0, 0, 1, 0, 1, 1, 0, 1]); o = bpy.data.objects.new(name, me); C.objects.link(o)
    m = bpy.data.materials.new(name); m.use_nodes = True; im = bpy.data.images.new(name, w, h, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(np.dstack([image, np.ones((h, w), np.float32)])[::-1].astype(np.float32).ravel()); t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = im
    bs = m.node_tree.nodes['Principled BSDF']; bs.inputs['Roughness'].default_value = 1; bs.inputs['Specular IOR Level'].default_value = 0; m.node_tree.links.new(t.outputs[0], bs.inputs['Base Color']); me.materials.append(m); return o
ground = {n: lay_floor(f'floor-{n}', b, im) for n, (b, im, _) in FLOORS.items()}
PICK = next((a for a in sys.argv if a.startswith('--look')), None)
if PICK:  # quick renders to judge the modelling, instead of the bake. --look=1,3 picks some
    cd = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', cd); C.objects.link(cam); S.camera = cam; cd.lens_unit = 'FOV'; cd.angle = math.radians(75); S.render.resolution_x, S.render.resolution_y = 720, 405; S.cycles.samples = 24; S.render.engine = 'CYCLES'; S.cycles.use_denoising = True; S.view_settings.view_transform = 'AgX'
    from mathutils import Vector
    for i, (a, b) in enumerate(VIEWS):
        if '=' in PICK and str(i) not in PICK[7:].split(','): continue
        cam.location = P(*a); cam.rotation_euler = (Vector(P(*b)) - cam.location).to_track_quat('-Z', 'Y').to_euler(); S.render.filepath = f'{TMP}/look{i}.png'; bpy.ops.render.render(write_still=True)
    sys.exit()

wanted = [n for n in SETS if not ONLY or n in ONLY]
# Only what is baked needs unwrapping. The rest just casts light and shadow.
solid = {n: join(SETS[n][0]) for n in wanted}
for n, o in solid.items(): print(n, 'triangles', sum(len(p.vertices) - 2 for p in o.data.polygons))

S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.max_bounces = 5; S.cycles.diffuse_bounces = 5; S.cycles.sample_clamp_indirect = 3; S.render.bake.margin = 6
def bake(o, kind, size, spp, colour):
    img = bpy.data.images.new('b', size, size, float_buffer=True); img.colorspace_settings.name = 'Non-Color'
    for s in o.material_slots: n = s.material.node_tree.nodes.new('ShaderNodeTexImage'); n.image = img; s.material.node_tree.nodes.active = n
    S.cycles.samples = spp; select(o); bk = S.render.bake; bk.use_pass_direct = bk.use_pass_indirect = not colour; bk.use_pass_color = colour
    bpy.ops.object.bake(type='DIFFUSE'); a = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(a); return a.reshape(size, size, 4)[::-1, :, :3].copy()
def calm(light):
    """Removes speckle from baked light while keeping its edges. Dark gaps between the unwrapped pieces are left out of the averages."""
    a = np.log1p(np.maximum(light, 0) * 8).astype(np.float32); g = cv2.GaussianBlur(cv2.medianBlur(a, 5), (0, 0), 1.6)
    for sigma, space, r in ((.10, 4.0, 9), (.06, 3.0, 7)):  # neighbours count by how alike the smoothed picture is there
        total, weight = np.zeros_like(a), np.zeros(a.shape[:2], np.float32)
        for dy in range(-r, r + 1, 2 if r > 7 else 1):
            for dx in range(-r, r + 1, 2 if r > 7 else 1):
                m = np.float32([[1, 0, dx], [0, 1, dy]]); sh = lambda i: cv2.warpAffine(i, m, (a.shape[1], a.shape[0]), borderMode=cv2.BORDER_REPLICATE)
                w = np.exp(-(dx * dx + dy * dy) / (2 * space ** 2) - ((sh(g) - g) ** 2).sum(-1) / (2 * (sigma * (1 + g.max(-1))) ** 2)).astype(np.float32); total += sh(a) * w[..., None]; weight += w
        a = total / weight[..., None]; g = cv2.GaussianBlur(a, (0, 0), .8)
    return np.expm1(a) / 8
GAIN = 1.7  # overall exposure of the baked room
def save(a, name, q=90):  # stored at half brightness, so the app doubles it and keeps highlights
    a = np.clip(a * GAIN / 2, 0, 1); s = np.where(a < .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055); s += (np.random.default_rng(1).random(s.shape) - .5) / 255
    Image.fromarray((np.clip(s, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/{name}', quality=q, method=6)
for n in wanted:  # the living room is the largest, so it gets the largest pictures
    size = SIZE if n == 'room' else SIZE * 5 // 8; hd = SIZE * 2 if n == 'room' else SIZE * 5 // 4; o = solid[n]; f = ground[n]; image, gloss = FLOORS[n][1:]; h, w = image.shape[:2]
    colour = bake(o, 'c', hd, 4, True); raw = bake(o, 'l', size, SPP, False); save(colour * cv2.resize(calm(raw), (hd, hd), interpolation=cv2.INTER_LINEAR), f'{n}.webp', 88)
    save(image * cv2.resize(calm(bake(f, 'l', 1024 if n == 'room' else 640, SPP, False)), (w, h), interpolation=cv2.INTER_CUBIC).clip(0), 'floor.webp' if n == 'room' else f'{n}-floor.webp', 88)
    Image.fromarray((gloss * 255).astype(np.uint8)).resize((512, 512) if n == 'room' else (256, 256), Image.BOX).save(f'{OUT}/' + ('floor-gloss.webp' if n == 'room' else f'{n}-gloss.webp'), quality=85); print('baked', n, flush=True)

# ---- the city, with a soft glow round its lights ----
if 'room' in wanted and os.path.exists(f'{TMP}/city-far.png'):  # without city.py's pictures the ones already in web/room stay
    def lin(a): a = a.astype(np.float32) / 255; return np.where(a < .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
    def enc(a): a = np.clip(a, 0, 1); return ((np.where(a < .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)) * 255 + .5).astype(np.uint8)
    def bloom(a):
        q = cv2.resize(a, None, fx=.25, fy=.25, interpolation=cv2.INTER_AREA); hot = np.maximum(q - .09, 0); g = cv2.GaussianBlur(hot, (0, 0), 2.5) * .7 + cv2.GaussianBlur(hot, (0, 0), 12) * 1.1; return cv2.resize(g, (a.shape[1], a.shape[0]))
    far = lin(np.asarray(Image.open(f'{TMP}/city-far.png').convert('RGB'))); near = np.asarray(Image.open(f'{TMP}/city-near.png')); al = near[..., 3:].astype(np.float32) / 255; nl = lin(near[..., :3]) 
    Image.fromarray(enc(far + bloom(far))).save(f'{OUT}/city-far.webp', quality=84, method=6)
    # Glow spills past the near towers' edges, so it widens their see-through mask a little.
    g = bloom(nl * al); a2 = np.clip(al + g.max(-1, keepdims=True) * .8, 0, 1); Image.fromarray(np.dstack([enc((nl * al + g) / np.maximum(a2, 1e-3)), (a2[..., 0] * 255).astype(np.uint8)])).save(f'{OUT}/city-near.webp', quality=84, method=6)

# ---- write the shapes ----
b64 = lambda a: base64.b64encode(a.tobytes()).decode()
def shape(o):
    m = o.data; m.calc_loop_triangles(); n = len(m.loops); co = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    lv = np.empty(n, np.int32); m.loops.foreach_get('vertex_index', lv); no = np.empty(n * 3, np.float32); m.corner_normals.foreach_get('vector', no); no = no.reshape(-1, 3); p = co[lv]
    uv = np.empty(n * 2, np.float32); m.uv_layers[0].data.foreach_get('uv', uv) if m.uv_layers else uv.fill(0); tri = np.empty(len(m.loop_triangles) * 3, np.int32); m.loop_triangles.foreach_get('loops', tri)
    gl = np.zeros(n, np.float32)
    if 'gloss' in m.attributes: ga = np.empty(len(m.vertices), np.float32); m.attributes['gloss'].data.foreach_get('value', ga); gl = ga[lv]
    swap = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1); return swap(p), swap(no), uv.reshape(-1, 2), gl, tri
for name in wanted:
    p, no, uv, gl, tri = shape(solid[name]); key = np.concatenate([np.round(p, 4), np.round(no, 2), np.round(uv, 5), gl[:, None]], 1); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    p, no, uv, gl = p[first], no[first], uv[first], gl[first]; tri = inv[tri].astype(np.uint32)
    lo, hi = p.min(0), p.max(0); out = {'lo': lo.tolist(), 'size': (hi - lo).tolist(), 'position': b64(np.round((p - lo) / (hi - lo) * 65535).astype(np.uint16)), 'normal': b64(np.round(np.c_[no, gl] * 127).astype(np.int8)), 'uv': b64(np.round(uv.clip(0, 1) * 65535).astype(np.uint16)), 'index': b64(tri)}
    gp, gc, gi, k = [], [], [], 0; halos = []
    for o in SETS[name][1]:
        select(o); bpy.ops.object.convert(target='MESH'); o = bpy.context.object; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); q = shape(o); gp.append(q[0]); gc.append(np.tile(np.array(o['colour'], np.float32), (len(q[0]), 1))); gi.append(q[4] + k); k += len(q[0])
        if 'line' in o: halos.append({'line': [[round(v, 3) for v in t] for t in o['line']], 'colour': list(o['colour']), 'r': o['r']})
        else: c = q[0].mean(0); halos.append({'line': [c.round(3).tolist()], 'colour': list(o['colour']), 'r': .12})
    out['glow'] = {'position': b64(np.concatenate(gp).astype(np.float32)), 'color': b64(np.concatenate(gc)), 'index': b64(np.concatenate(gi).astype(np.uint32))}; out['halos'] = halos
    json.dump(out, open(f'{OUT}/{name}.json', 'w'), separators=(',', ':')); print(name, 'vertices', len(p), 'triangles', len(tri) // 3)
