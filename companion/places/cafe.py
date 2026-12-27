# Builds the rooftop café and writes web/cafe/: python places/sky.py /tmp/places && python places/cafe.py /tmp/places web/cafe
# The city is a painted panorama, traced by Blender from the middle of the terrace. The terrace is modelled and its light baked: the sky, the bulbs and the candles.
# Keep the numbers marked "app" in step with renderer/cafe.js.
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from sky import fbm

TMP, OUT = sys.argv[1:3]; DRAFT = '--draft' in sys.argv; ONLY = [a for a in sys.argv[3:] if not a.startswith('--')]; os.makedirs(OUT, exist_ok=True); do = lambda n: not ONLY or n in ONLY
sky = np.load(f'{TMP}/sky-cafe.npy').astype(np.float32); HH, WW = sky.shape[:2]; UP = 31.0  # how high the terrace is above the street
sky *= np.array([.88, .86, .84]) * .80

# ---- the city ----
if do('city'):
    S = reset(); r = np.random.default_rng(12); V, F, UV, COL, STY = [], [], [], [], []
    def block(x, z, w, d, y0, y1, turn, colour, style, seed):
        """One box, its walls laid out in metres so the windows line up. style: how many windows are lit, how wide they are."""
        c, s = math.cos(turn), math.sin(turn); at = lambda a, b: (x + a * c + b * s, z - a * s + b * c); q = [at(-w / 2, d / 2), at(w / 2, d / 2), at(w / 2, -d / 2), at(-w / 2, -d / 2)]; L = [w, d, w, d]; off = seed * 37.0
        for i in range(4):
            a, b = q[i], q[(i + 1) % 4]; k = len(V); V.extend([P(a[0], y0, a[1]), P(b[0], y0, b[1]), P(b[0], y1, b[1]), P(a[0], y1, a[1])]); F.append((k, k + 1, k + 2, k + 3)); n = round(L[i] / 3.1) * 3.1 or 3.1; UV.extend([(off + i * 40, y0), (off + i * 40 + n, y0), (off + i * 40 + n, y1), (off + i * 40, y1)]); COL.append(colour); STY.append((*style, 1))
        k = len(V); V.extend([P(p[0], y1, p[1]) for p in q]); F.append((k, k + 1, k + 2, k + 3)); UV.extend([(0, 0)] * 4); COL.append(tuple(np.array(colour) * .55)); STY.append((0, 0, 0))
    walls = [(.34, .27, .21), (.40, .34, .28), (.25, .13, .09), (.30, .17, .12), (.42, .39, .35), (.22, .21, .21), (.33, .31, .29), (.16, .15, .15)]; glass_ = [(.05, .07, .09), (.07, .08, .10), (.045, .055, .065)]
    pitch = 46; n = 27; seed = 0; axis = .16
    for i in range(-n, n + 1):
        for j in range(-n, n + 1):
            X, Z = i * pitch, j * pitch; far = math.hypot(X, Z)
            if far > n * pitch or (abs(i) < 1 and abs(j) < 1): continue
            c, s = math.cos(axis), math.sin(axis); core = math.exp(-((X - 260) ** 2 + (Z + 620) ** 2) / 330 ** 2) + .8 * math.exp(-((X + 520) ** 2 + (Z + 330) ** 2) / 240 ** 2) + .5 * math.exp(-((X - 700) ** 2 + (Z - 350) ** 2) / 260 ** 2)
            for a, b in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
                seed += 1; w, d = r.uniform(13, 17.5, 2); x, z = X + a * 9, Z + b * 9; bx, bz = x * c + z * s, -x * s + z * c; base = r.uniform(12, 24) if far < 160 else r.uniform(12, 38); tall = r.random() < core * .8
                h = base + (r.uniform(50, 210) * min(1.1, core + .15) if tall else 0); near = far < 230
                if h > UP + 4 and far < 85: h = r.uniform(14, 27)
                col = glass_[r.integers(3)] if tall and r.random() < .65 else walls[r.integers(8)]; col = tuple(np.array(col) * r.uniform(.8, 1.2)); style = (r.uniform(.07, .30) if tall else r.uniform(.08, .28), .84 if col[0] < .11 else r.uniform(.36, .55))
                if tall and h > 90 and r.random() < .6: m = h * r.uniform(.55, .8); block(bx, bz, w, d, 0, m, axis, col, style, seed); block(bx, bz, w * .72, d * .72, m, h, axis, col, style, seed + .3)
                else: block(bx, bz, w, d, 0, h, axis, col, style, seed)
                if near or tall:
                    for q in range(int(r.integers(2, 6))): ww = r.uniform(.8, 3.6); hh = r.uniform(.8, 2.8); block(bx + r.uniform(-.33, .33) * w, bz + r.uniform(-.33, .33) * d, ww, r.uniform(.8, 3.2), h, h + hh, axis, (.2, .2, .2), (0, 0), 0)
                    for sx, sz, ww, dd in ((0, .5, w, .3), (0, -.5, w, .3), (.5, 0, .3, d), (-.5, 0, .3, d)): block(bx + (sx * w * c + sz * d * s), bz + (-sx * w * s + sz * d * c), ww, dd, h, h + .9, axis, col, (0, 0), 0)
                    if r.random() < .3: # a water tank on legs, or a mast
                        tx, tz = bx + r.uniform(-.25, .25) * w, bz + r.uniform(-.25, .25) * d; [block(tx + e * .9, tz + f * .9, .15, .15, h, h + 2.6, axis, (.1, .1, .1), (0, 0), 0) for e in (-1, 1) for f in (-1, 1)]; block(tx, tz, 2.3, 2.3, h + 2.6, h + 5.4, axis + .4, (.17, .10, .06), (0, 0), 0); block(tx, tz, 2.3, 2.3, h + 2.6, h + 5.4, axis + 1.18, (.17, .10, .06), (0, 0), 0)
                    elif r.random() < .4: block(bx, bz, .14, .14, h, h + r.uniform(4, 14), axis, (.12, .12, .12), (0, 0), 0)
    me = bpy.data.meshes.new('city'); me.from_pydata(V, [], F); me.uv_layers.new(name='uv').data.foreach_set('uv', np.array(UV, np.float32).ravel())
    for nm, vals in (('wall', COL), ('style', STY)): me.attributes.new(nm, 'FLOAT_VECTOR', 'FACE').data.foreach_set('vector', np.array(vals, np.float32).ravel())
    o = bpy.data.objects.new('city', me); S.collection.objects.link(o); m = bpy.data.materials.new('city'); m.use_nodes = True; me.materials.append(m); t = m.node_tree; N, link = t.nodes, t.links; bs = N['Principled BSDF']
    def node(k, **kw):
        q = N.new(k)
        for a, b in kw.items(): setattr(q, a, b)
        return q
    def maths(op, a, b=None, c=None):
        q = node('ShaderNodeMath', operation=op)
        for i, v_ in enumerate((a, b, c)):
            if v_ is None: continue
            if isinstance(v_, (int, float)): q.inputs[i].default_value = v_
            else: link.new(v_, q.inputs[i])
        return q.outputs[0]
    uv = node('ShaderNodeSeparateXYZ'); link.new(node('ShaderNodeUVMap').outputs[0], uv.inputs[0]); wall = node('ShaderNodeAttribute', attribute_name='wall'); sty = node('ShaderNodeAttribute', attribute_name='style'); st = node('ShaderNodeSeparateXYZ'); link.new(sty.outputs['Vector'], st.inputs[0])
    cu, cv = maths('DIVIDE', uv.outputs[0], 3.1), maths('DIVIDE', uv.outputs[1], 3.3); fu, fv = maths('FRACT', cu), maths('FRACT', cv); iu, iv = maths('FLOOR', cu), maths('FLOOR', cv)
    inx = maths('LESS_THAN', maths('ABSOLUTE', maths('SUBTRACT', fu, .5)), maths('MULTIPLY', st.outputs[1], .5)); iny = maths('LESS_THAN', maths('ABSOLUTE', maths('SUBTRACT', fv, .5)), .29); win = maths('MULTIPLY', maths('MULTIPLY', inx, iny), st.outputs[2])
    bar = maths('GREATER_THAN', maths('ABSOLUTE', maths('SUBTRACT', fu, .5)), .018); co = node('ShaderNodeCombineXYZ'); link.new(iu, co.inputs[0]); link.new(iv, co.inputs[1]); wn = node('ShaderNodeTexWhiteNoise', noise_dimensions='2D'); link.new(co.outputs[0], wn.inputs[0]); rc = node('ShaderNodeSeparateColor'); link.new(wn.outputs['Color'], rc.inputs[0])
    lit = maths('MULTIPLY', maths('MULTIPLY', win, bar), maths('LESS_THAN', wn.outputs['Value'], st.outputs[0])); ramp = node('ShaderNodeValToRGB'); ramp.color_ramp.interpolation = 'CONSTANT'; e = ramp.color_ramp.elements; e[0].color = (1, .50, .18, 1); e[1].position = .35; e[1].color = (1, .62, .30, 1); q = e.new(.72); q.color = (1, .78, .52, 1); q = e.new(.92); q.color = (.62, .80, 1, 1); link.new(rc.outputs[0], ramp.inputs[0])
    inside = maths('MULTIPLY', maths('ADD', .22, maths('MULTIPLY', maths('POWER', rc.outputs[1], 2.2), 2.0)), maths('ADD', .45, maths('MULTIPLY', fv, .8))); link.new(ramp.outputs[0], bs.inputs['Emission Color']); link.new(maths('MULTIPLY', lit, maths('MULTIPLY', inside, 1.35)), bs.inputs['Emission Strength'])
    mix = node('ShaderNodeMix', data_type='RGBA'); link.new(win, mix.inputs[0]); link.new(wall.outputs['Color'], mix.inputs[6]); mix.inputs[7].default_value = (.02, .025, .03, 1); grime = node('ShaderNodeTexNoise'); grime.inputs['Scale'].default_value = .12; grime.inputs['Detail'].default_value = 9; gc = node('ShaderNodeTexCoord'); link.new(gc.outputs['Object'], grime.inputs[0]); mul = node('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); mul.inputs[0].default_value = .7; link.new(mix.outputs[2], mul.inputs[6]); link.new(grime.outputs[0], mul.inputs[7]); link.new(mul.outputs[2], bs.inputs['Base Color'])
    link.new(maths('SUBTRACT', .9, maths('MULTIPLY', win, .84)), bs.inputs['Roughness'])
    # Streets: warm pools of light and strings of cars.
    me = bpy.data.meshes.new('st'); me.from_pydata([P(-1400, 0, 1400), P(1400, 0, 1400), P(1400, 0, -1400), P(-1400, 0, -1400)], [], [(0, 1, 2, 3)]); so = bpy.data.objects.new('st', me); S.collection.objects.link(so); mat('street', (.035, .035, .037), (.06, .058, .055), (.2, .2, .2)); me.materials.append(MATS['street'][0]); sb = MATS['street'][0].node_tree.nodes['Principled BSDF']; sb.inputs['Emission Color'].default_value = (1, .45, .16, 1); sb.inputs['Emission Strength'].default_value = .055
    def lights(points, size, colour, power):
        v, f = [], []
        for x, y, z in points: k = len(v); v += [P(x - size, y, z), P(x, y, z - size), P(x + size, y, z), P(x, y, z + size), P(x, y + size, z), P(x, y - size, z)]; f += [(k + a, k + b, k + 4) for a, b in ((0, 1), (1, 2), (2, 3), (3, 0))] + [(k + b, k + a, k + 5) for a, b in ((0, 1), (1, 2), (2, 3), (3, 0))]
        g = bpy.data.meshes.new('l'); g.from_pydata(v, [], f); q = bpy.data.objects.new('l', g); S.collection.objects.link(q); mt = bpy.data.materials.new('l'); mt.use_nodes = True; mt.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = (*colour, 1); mt.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = power; g.materials.append(mt)
    c, s = math.cos(axis), math.sin(axis); rot = lambda x, y, z: (x * c + z * s, y, -x * s + z * c); lamps, white, red = [], [], []
    for i in range(-20, 20):
        for k in range(-60, 60):
            a, b = (i + .5) * pitch, k * 15.3; lamps += [rot(a + 4, 7, b), rot(b, 7, a + 4)]
            for q in range(2):
                if r.random() < .5: off = r.uniform(-5, 5); (white if q else red).extend([rot(a + (1.8 if q else -1.8), .8, b + off), rot(b + off, .8, a + (1.8 if q else -1.8))])
    lights(lamps, .28, (1, .55, .20), 90); lights(white, .32, (1, .88, .68), 45); lights(red, .28, (1, .05, .02), 30); lights([rot(x, y, z) for x, y, z in [(260, 238, -640), (-505, 190, -330)]], .9, (1, .04, .02), 60)
    world(sky, 1.0); S.cycles.max_bounces = 3; S.cycles.diffuse_bounces = 1; S.cycles.glossy_bounces = 2; S.cycles.use_denoising = True; S.cycles.sample_clamp_direct = 12
    cd = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', cd); S.collection.objects.link(cam); S.camera = cam; cd.type = 'PANO'; cd.panorama_type = 'EQUIRECTANGULAR'; cam.location = P(0, UP + 1.6, 0); cam.rotation_euler = (math.pi / 2, 0, 0); cd.clip_end = 5000
    v0, v1 = 26, -52; cd.latitude_min, cd.latitude_max = math.radians(v1), math.radians(v0)  # app: CITY, the part of the view that is painted
    w = 2048 if DRAFT else 6144; S.render.resolution_x, S.render.resolution_y = w, round(w * (v0 - v1) / 360); S.cycles.samples = 12 if DRAFT else 14; S.render.film_transparent = True; S.view_layers[0].use_pass_z = True; S.render.image_settings.file_format = 'OPEN_EXR_MULTILAYER' if False else 'OPEN_EXR'; S.render.filepath = f'{TMP}/city.exr'
    # Distance is written into a second picture, so that haze can be added afterwards.
    bpy.ops.render.render(write_still=True); print('city drawn')
    ov = bpy.data.materials.new('z'); ov.use_nodes = True; tt = ov.node_tree; tt.nodes.clear(); cdn = tt.nodes.new('ShaderNodeCameraData'); em = tt.nodes.new('ShaderNodeEmission'); tt.links.new(cdn.outputs['View Distance'], em.inputs[1]); tt.links.new(em.outputs[0], tt.nodes.new('ShaderNodeOutputMaterial').inputs[0]); S.view_layers[0].material_override = ov; S.cycles.samples = 4; S.cycles.use_denoising = False; S.cycles.max_bounces = 0; S.cycles.sample_clamp_direct = 0; S.render.filepath = f'{TMP}/city-far.exr'; bpy.ops.render.render(write_still=True)
if do('city') or do('haze'):
    def exr(p):
        im = bpy.data.images.load(p); w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); return a.reshape(h, w, 4)[::-1].copy()
    v0, v1 = 26, -52; city, far = exr(f'{TMP}/city.exr'), exr(f'{TMP}/city-far.exr'); h, w = city.shape[:2]; a = city[..., 3:]; dist = far[..., :1] / np.maximum(far[..., 3:], 1e-3)
    y = (90 - (v0 - (np.arange(h) + .5) / h * (v0 - v1))) / 180 * HH; x = (np.arange(w) + .5) / w * WW; back = cv2.remap(sky, np.tile(x.astype(np.float32), (h, 1)), np.tile(y.astype(np.float32)[:, None], (1, w)), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    line = sky[int(HH * .478):int(HH * .488)].mean(0, keepdims=True); line = cv2.GaussianBlur(np.hstack([line] * 3), (0, 0), 160, sigmaY=.1)[:, WW:2 * WW]; line = cv2.resize(line, (w, 1)); k = np.exp(-(dist / 800) ** 1.2); lit = city[..., :3] * k + line * .80 * (1 - k) * a + back * (1 - a)
    q = cv2.resize(lit, None, fx=.25, fy=.25, interpolation=cv2.INTER_AREA); hot = np.maximum(q - .9, 0); glow = cv2.GaussianBlur(hot, (0, 0), 1.6) * .35 + cv2.GaussianBlur(hot, (0, 0), 9) * .35; lit += cv2.resize(glow, (w, h))
    lo = int(h * .60); save(lit[:lo, :], f'{OUT}/city.webp', 4.0, 82); print('city keeps', v0, 'to', v0 - (v0 - v1) * lo / h, 'degrees')  # app: CITY
    whole = sky.copy(); r0, r1 = int((90 - v0) / 180 * HH), int((90 - v1) / 180 * HH); whole[r0:r1] = cv2.resize(lit, (WW, r1 - r0), interpolation=cv2.INTER_AREA); whole[r1:] = np.array([.05, .04, .035]); np.save(f'{TMP}/cafe-all.npy', whole.astype(np.float16)); save(cv2.resize(whole[:, :], (2048, 1024), interpolation=cv2.INTER_AREA), f'{OUT}/sky.webp', 4.0, 88)
    cv2.imwrite(f'{TMP}/city.jpg', (np.clip(cv2.resize(lit[..., ::-1] * 1.4, (2000, int(2000 * h / w)), interpolation=cv2.INTER_AREA), 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)); cv2.imwrite(f'{TMP}/city-crop.jpg', (np.clip(lit[int(h * .1):int(h * .1) + 900, w // 2 - 700:w // 2 + 700, ::-1] * 1.4, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8))

if not do('terrace'): sys.exit()
# ---- the terrace: deck, railing, bar, tables, plants and strings of bulbs ----
S = reset(); X, Z0, Z1 = 5.2, -4.1, 5.4  # app: EDGE
mat('deckside', (.10, .06, .035), (.17, .105, .06), (3, 3, 30), 7, .7, bump=.004); mat('metal', (.022, .023, .025), (.034, .036, .038), (5, 5, 5), 4, .45, .6); mat('teak', (.21, .115, .055), (.36, .215, .115), (2.2, 40, 40), 7, .55, bump=.003); mat('teak2', (.20, .11, .052), (.34, .20, .105), (40, 40, 2.2), 7, .55, bump=.003)
mat('plaster', (.36, .31, .255), (.47, .42, .35), (2, 2, 2), 12, .95, bump=.01); mat('clay', (.24, .105, .055), (.37, .18, .10), (6, 6, 6), 9, .85, bump=.005); mat('box', (.085, .09, .092), (.14, .145, .145), (4, 4, 4), 9, .8, bump=.004); mat('soil', (.02, .014, .010), (.05, .036, .026), (30, 30, 30), 6, 1, bump=.02)
mat('linen', (.44, .41, .36), (.54, .505, .45), (70, 70, 70), 3, 1, bump=.002); mat('ochre', (.36, .17, .035), (.46, .235, .06), (70, 70, 70), 3, 1, bump=.002); mat('teal', (.035, .115, .125), (.055, .155, .165), (70, 70, 70), 3, 1, bump=.002); mat('marble', (.42, .41, .39), (.66, .65, .63), (5, 5, 5), 14, .28, warp=2.0, mid=(.35, .55)); mat('china', (.66, .64, .60), (.70, .68, .64), (5, 5, 5), 2, .2); mat('coffee', (.035, .014, .006), (.12, .055, .022), (60, 60, 60), 4, .25); mat('steel', (.45, .45, .46), (.55, .55, .56), (6, 6, 6), 3, .28, 1.); mat('brass', (.38, .24, .09), (.50, .33, .14), (5, 5, 5), 4, .3, 1.); mat('bark', (.12, .095, .075), (.27, .225, .185), (14, 14, 5), 9, .95, bump=.012); mat('awning', (.36, .335, .29), (.42, .395, .345), (50, 50, 50), 3, 1); mat('awning2', (.05, .105, .10), (.065, .13, .122), (50, 50, 50), 3, 1); mat('wax', (.62, .54, .42), (.68, .60, .48), (5, 5, 5), 2, .6)
for i, c in enumerate([(.03, .07, .03), (.12, .05, .01), (.30, .25, .15), (.10, .015, .015), (.02, .05, .07), (.35, .33, .28)]): mat(f'bottle{i}', c, tuple(q * 1.3 for q in c), (9, 9, 9), 2, .15)
bulbs, candles, leaves = [], [], []
# Railing: posts and a slim rail, with glass drawn by the app
def rail(a, b, n):
    for i in range(n + 1): x, z = a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n; box('metal', x, 0, z, .045, 1.05, .045)
    lx, lz = abs(b[0] - a[0]), abs(b[1] - a[1]); box('metal', (a[0] + b[0]) / 2, 1.05, (a[1] + b[1]) / 2, max(lx, .02) + .05, .035, max(lz, .02) + .05, .006, 2); box('metal', (a[0] + b[0]) / 2, .06, (a[1] + b[1]) / 2, max(lx, .03), .03, max(lz, .03))
rail((-X, Z0), (X, Z0), 7); rail((-X, Z0), (-X, 3.4), 5); rail((X, Z0), (X, 3.4), 5)
for a in ((0, -.32, Z0 - .12, 2 * X + .5, .32, .25), (0, -.32, Z1 + .1, 2 * X + .5, .32, .25), (-X - .12, -.32, (Z0 + Z1) / 2, .25, .32, Z1 - Z0 + .4), (X + .12, -.32, (Z0 + Z1) / 2, .25, .32, Z1 - Z0 + .4)): box('plaster', a[0], a[1], a[2], a[3], a[4] + .035, a[5], .01, 2)
# Her bench stands where the sofa stands at home: seat top 0.44, front edge at z = -1.9 (app: the same SEAT)
for i in range(6): box('teak', 0, .30, -1.955 - i * .098, 2.3, .032, .088, .004, 2)
for sx in (-1.08, 0, 1.08): box('teak2', sx, 0, -1.97, .06, .30, .06, .004, 2); box('teak2', sx, 0, -2.52, .06, .86, .06, .004, 2, tilt=0); box('teak2', sx, .25, -2.24, .05, .05, .56, .004)
for i in range(4): box('teak', 0, .50 + i * .098, -2.50, 2.3, .078, .024, .004, 2)
for sx in (-1.12, 1.12): box('teak2', sx, .56, -2.2, .07, .035, .62, .006, 2); box('teak2', sx, .3, -1.95, .055, .27, .055, .004)
for sx in (-1, 1): cushion('linen', sx * .53, .335, -2.19, 1.03, .11, .56, puff=.06)
cushion('ochre', -.80, .44, -2.38, .42, .38, .13, 18); cushion('teal', .82, .44, -2.38, .40, .36, .13, -20); cushion('linen', .50, .44, -2.40, .36, .32, .12, 8)
def cup(x, y, z, turn=0):
    cyl('china', x, y, z, .055, .008, 32, .072); cyl('china', x, y + .008, z, .024, .05, 32, .040); cyl('coffee', x, y + .053, z, .036, .003, 28); a = math.radians(turn); tube('china', [(x + math.cos(a) * (.037 + .018 * math.sin(t)), y + .035 + .016 * math.cos(t), z + math.sin(a) * (.037 + .018 * math.sin(t))) for t in np.linspace(0, math.pi, 9)], .0035, 6); box('steel', x + .05 * math.cos(a + 1.8), y + .009, z + .05 * math.sin(a + 1.8), .012, .003, .09, 0, 1, 40)
def candle(x, y, z): cyl('bottle5', x, y, z, .034, .004, 24); cyl('wax', x, y + .004, z, .026, .045, 24); [cyl('brass', x + .037 * math.cos(a), y, z + .037 * math.sin(a), .0022, .085, 6) for a in np.linspace(0, 6.283, 7)[:6]]; tube('brass', [(x + .037 * math.cos(a), y + .085, z + .037 * math.sin(a)) for a in np.linspace(0, 6.283, 20)], .003, 6, caps=False); candles.append([round(x, 3), round(y + .052, 3), round(z, 3)]); lamp(x, y + .10, z, .012, (1, .50, .18), 1.8)
def table(x, z, r_=.34, y=.72): cyl('metal', x, 0, z, .21, .018, 36); cyl('metal', x, .018, z, .022, y - .04, 14); cyl('marble', x, y - .025, z, r_, .025, 48); tube('brass', [(x + r_ * math.cos(a), y - .0125, z + r_ * math.sin(a)) for a in np.linspace(0, 6.283, 49)], .006, 6, caps=False)
def chair(x, z, turn):
    A = (x, z); at_ = lambda a, b: turned(a, b, A, turn)
    for sx in (-1, 1):
        f0, f1, b0, b1 = at_(sx * .19, .20), at_(sx * .17, .17), at_(sx * .20, -.24), at_(sx * .17, -.18); tube('metal', [(f0[0], 0, f0[1]), (f1[0], .44, f1[1])], .011, 8); c1 = at_(sx * .17, -.20); c2 = at_(sx * .15, -.25); tube('metal', [(b0[0], 0, b0[1]), (b1[0], .44, b1[1]), (c1[0], .62, c1[1]), (c2[0], .80, c2[1])], .011, 8)
    for i in range(6): q = at_(0, .17 - i * .068); box('teak', q[0], .445, q[1], .40, .016, .056, .003, 2, turn)
    for y in (.60, .68, .76): q = at_(0, -.205 - (y - .6) * .2); box('teak', q[0], y, q[1], .34, .055, .012, .003, 2, turn)
    pts = [at_(.18 * math.cos(a), .0 + .18 * math.sin(a)) for a in np.linspace(0, 6.283, 20)]; tube('metal', [(p[0], .43, p[1]) for p in pts], .008, 6, caps=False)
table(1.62, -2.12, .27, .55); cup(1.52, .55, -2.03, 200); cup(1.74, .55, -2.18, 20); candle(1.63, .55, -2.28)  # app: BLOCKS for all of these
for x, z, t0 in ((-3.35, -1.1, 25), (3.55, 1.2, -30), (-3.3, 2.3, 60)):
    table(x, z); candle(x + .05, .72, z - .04); a = math.radians(t0)
    for s_ in (0, 180): b = math.radians(t0 + s_); chair(x - math.sin(b) * .62, z - math.cos(b) * .62, t0 + s_)
cup(-3.50, .72, -1.02, 90); cup(3.68, .72, 1.32, 250); cyl('china', 3.42, .72, 1.05, .05, .01, 32, .085)
# A wicker chair turned to the bench, for company
A, T = (2.72, -.72), -62
cushion('linen', *(lambda q: (q[0], .33, q[1]))(turned(0, .02, A, T)), .54, .11, .54, T); box('teak', *(lambda q: (q[0], .27, q[1]))(turned(0, 0, A, T)), .62, .05, .60, .01, 2, T)
for k in range(15): a = math.pi * (-.10 + 1.2 * k / 14); q = turned(.33 * math.cos(a), -.05 - .30 * math.sin(a), A, T); q2 = turned(.38 * math.cos(a), -.07 - .38 * math.sin(a), A, T); tube('teak2', [(q[0], .28, q[1]), (q2[0], .60 + .24 * max(0, math.sin(a)), q2[1])], .008, 6)
tube('teak2', [(*(lambda q: (q[0], .60 + .24 * max(0, math.sin(a)), q[1]))(turned(.38 * math.cos(a), -.07 - .38 * math.sin(a), A, T)),) for a in np.linspace(-.1 * math.pi, 1.1 * math.pi, 26)], .017, 8); [tube('teak2', [(*(lambda q: (q[0], .28, q[1]))(turned(sx * .25, sz * .25, A, T)),), (*(lambda q: (q[0], 0, q[1]))(turned(sx * .29, sz * .29, A, T)),)], .016, 8) for sx in (-1, 1) for sz in (-1, 1)]
# Planters along the railing, and olive trees in pots
def planter(x, z, w, d, h=.42): box('box', x, 0, z, w, h, .03 if d < .03 else d, .012, 2); box('soil', x, h - .005, z, w - .06, .012, d - .06, 0)
def shrub(x, y, z, s, kind=0): leaves.append([round(float(v_), 3) for v_ in (x, y, z, s, rnd.uniform(0, 6.28), rnd.uniform(.8, 1.2))] + [kind])
for x, w in ((-3.75, 2.3), (3.75, 2.3), (0, 2.6)):
    planter(x, Z0 + .32, w, .36)
    for i in range(int(w / .17)): q = x - w / 2 + .12 + i * .17; shrub(q, .50 + rnd.uniform(0, .10), Z0 + .32 + rnd.uniform(-.07, .07), rnd.uniform(.75, 1.15), 1 if x else 0)
for x in (-X + .32, X - .32):
    planter(x, 1.0 if x > 0 else -2.0, .36, 1.7); zc = 1.0 if x > 0 else -2.0
    for i in range(10): shrub(x + rnd.uniform(-.07, .07), .50 + rnd.uniform(0, .12), zc - .75 + i * .165, rnd.uniform(.8, 1.2), 0)
TREES = [(-4.45, -3.15, 2.5, 3), (4.45, -3.1, 2.75, 4), (-4.5, 3.9, 2.6, 5), (4.55, 3.0, 2.4, 6)]
for x, z, h, sd in TREES:
    q = random.Random(sd); cyl('clay', x, 0, z, .20, .44, 40, .27); tube('clay', [(x + .275 * math.cos(a), .43, z + .275 * math.sin(a)) for a in np.linspace(0, 6.283, 40)], .024, 8, caps=False); cyl('soil', x, .40, z, .24, .01, 32)
    trunk = [(x + .07 * math.sin(i * .9 + sd), .40 + i * h * .058, z + .06 * math.cos(i * .8 + sd)) for i in range(9)]; tube('bark', trunk, [.045 - .002 * i for i in range(9)], 12, lambda i, a: 1 + .12 * math.sin(a * 3 + i)); top = trunk[-1]
    for b in range(9):
        a = b * 2.4 + q.uniform(-.3, .3); l = q.uniform(.45, .85); up = q.uniform(.35, 1.0); p = [(top[0] + math.cos(a) * l * t, top[1] - .12 + up * t * (1.15 - .3 * t), top[2] + math.sin(a) * l * t) for t in np.linspace(0, 1, 6)]; tube('bark', p, [.022, .018, .014, .010, .007, .004], 7)
        for t in (.45, .7, .88, 1.0): k = min(5, int(t * 5)); shrub(p[k][0] + q.uniform(-.1, .1), p[k][1] + q.uniform(-.02, .14), p[k][2] + q.uniform(-.1, .1), q.uniform(1.0, 1.45), 2)
# The bar at the back, under an awning
box('plaster', 0, 0, Z1 + .02, 2 * X, 3.0, .22, .01); box('teak', -1.0, 0, 4.35, 4.0, 1.02, .06, .004); box('marble', -1.0, 1.02, 4.45, 4.2, .045, .62, .008, 2); [box('metal', -2.95 + i * .26, .02, 4.312, .008, .98, .012, 0) for i in range(16)]; box('teak', 1.02, 0, 4.8, .06, 1.02, .9); box('teak', -3.02, 0, 4.8, .06, 1.02, .9)
for y in (1.45, 1.85, 2.25):
    box('teak', -1.0, y, 5.16, 3.8, .035, .24, .004); x = -2.8
    while x < .8: r_ = rnd.uniform(.028, .042); hh = rnd.uniform(.17, .29); m = f'bottle{rnd.randrange(6)}'; cyl(m, x, y + .035, 5.16, r_, hh * .66, 18); cyl(m, x, y + .035 + hh * .66, 5.16, r_, hh * .12, 18, .013); cyl(m, x, y + .035 + hh * .78, 5.16, .013, hh * .22, 12); x += rnd.uniform(.09, .17)
box('steel', -2.1, 1.065, 4.55, .66, .40, .42, .02, 3); box('metal', -2.1, 1.09, 4.33, .60, .03, .12); [cyl('steel', -2.28 + i * .18, 1.28, 4.31, .028, .05, 20) for i in range(3)]; [tube('metal', [(-2.28 + i * .18, 1.29, 4.31), (-2.28 + i * .18, 1.27, 4.16)], .010, 8) for i in range(3)]; [cyl('china', -2.35 + (i % 4) * .12, 1.465 + .05 * (i // 4), 4.55, .028, .05, 20, .04) for i in range(8)]
cyl('china', -.4, 1.065, 4.42, .05, .02, 28, .15); [ball('ochre', -.4 + .06 * math.cos(i * 1.6), 1.11, 4.42 + .06 * math.sin(i * 1.6), .036, .8, 16) for i in range(5)]; candle(.35, 1.065, 4.36); cup(-1.1, 1.065, 4.36, 30)
box('metal', 3.1, 0, Z1 - .10, 1.06, 2.2, .06, .006); box('awning2', 3.1, .06, Z1 - .14, .92, 2.08, .04, .006); box('brass', 3.44, 1.0, Z1 - .19, .02, .26, .03)
o = grid('awning', lambda u, w: (-3.3 + 4.7 * u, 2.86 - .62 * w - .06 * math.sin(w * math.pi), Z1 - .1 - 1.55 * w), 48, 8); o.data.materials.append(MATS['awning2'][0])
for i, p in enumerate(o.data.polygons): p.material_index = (i % 48 // 4) % 2
for sx in (-3.28, 1.38): tube('metal', [(sx, 2.80, Z1 - .1), (sx, 2.22, Z1 - 1.63)], .014, 8)
tube('metal', [(-3.3, 2.22, Z1 - 1.64), (1.4, 2.22, Z1 - 1.64)], .016, 8); lamp(-1.9, 2.1, 4.75, .06, (1, .62, .32), 14); lamp(.0, 2.1, 4.75, .06, (1, .62, .32), 14)
# Strings of bulbs between four posts
POST = [(-4.9, -3.75), (4.9, -3.75), (-4.9, 1.0), (4.9, 1.0), (-4.9, 5.0), (4.9, 5.0)]
for x, z in POST: cyl('metal', x, 0, z, .028, 3.05, 14)
def string(a, b, sag):
    n = 40; L = math.dist(a, b); pts = [(a[0] + (b[0] - a[0]) * t, 3.02 - sag * 4 * t * (1 - t), a[1] + (b[1] - a[1]) * t) for t in np.linspace(0, 1, n + 1)]; tube('metal', pts, .0045, 5)
    for k in range(1, int(L / .62)): t = k * .62 / L; x, y, z = a[0] + (b[0] - a[0]) * t, 3.02 - sag * 4 * t * (1 - t), a[1] + (b[1] - a[1]) * t; cyl('metal', x, y - .065, z, .015, .06, 12); bulbs.append([round(x, 3), round(y - .10, 3), round(z, 3)]); lamp(x, y - .10, z, .03, (1, .58, .26), 6.5)
for a, b in ((0, 3), (1, 2), (2, 5), (3, 4)): string(POST[a], POST[b], .34)
string(POST[0], POST[1], .30); string(POST[2], POST[3], .30)
things = join(PARTS)
# The deck: boards running toward the railing, painted here so that her feet meet it exactly. It takes the baked light in a picture of its own.
def deck(n=2048):
    q = np.random.default_rng(6); W_, D_ = 2 * X, Z1 - Z0; y, x = np.mgrid[0:n, 0:n].astype(np.float32); x = -X + (x + .5) / n * W_; z = Z0 + (y + .5) / n * D_; row = np.floor(x / .14).astype(int) + 50; sh = q.random(120)[row] * 2.2; col = np.floor((z + sh) / 2.2).astype(int) + 4; tone = q.random((120, 20))[row, col]
    nz = lambda h, w: cv2.resize(q.random((h, w)).astype(np.float32), (n, n), interpolation=cv2.INTER_CUBIC); grain = nz(36, 1500) * .5 + nz(110, 2048) * .5; worn = nz(14, 14) * .6 + nz(60, 60) * .4
    a, b = np.array([.155, .098, .058]), np.array([.235, .195, .155]); m = np.clip(worn * 1.2 - .1 + (tone - .5) * .5, 0, 1)[..., None]; f = (a * (1 - m) + b * m) * (.68 + .42 * tone + (grain - .5) * .55)[..., None]
    gx, gz = np.abs(x / .14 - np.round(x / .14)) * .14, np.abs((z + sh) / 2.2 - np.round((z + sh) / 2.2)) * 2.2; f *= (1 - .88 * np.clip(1 - gx / .0045, 0, 1))[..., None] * (1 - .8 * (gz < .003))[..., None]; return np.clip(f, 0, 1).astype(np.float32)
DECK = deck(); me = bpy.data.meshes.new('floor'); me.from_pydata([P(-X, 0, Z1), P(X, 0, Z1), P(X, 0, Z0), P(-X, 0, Z0)], [], [(0, 1, 2, 3)]); me.uv_layers.new().data.foreach_set('uv', [0, 0, 1, 0, 1, 1, 0, 1]); fl = bpy.data.objects.new('floor', me); S.collection.objects.link(fl); mat('deck', (.16, .115, .08)); me.materials.append(MATS['deck'][0])
world(np.load(f'{TMP}/cafe-all.npy'), 1.0)
if '--look' in sys.argv: look(TMP, 'cafe-look', [((0, 1.6, 2.6), (0, 1.1, -3)), ((-1, 1.7, -3.4), (0, 1.1, 4))], 24, fov=75)
size = 1024 if DRAFT else 2048; spp = 16 if DRAFT else 64
save(bake(things, 'colour', size, 2), f'{OUT}/things.webp', 1.0, 86); save(bake(things, 'normal', size, 2), f'{OUT}/things-normal.webp', None, 84); save(calm(bake(things, 'light', 1024, spp)), f'{OUT}/things-light.webp', 4.0, 88); save(calm(bake(fl, 'light', 512, spp * 2)), f'{OUT}/deck-light.webp', 4.0, 90); save(DECK, f'{OUT}/deck.webp', 1.0, 88)
json.dump({'things': shape(things), 'bulbs': bulbs, 'candles': candles, 'leaves': leaves}, open(f'{OUT}/cafe.json', 'w'), separators=(',', ':')); print('cafe.json', os.path.getsize(f'{OUT}/cafe.json') // 1024, 'KB', len(bulbs), 'bulbs', len(leaves), 'tufts')
