# Renders the city outside Mira's window as two panoramas: a far one with sky, and a near one with see-through gaps.
#   pip install bpy numpy pillow
#   python room/city.py /tmp/room
import bpy, math, random, sys, os
import numpy as np
from PIL import Image

OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True); W = int(sys.argv[2]) if len(sys.argv) > 2 else 4096
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene; rnd = random.Random(20); nr = np.random.default_rng(20)

def sign(i):
    """An invented sign: blocky strokes that belong to no real alphabet or brand."""
    w, h = (64, 256) if i % 2 else (256, 96)
    a = np.zeros((h, w, 4), np.float32); a[..., 3] = 1
    col = [(1, .12, .42), (.1, .85, 1), (1, .5, .12), (.95, .2, .12), (.55, .95, .85), (1, .75, .4)][i % 6]
    a[..., :3] = np.array(col) * .06
    n = 4 if i % 2 else 5; cell = 64 if i % 2 else 50
    for k in range(n):
        x0, y0 = (8, 8 + k * 62) if i % 2 else (6 + k * cell, 20)
        for _ in range(5):
            x, y, l, t = x0 + nr.integers(0, 28), y0 + nr.integers(0, 40), nr.integers(16, 40), 5
            if nr.random() < .5: a[y:min(y + t, y0 + 48), x:min(x + l, x0 + 46), :3] = col
            else: a[y:min(y + l, y0 + 48), x:x + t, :3] = col
    im = bpy.data.images.new(f'sign{i}', w, h); im.pixels.foreach_set(a[::-1].ravel()); im.pack(); return im

def nodes(m): m.use_nodes = True; t = m.node_tree; t.nodes.clear(); return t
def add(t, kind, **kw):
    n = t.nodes.new(kind)
    for k, v in kw.items(): setattr(n, k, v)
    return n
def math_(t, op, a, b=None):
    n = add(t, 'ShaderNodeMath', operation=op)
    for i, v in enumerate((a, b)):
        if v is None: continue
        if hasattr(v, 'links'): t.links.new(v, n.inputs[i])
        else: n.inputs[i].default_value = v
    return n.outputs[0]

def haze(t, colour, reach):
    """Mixes a colour into the haze by distance, with a brighter haze low down where the streets glow."""
    cam = add(t, 'ShaderNodeCameraData'); geo = add(t, 'ShaderNodeNewGeometry'); xyz = add(t, 'ShaderNodeSeparateXYZ')
    t.links.new(geo.outputs['Position'], xyz.inputs[0])
    f = math_(t, 'SUBTRACT', 1, math_(t, 'EXPONENT', math_(t, 'DIVIDE', cam.outputs['View Distance'], -reach)))
    up = math_(t, 'MINIMUM', math_(t, 'MAXIMUM', math_(t, 'DIVIDE', math_(t, 'ADD', xyz.outputs['Z'], 90), 230), 0), 1)
    ramp = add(t, 'ShaderNodeValToRGB'); e = ramp.color_ramp.elements
    e[0].color = (.20, .085, .055, 1); e[1].color = (.012, .032, .046, 1); m = e.new(.38); m.color = (.035, .075, .092, 1)
    t.links.new(up, ramp.inputs[0])
    mix = add(t, 'ShaderNodeMix', data_type='RGBA'); t.links.new(f, mix.inputs['Factor']); t.links.new(colour, mix.inputs['A']); t.links.new(ramp.outputs[0], mix.inputs['B'])
    em = add(t, 'ShaderNodeEmission'); t.links.new(mix.outputs['Result'], em.inputs[0]); out = add(t, 'ShaderNodeOutputMaterial'); t.links.new(em.outputs[0], out.inputs[0])

def tower_mat(i):
    m = bpy.data.materials.new(f'tower{i}'); t = nodes(m)
    uv = add(t, 'ShaderNodeUVMap'); sep = add(t, 'ShaderNodeSeparateXYZ'); t.links.new(uv.outputs[0], sep.inputs[0])
    cw, ch = [(1.7, 3.3), (3.2, 3.1), (1.2, 3.6), (5.5, 3.4)][i % 4]
    x, y = math_(t, 'DIVIDE', sep.outputs[0], cw), math_(t, 'DIVIDE', sep.outputs[1], ch)
    cell = add(t, 'ShaderNodeCombineXYZ'); t.links.new(math_(t, 'FLOOR', x), cell.inputs[0]); t.links.new(math_(t, 'FLOOR', y), cell.inputs[1])
    noise = add(t, 'ShaderNodeTexWhiteNoise'); t.links.new(cell.outputs[0], noise.inputs[0])
    big = add(t, 'ShaderNodeTexNoise'); big.inputs['Scale'].default_value = .13; t.links.new(cell.outputs[0], big.inputs[0])
    lit = math_(t, 'LESS_THAN', noise.outputs[0], math_(t, 'MULTIPLY', math_(t, 'POWER', big.outputs[0], 2.2), [1.0, .75, 1.2, .8][i % 4]))
    fx, fy = math_(t, 'FRACT', x), math_(t, 'FRACT', y)
    inside = math_(t, 'MULTIPLY', math_(t, 'LESS_THAN', math_(t, 'ABSOLUTE', math_(t, 'SUBTRACT', fx, .5)), .36), math_(t, 'LESS_THAN', math_(t, 'ABSOLUTE', math_(t, 'SUBTRACT', fy, .5)), .25))
    ramp = add(t, 'ShaderNodeValToRGB'); e = ramp.color_ramp.elements; ramp.color_ramp.interpolation = 'CONSTANT'
    e[0].color = (1, .46, .16, 1); e[1].position = .5; e[1].color = (.95, .68, .4, 1)
    for p, c in ((.7, (.5, .85, .95, 1)), (.88, (.2, .75, .85, 1)), (.96, (1, .15, .4, 1))): e.new(p).color = c
    sepc = add(t, 'ShaderNodeSeparateColor'); t.links.new(noise.outputs[1], sepc.inputs[0]); t.links.new(sepc.outputs[1], ramp.inputs[0])
    power = math_(t, 'MULTIPLY', math_(t, 'MULTIPLY', lit, inside), math_(t, 'MULTIPLY', math_(t, 'POWER', sepc.outputs[2], 2), 1.5))
    sc = add(t, 'ShaderNodeVectorMath', operation='SCALE'); t.links.new(ramp.outputs[0], sc.inputs[0]); t.links.new(power, sc.inputs['Scale'])
    ad = add(t, 'ShaderNodeVectorMath', operation='ADD'); t.links.new(sc.outputs[0], ad.inputs[0]); ad.inputs[1].default_value = (.004, .007, .009)
    haze(t, ad.outputs[0], 210); return m
MATS = [tower_mat(i) for i in range(4)]
def glow_mat(name, colour, power, image=None):
    m = bpy.data.materials.new(name); t = nodes(m)
    if image: src = add(t, 'ShaderNodeTexImage', image=image).outputs[0]
    else: r = add(t, 'ShaderNodeRGB'); r.outputs[0].default_value = (*colour, 1); src = r.outputs[0]
    sc = add(t, 'ShaderNodeVectorMath', operation='SCALE'); t.links.new(src, sc.inputs[0]); sc.inputs['Scale'].default_value = power
    haze(t, sc.outputs[0], 420); return m
SIGNS = [glow_mat(f's{i}', None, 2.6, sign(i)) for i in range(12)]
EDGE = [glow_mat('e0', (1, .1, .35), 2.2), glow_mat('e1', (.1, .8, 1), 1.8), glow_mat('e2', (1, .4, .1), 2.2)]; RED = glow_mat('red', (1, .05, .03), 3)

def quad_mesh(name, mats):
    return dict(name=name, v=[], f=[], uv=[], mi=[], mats=mats)
def quad(M, p, uv, mi):
    n = len(M['v']); M['v'] += p; M['f'].append((n, n + 1, n + 2, n + 3)); M['uv'] += uv; M['mi'].append(mi)
def box(M, x, y, z0, z1, w, d, mi, rot=0, off=0):
    c, s = math.cos(rot), math.sin(rot); P = lambda a, b, z: (x + a * c - b * s, y + a * s + b * c, z); u = off
    for (a0, b0, a1, b1) in ((-w/2, -d/2, w/2, -d/2), (w/2, -d/2, w/2, d/2), (w/2, d/2, -w/2, d/2), (-w/2, d/2, -w/2, -d/2)):
        l = math.hypot(a1 - a0, b1 - b0); quad(M, [P(a0, b0, z0), P(a1, b1, z0), P(a1, b1, z1), P(a0, b0, z1)], [(u, z0 + off), (u + l, z0 + off), (u + l, z1 + off), (u, z1 + off)], mi); u += l + 7
    quad(M, [P(-w/2, -d/2, z1), P(w/2, -d/2, z1), P(w/2, d/2, z1), P(-w/2, d/2, z1)], [(.01, .01)] * 4, mi)
def build(M):
    me = bpy.data.meshes.new(M['name']); me.from_pydata(M['v'], [], M['f']); l = me.uv_layers.new(); l.data.foreach_set('uv', np.array(M['uv'], np.float32).ravel())
    for m in M['mats']: me.materials.append(m)
    me.polygons.foreach_set('material_index', M['mi']); o = bpy.data.objects.new(M['name'], me); S.collection.objects.link(o); return o

def city(name, r0, r1, n, hmin, hmax, wmin, wmax, signs):
    M = quad_mesh(name, MATS + SIGNS + EDGE + [RED]); done = []
    for _ in range(n * 6):
        if len(done) >= n: break
        a = rnd.uniform(-math.radians(97), math.radians(97)); r = r0 + (r1 - r0) * rnd.random() ** .7; x, y = r * math.sin(a), r * math.cos(a)
        w, d = rnd.uniform(wmin, wmax), rnd.uniform(wmin, wmax)
        if y - d < 9 or any(math.hypot(x - p, y - q) < (w + s) * .62 for p, q, s in done): continue
        done.append((x, y, w)); top = rnd.uniform(hmin, hmax); mi = rnd.randrange(4); off = rnd.uniform(0, 900); rot = rnd.choice((0, 0, .25, -.3, .6))
        box(M, x, y, -160, top, w, d, mi, rot, off); z = top
        for _ in range(rnd.randrange(3)):  # stepped tops
            h = rnd.uniform(5, 22); w *= rnd.uniform(.5, .8); d *= rnd.uniform(.5, .8); box(M, x, y, z, z + h, w, d, mi, rot, off); z += h
        if rnd.random() < .6: box(M, x, y, z, z + rnd.uniform(8, 26), .5, .5, 0, 0, .01); box(M, x, y, z + 7, z + 7.8, .9, .9, len(M['mats']) - 1)
        # signs face the apartment
        face = math.atan2(-x, -y); fx, fy = math.sin(face), math.cos(face); w0 = done[-1][2]
        if rnd.random() < signs:
            i = rnd.randrange(12); sw, sh = (rnd.uniform(2.5, 5), 0) if i % 2 else (rnd.uniform(8, 15), 0); sh = sw * 4 if i % 2 else sw * .375
            k = r / 60; sw *= max(.7, k ** .5); sh *= max(.7, k ** .5); cz = rnd.uniform(-45, min(top - sh, 45)); cx, cy = x + fx * w0 * .74, y + fy * w0 * .74; tx, ty = -fy, fx
            quad(M, [(cx - tx * sw/2 * s, cy - ty * sw/2 * s, cz + v) for s, v in ((-1, 0), (1, 0), (1, sh), (-1, sh))][::1], [(1, 0), (0, 0), (0, 1), (1, 1)], 4 + i)
        elif rnd.random() < .3:
            box(M, x + fx * w0 * .7, y + fy * w0 * .7, -60, top, .45, .45, 16 + rnd.randrange(3))
    return build(M)
far = city('far', 95, 620, 420, -45, 165, 16, 46, .5); near = city('near', 34, 90, 17, -48, 62, 9, 17, .9)

w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; t = w.node_tree; bg = t.nodes['Background']
co = add(t, 'ShaderNodeTexCoord'); sx = add(t, 'ShaderNodeSeparateXYZ'); t.links.new(co.outputs['Generated'], sx.inputs[0]); ramp = add(t, 'ShaderNodeValToRGB'); e = ramp.color_ramp.elements
e[0].color = (.20, .085, .055, 1); e[1].color = (.008, .02, .032, 1); e.new(.46).color = (.035, .075, .092, 1); e.new(.62).color = (.018, .042, .056, 1)
t.links.new(math_(t, 'ADD', math_(t, 'MULTIPLY', sx.outputs[2], .75), .42), ramp.inputs[0]); t.links.new(ramp.outputs[0], bg.inputs[0])

cd = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', cd); S.collection.objects.link(cam); S.camera = cam; cam.rotation_euler = (math.pi / 2, 0, 0); cd.type = 'PANO'
c = cd if hasattr(cd, 'panorama_type') else cd.cycles
c.panorama_type = 'EQUIRECTANGULAR'; c.longitude_min, c.longitude_max, c.latitude_min, c.latitude_max = [math.radians(v) for v in (-90, 90, -45, 45)]
cd.clip_end = 5000
S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = 24; S.cycles.use_denoising = False; S.cycles.max_bounces = 0
S.render.resolution_x, S.render.resolution_y = W, W // 2; S.view_settings.view_transform = 'Standard'; S.render.image_settings.file_format = 'PNG'
for n, show, hide in (('far', far, near), ('near', near, far)):
    show.hide_render = False; hide.hide_render = True; S.render.film_transparent = n == 'near'; S.render.image_settings.color_mode = 'RGBA' if n == 'near' else 'RGB'
    S.render.filepath = f'{OUT}/city-{n}.png'; bpy.ops.render.render(write_still=True)
