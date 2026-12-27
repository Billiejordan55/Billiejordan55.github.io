# Grows Mira's hair on any head: swept back into a loose coiled knot, with a wispy fringe and long wavy strands beside the face.
#   from hair import grow, grow_long
#   hair = grow(head_mesh_object, marks, weight_to='Head')              tied up in a knot
#   hair = grow_long(head_mesh_object, [clothes, ...], marks)              long, loose waves that lie over the shoulders
# marks are measured on the head in its rest pose (Blender axes: x to her left, -y the way she faces, z up; metres):
#   top, brow     heights of the top of the skull and of the brows          front, back   y of the forehead and of the back of the skull
#   half_width    half the width of the skull above the ears                centre_x      usually 0
# The result is one mesh: uv.y is 1 at the root and 0 at the tip here (0 and 1 once exported to glTF), uv.x picks one of the eight locks in hair.png.
import bpy, bmesh, math, random
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

MIRA = dict(top=1.7215, brow=1.6300, front=-.0560, back=.1475, half_width=.0720, centre_x=0.0)  # every number below was drawn on this head
lerp = lambda a, b, t: a + (b - a) * t
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(min(1, max(0, (v - a) / (b - a))))

def grow(head, marks=None, weight_to='Head', seed=7):
    m = {**MIRA, **(marks or {})}; rnd = random.Random(seed); U = rnd.uniform
    sx = m['half_width'] / MIRA['half_width']; sy = (m['back'] - m['front']) / (MIRA['back'] - MIRA['front']); sz = (m['top'] - m['brow']) / (MIRA['top'] - MIRA['brow'])
    here = lambda x, y, z: Vector((m['centre_x'] + x * sx, m['front'] + (y - MIRA['front']) * sy, m['brow'] + (z - MIRA['brow']) * sz))  # from Mira's head to this one
    bvh = BVHTree.FromObject(head, bpy.context.evaluated_depsgraph_get()); mid, TIE = here(0, .055, 1.615), here(0, .150, 1.672)
    def skin(d, lift):  # the point above the scalp in direction d from the middle of the head
        d = d.normalized(); h = bvh.ray_cast(mid + d * .3, -d); return (h[0] if h[0] else mid + d * .1) + d * lift
    def face(x, z, lift):  # the point in front of the face at this width and height
        p = here(x, 0, z); h = bvh.ray_cast(Vector((p.x, mid.y - .5, p.z)), Vector((0, 1, 0))); return Vector((p.x, (h[0].y if h[0] and h[0].y < mid.y else here(0, .02, 0).y) - lift, p.z))

    bm = bmesh.new(); uvl = bm.loops.layers.uv.new('UVMap'); col = bm.loops.layers.color.new('Color')
    def strip(pts, width, lock, normal, taper=.3, twist=0, tone=None):
        rows = []; n = len(pts); wide = width > .0075  # fine strands are flat, wide ones are slightly domed
        for i, p in enumerate(pts):
            t = i / (n - 1); d = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized(); nn = normal(p, t) if callable(normal) else normal
            side = Matrix.Rotation(twist * t, 3, d) @ d.cross(nn).normalized(); w = width * (1 - (1 - taper) * t ** 2) / 2; up = side.cross(d) * width * .06
            rows.append([bm.verts.new(q) for q in ((p - side * w, p + up, p + side * w) if wide else (p - side * w, p + side * w))])
        c = tone if tone is not None else .66 + .34 * rnd.random(); warm = 1 + .08 * rnd.random(); flip = rnd.random() < .5
        for i in range(n - 1):
            for k in range(len(rows[0]) - 1):
                f = bm.faces.new([rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]]); f.smooth = True
                for l, (a, b) in zip(f.loops, [(i, k), (i, k + 1), (i + 1, k + 1), (i + 1, k)]):
                    u = b / (len(rows[0]) - 1); u = 1 - u if flip else u; l[uvl].uv = ((lock + .004 + u * .992) / 8, 1 - a / (n - 1)); l[col] = (min(1, c * warm), c * .97, c * .93, 1)
    def curve(P, n):
        r = []
        for i in range(n):
            t = i / (n - 1); Q = list(P)
            while len(Q) > 1: Q = [a.lerp(b, t) for a, b in zip(Q, Q[1:])]
            r.append(Q[0])
        return r
    def bundle(path, radius, count, width, locks, turns=.4, taper=.5, flat=.7, out=None):
        """A lock of hair: strips laid round a path like the fibres of a loose rope. radius(t) gives its thickness."""
        n = len(path); up = (out or (path[0] - mid)).normalized(); frames = []
        for i in range(n):
            d = (path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized(); up = (up - d * up.dot(d)).normalized(); frames.append((d, up, d.cross(up)))
        for j in range(count):
            a0 = 2 * math.pi * (j + U(0, 1)) / count; depth = U(.55, 1) if j % 3 else U(.1, .6); own = U(.90, 1.0); ph = U(0, 6); last = max(4, round(n * own)); pts, normals = [], []
            for i in range(last):
                t = i / (n - 1); a = a0 + turns * 2 * math.pi * t; r = radius(t) * depth * (1 + .10 * math.sin(ph + 5 * t)); d, u, v = frames[i]; o = u * math.cos(a) * flat + v * math.sin(a)
                pts.append(path[i] + o * r); normals.append(o.normalized())
            strip(pts, width * U(.75, 1.2), rnd.choice(locks), lambda p, t, N=normals: N[min(len(N) - 1, round(t * (len(N) - 1)))], taper)
    outward = lambda c: (lambda p, t: (p - c).normalized())

    def hairline(a):  # its direction from the middle of the head; a = 0 at the forehead, pi at the nape
        f = abs(a) / math.pi; el = np.interp(f, [0, .22, .34, .42, .5, .6, .75, 1], [.76, .68, .40, .10, .05, -.35, -.62, -.70]); return Vector((math.sin(a) * math.cos(el), -math.cos(a) * math.cos(el), math.sin(el)))
    e = (TIE - mid).normalized()

    # Swept back to the tie, in three layers that get finer toward the surface, with loose waves so that it isn't combed flat.
    for layer, (count, lift, wide) in enumerate([(170, .0015, .017), (190, .0040, .012), (170, .0070, .0085)]):
        for i in range(count):
            a = (i + U(0, 1)) / count * 2 * math.pi - math.pi; s = hairline(a); s = (s + Vector((U(-.03, .03), U(0, .12) + .06 * layer, U(-.02, .05)))).normalized(); L = lift + U(0, .003); n = 13; wob, ph = U(-.03, .03), U(0, 6); pts = []
            for k in range(n):
                t = k / (n - 1); d = s.lerp(e, t) + Vector((wob * math.sin(t * 3.1), 0, .28 * math.sin(t * math.pi) * (1 if abs(a) < 1.7 else .1)))
                swell = .0022 * math.sin(a * 9 + t * 5) + .0010 * math.sin(ph + t * 9); pts.append(skin(d, max(.0008, L * min(1, .15 + t * 3) + (.006 * math.sin(math.pi * t) if layer else 0) + swell * min(1, t * 4))))
            pts[-1] = pts[-1].lerp(TIE, .5); strip(pts, wide * U(.8, 1.2), rnd.randrange(0, 3) if layer < 2 else rnd.choice([1, 2, 2, 3, 4]), outward(mid), .7, U(-.2, .2), .60 + .12 * layer + .22 * rnd.random())
    # The hairline: fine short hairs that thin out toward the skin.
    for i in range(380):
        a = U(-1.62, 1.62); s = hairline(a) + Vector((U(-.02, .02), 0, -U(.0, .085) ** 1.0)); far = U(.12, .30); start = skin(s, .0004); lean = U(-.05, .05)
        strip([start] + [skin(s.normalized().lerp(e, far * t) + Vector((lean * t, 0, .10 * t)), .0006 + .0030 * t) for t in (.2, .4, .6, .8, 1)], U(.004, .010), rnd.choice([4, 5, 5, 6, 6, 7]), outward(mid), .6, U(-.2, .2))

    # The temples: soft hair swept from the hairline back over the top of the ear, so that no bare skin shows behind the fringe.
    for side in (1, -1):
        for i in range(110):
            a = side * U(.62, 1.42); s = (hairline(a) + Vector((0, -.10 * rnd.random(), U(-.02, .16)))).normalized(); far = U(.35, .6)
            strip([skin(s.lerp(e, far * t) + Vector((0, 0, -.16 * math.sin(math.pi * t))), .0003 + .0045 * math.sin(math.pi * min(1, t * .8))) for t in np.linspace(0, 1, 9)], U(.004, .008), rnd.choice([3, 4, 5, 5, 6, 6]), outward(mid), .5, U(-.2, .2), .62 + .25 * rnd.random())

    # The knot: thick locks coiled round one another, like hair twisted up by hand.
    K = TIE + Vector((0, .026, .010)); size = (sx + sy + sz) / 3
    def coil(tilt, r0, start, sweep, thick, height):
        T = Matrix.Rotation(tilt[0], 3, 'X') @ Matrix.Rotation(tilt[1], 3, 'Z'); path = []
        for t in np.linspace(0, 1, 18):
            a = start + sweep * t; r = r0 * (1 + .10 * math.sin(2.3 * a + start)) * (1 - .18 * t); path.append(K + T @ Vector((math.cos(a) * r * 1.10, height + .006 * math.sin(a * 1.5 + start), math.sin(a) * r)) * size)
        bundle(path, lambda t: thick * size * (math.sin(math.pi * min(1, .12 + t * .86)) ** .45), 34, .0105 * size, [0, 1, 1, 2, 2, 3], .55, .8, .85, path[0] - K)
    coil((.10, 0), .0300, .3, 5.6, .0125, .000); coil((-.15, .15), .0290, 2.6, 5.4, .0120, .012); coil((.25, -.2), .0215, 4.4, 5.2, .0115, .021); coil((-.1, .1), .0120, 1.0, 5.0, .0100, .028); coil((.45, .3), .0310, 5.2, 3.6, .0085, .006); coil((-.5, -.25), .0300, 1.8, 3.4, .0085, .008)
    for i in range(34):  # ends working loose from it
        d = Vector((U(-1, 1), U(-.1, 1), U(-.6, 1))).normalized(); a = K + d * .036 * size; l = U(.02, .065); w = U(-.02, .02)
        strip(curve([a - d * .012, a + d * l * .5, a + d * l * .9 + Vector((w, 0, -l * .2)), a + d * l * .8 + Vector((w * 1.6, U(0, .02), -l * U(.5, 1.1)))], 9), U(.004, .009), rnd.choice([4, 5, 6, 6, 7]), outward(K), .3, U(-1, 1))

    # Fringe: soft and see-through, parted a little to one side, brushing the brows and lengthening toward the temples.
    part = .10
    def fall(q, side, drop, spread, bow, lift):
        x = part * (1 - q) + side * q; root = skin(Vector((x * .44, -.36 - .34 * rnd.random(), .92)), .0018 + U(0, .002)); tx = part * .02 + side * (.007 + .067 * q ** .85) + spread
        return [root, skin(Vector((x * .52, -.80, .78)), .011 * bow + .003), face(x * .056 + side * .004 * q, 1.678, .0125 * bow + lift * .4), face(tx * .93, lerp(drop, 1.676, .45), .0085 * bow + lift), face(tx * 1.00 + side * .002, lerp(drop, 1.676, .12), .0052 + lift), face(tx * 1.04 + side * .005 * q, drop, .0045 + lift)]
    clumps = [(side, (j + U(.15, .85)) / 11, U(-.007, .007)) for side in (1, -1) for j in range(11)]
    for i in range(290):
        if rnd.random() < .72: side, q, dz = rnd.choice(clumps); q = min(1, max(.01, q + rnd.gauss(0, .020))); near = .0035
        else: side, q, dz, near = rnd.choice((1, -1)), U(.01, 1), 0, .006
        if q < .5 and rnd.random() < .22: continue  # thin in the middle, fuller toward the temples
        drop = 1.6360 + dz + rnd.gauss(0, .007) - .062 * smooth(.30, 1.0, q)
        strip(curve(fall(q, side, drop, rnd.gauss(0, near), U(.85, 1.15), U(0, .004)), 16), U(.0028, .0070), rnd.choice([4, 5, 5, 5, 6, 6, 7]), outward(mid), .3, U(-.3, .3), .74 + .26 * rnd.random())

    # Beside the face: a few long wavy locks from the temples and in front of the ears, thinning to nothing.
    for side in (1, -1):
        for a, back, l, wave, count, thick in ((.92, .10, .118, .0065, 20, .0065), (1.10, .10, .165, .0085, 22, .0070), (1.30, .08, .205 if side > 0 else .185, .0090, 20, .0060), (1.46, .06, .140, .0060, 10, .0045)):
            root = skin(hairline(side * a) + Vector((0, back, .14)), .004); ph = U(0, 6); P = [root, root + Vector((side * .010, -.006, -.012)) , None, None]
            x = max(abs(skin(Vector((side, -.45, -.10)), .006).x), abs(root.x)) + .001; P[2] = Vector((side * x, root.y - .006, root.z - l * .5)); P[3] = Vector((side * (x - .010), root.y - .010 + U(-.006, .004), root.z - l)); path = curve(P, 20)
            path = [p + Vector((side * wave * .55 * math.sin(ph + 7.5 * k / 19) * (k / 19) ** .8, wave * math.cos(ph + 6.5 * k / 19) * (k / 19) ** .8, 0)) for k, p in enumerate(path)]
            bundle(path, lambda t, T=thick: T * (.45 + .75 * math.sin(math.pi * min(1, .15 + t * .8))), count, .0062, [4, 5, 5, 6, 6, 7], .5, .45, .6, Vector((side, -.4, 0)))
        for i in range(14):  # single hairs and wisps at the nape
            a = side * U(2.0, 3.05); root = skin(hairline(a) + Vector((0, 0, .05)), .002); l = U(.02, .06)
            strip(curve([root, root + Vector((side * .004, .010, -l * .5)), root + Vector((side * U(-.008, .010), U(-.006, .010), -l))], 9), U(.003, .007), rnd.choice([5, 6, 6, 7]), Vector((0, 1, 0)), .3, U(-.5, .5))
    for i in range(70):  # flyaways that catch the light
        a = U(-2.4, 2.4); d = hairline(a).lerp(e, U(.1, .8)) + Vector((0, 0, .25)); p = skin(d, .005); n = (p - mid).normalized(); l = U(.02, .06); back = (TIE - p).normalized()
        strip(curve([p, p + back * l * .4 + n * l * .16, p + back * l * .8 + n * l * U(.10, .30), p + back * l * 1.2 + n * l * U(-.05, .30) + Vector((U(-.01, .01), 0, 0))], 9), U(.002, .005), 7, outward(mid), .5)

    me = bpy.data.meshes.new('hair'); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('hair', me); bpy.context.scene.collection.objects.link(o)
    o.vertex_groups.new(name=weight_to).add(range(len(me.vertices)), 1, 'REPLACE'); print('hair triangles', len(me.polygons) * 2); return o


def grow_long(head, over=(), marks=None, weights=('Head', 'Spine2'), seed=11, tied=False, record=None):
    """Thick, loosely waved hair to the upper chest, parted a little off centre, with a soft curtain fringe. `over` are the meshes it must lie on top of.
    record: a list that receives every strip as (group, points, outward directions, width, lock), for groom.py."""
    group = ['scalp']
    m = {**MIRA, **(marks or {})}; rnd = random.Random(seed); U, N = rnd.uniform, rnd.gauss
    sx = m['half_width'] / MIRA['half_width']; sy = (m['back'] - m['front']) / (MIRA['back'] - MIRA['front']); sz = (m['top'] - m['brow']) / (MIRA['top'] - MIRA['brow'])
    here = lambda x, y, z: Vector((m['centre_x'] + x * sx, m['front'] + (y - MIRA['front']) * sy, m['brow'] + (z - MIRA['brow']) * sz))
    dg = bpy.context.evaluated_depsgraph_get(); skull = BVHTree.FromObject(head, dg); under = [skull] + [BVHTree.FromObject(o, dg) for o in over]; mid = here(0, .055, 1.615)
    def skin(d, lift):
        d = d.normalized(); h = None
        for nudge in (0, .004, -.004, .012, -.012, .03):  # a ray can slip between two triangles and land on the far side
            e = (d + Vector((nudge, nudge * .7, nudge * .4))).normalized(); q = skull.ray_cast(mid + e * .3, -e)[0]
            if q and (q - mid).dot(e) > 0: h = mid + d * (q - mid).length; break
        return (h or mid + d * .1) + d * lift
    def face(x, z, lift): p = here(x, 0, z); h = skull.ray_cast(Vector((p.x, mid.y - .5, p.z)), Vector((0, 1, 0))); return Vector((p.x, (h[0].y if h[0] and h[0].y < mid.y else here(0, .02, 0).y) - lift, p.z))
    def clear(p, gap):  # moves a point out of the head, neck and clothes
        for _ in range(3):
            for b in under:
                q, n, _, d = b.find_nearest(p, .09)
                if q is None: continue
                depth = (p - q).dot(n)
                if d > .012 and abs(depth) < .75 * d: continue  # past the edge of the mesh, not behind it
                if depth < -.03: continue  # the far side of something, like the inside of the mouth
                if depth < gap: p = p + n * (gap - depth)
        return p
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new('UVMap'); col = bm.loops.layers.color.new('Color')
    def strip(pts, width, lock, normal, taper, tone, root=.6):
        if record is not None: record.append((group[0], list(pts), [normal(p) for p in pts], width, lock))
        n = len(pts); rows = []; wide = width > .0125; flip = rnd.random() < .5; warm = 1 + .10 * rnd.random()
        for i, p in enumerate(pts):
            t = i / (n - 1); d = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized(); nn = normal(p); side = d.cross(nn).normalized(); w = width * min(1, root + 3 * t) * (1 - (1 - taper) * t ** 3) / 2
            rows.append([bm.verts.new(q) for q in ((p - side * w, p + nn * width * .07, p + side * w) if wide else (p - side * w, p + side * w))])
        for i in range(n - 1):
            for k in range(len(rows[0]) - 1):
                f = bm.faces.new([rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]]); f.smooth = True
                for l, (a, b) in zip(f.loops, [(i, k), (i, k + 1), (i + 1, k + 1), (i + 1, k)]):
                    u = b / (len(rows[0]) - 1); u = 1 - u if flip else u; T = a / (n - 1); c = tone * (1 + .10 * T); l[uvl].uv = ((lock + .004 + u * .992) / 8, 1 - T); l[col] = (min(1, c * warm), min(1, c * .97), min(1, c * .93), 1)
    around = lambda p: Vector((p.x - mid.x, (p.y - mid.y) * .8, max(0, p.z - mid.z))).normalized()
    line = lambda a: float(np.interp(abs(a) / math.pi, [0, .22, .34, .42, .5, .6, .75, 1], m.get('hairline') or [.76 - .09 * tied, .68 - .06 * tied, .42, .12, .05, -.30, -.55, -.62]))  # height of the hairline, as in grow()
    def lock_path(u, side, t0, lift, length, ph, swing, rows, turn=None):
        th = lerp(.86, 2.25, u); top = Vector((.10 - .035 * side, -math.cos(th), math.sin(th))).normalized(); a0 = math.atan2(top.x, -top.y); el0 = math.asin(top.z); az = side * math.radians(turn or lerp(50, 188, u ** .85)); pts = []
        for i in range(9):
            t = lerp(t0, 1, i / 8); s = t ** 1.15; d = top.lerp(Vector((math.sin(az), -math.cos(az), -.10)), s).normalized(); a = math.atan2(d.x, -d.y); el = math.asin(max(-1, min(1, d.z)))
            if t < .93: el = max(el, line(a) + .04)
            d = Vector((math.sin(a) * math.cos(el), -math.cos(a) * math.cos(el), math.sin(el))); pts.append(skin(d, (.35 + .65 * smooth(0, .5, t)) * min(1, .4 + (t - t0) * 3) * lift * (1 - .30 * smooth(.35, .9, t) * smooth(1.9, 1.0, abs(az))) + (.0095 - .0070 * smooth(.25, .85, t)) * (.35 + .65 * smooth(0, .35, u))))
        p = pts[-1].copy(); out = Vector((math.sin(az), -math.cos(az), 0)); fore = -1 if abs(az) < math.radians(100) else 1; step = length / rows
        for i in range(1, rows + 1):
            t = i / rows; w = .35 + .65 * t; ang = ph + 2 * math.pi * length * t / .125
            p = p + Vector((0, 0, -step)) + out * step * (.16 - .50 * t) + Vector((0, fore * step * .42 * smooth(.15, .5, t) * smooth(1, .6, t), 0))
            q = p + out * (math.cos(ang) * .0085 * w) + Vector((-out.y, out.x, 0)) * (math.sin(ang) * .0105 * w + swing * t); pts.append(clear(q, .0035 + lift * .8))
        for _ in range(1): pts[9:-1] = [(pts[i - 1] + pts[i] * 2 + pts[i + 1]) / 4 for i in range(9, len(pts) - 1)]
        return pts
    def bez(P, n):
        r = []
        for i in range(n):
            Q = list(P)
            while len(Q) > 1: Q = [a.lerp(b, i / (n - 1)) for a, b in zip(Q, Q[1:])]
            r.append(Q[0])
        return r
    def lock(path, spread, count, width, locks, tone, curl=.006, tip=.6, short=.72):
        """Strands that run together along a path, each a little out of step, spreading toward the tip."""
        for _ in range(count):
            o = Vector((N(0, spread), N(0, spread), N(0, spread * .5))); ph, k = U(0, 6.3), U(.5, 1.3); own = U(short, 1.0); n = len(path); pts = []
            for i in range(n):
                t = i / (n - 1) * own; j = t * (n - 1); q = path[int(j)].lerp(path[min(n - 1, int(j) + 1)], j % 1); g = t * (1.4 - .4 * t)
                pts.append(q + o * (.35 + tip * 1.6 * g) + Vector((math.cos(ph + 9 * t), math.sin(ph + 8 * t), 0)) * curl * k * g)
            strip([clear(p, .0025) for p in pts], width * U(.7, 1.25), rnd.choice(locks), around, .3, tone + .12 * rnd.random())
    if tied:  # drawn back loosely to a low tie: scattered roots, many small locks at different heights, a parted fringe and strands that have worked loose
        TIE = Vector(m['tie']) if 'tie' in m else here(0, .168, 1.578); back = (TIE - mid).normalized(); PART = -.045
        def swept(u, side, t0, lift, ph, am, rise, drift, across=.002, n=20):
            """From the parting (u: 0 at the forehead, 1 behind the crown) or from further down the scalp (t0) back to the tie."""
            th = lerp(line(0) + .03, 2.30, u); top = Vector((PART + .016 * math.sin(th * 9) + side * across, -math.cos(th), math.sin(th))).normalized(); pts = []
            way = Vector((side * lerp(1.05, .0, u ** 1.5), lerp(-.60, .95, u ** .8), lerp(.16, .62, u ** .7) + drift)); far = Vector((side * lerp(.92, -.02, u ** 1.3), lerp(.42, .95, u), lerp(-.16, .10, u) + drift * .5))
            for k in range(n):
                s = k / (n - 1); t = lerp(t0, 1, s); d = (top * (1 - t) ** 3 + way * 3 * t * (1 - t) ** 2 + far * 3 * t * t * (1 - t) + back * t ** 3).normalized()
                body = (.006 + .013 * smooth(0, .5, u)) * lerp(.75 * smooth(-.05, .30, u), 1, smooth(0, .22, t)) * smooth(1, .70, t) * (.35 + .9 * max(0, d.z))  # how far the hair stands off the scalp
                own = lift * smooth(0, .22, s) * smooth(1, .75, t) + rise * math.sin(math.pi * min(1, s * 1.15)) ** 2; wave = .0030 * am * math.sin(ph + t * 9) * math.sin(math.pi * t)
                p = skin(d, .0012 + body * smooth(0, .18, s + (t0 < .02) * .10) + own + wave); pts.append(p.lerp(TIE + Vector((side * .004, 0, .003 * math.sin(ph))), smooth(.86, 1.0, t)))
            return pts
        def wisp(path, count, spread, width, locks, tone, short=.75, bend=.003):
            """A lock whose hairs part in the middle and draw together again toward a soft point."""
            for _ in range(count):
                o = Vector((N(0, spread), N(0, spread * .6), N(0, spread * .4))); own, ph, k = U(short, 1), U(0, 6.3), U(.4, 1.4); n = len(path); stray = rnd.random() < .16; pts = []
                for i in range(n):
                    t = i / (n - 1) * own; j = t * (n - 1); q = path[int(j)].lerp(path[min(n - 1, int(j) + 1)], j % 1); open_ = .35 + math.sin(math.pi * min(1, t * .95)) * .9 + (1.6 * t * t if stray else 0)
                    pts.append(clear(q + o * open_ + Vector((math.cos(ph + 6 * t), math.sin(ph + 5 * t), 0)) * bend * k * t, .0022))
                strip(pts, width * U(.6, 1.2), rnd.choice(locks), around, .22, tone + U(-.07, .10), root=.45)
        for i in range(340):  # the dark, dense hair underneath
            side = 1 if i % 2 else -1; strip(swept((i // 2 + rnd.random()) / 170, side, 0 if i % 5 else U(.05, .3), U(0, .001), U(0, 6), .4, 0, 0, U(-.05, -.01) if i % 3 else 0), U(.009, .015), rnd.choice((0, 1)), around, .5, .44 + .06 * rnd.random())
        for i in range(150):  # locks of a few strands each, the later ones further out
            side = 1 if i % 2 else -1; u = U(0, 1) ** 1.05; out = i / 150; t0 = 0 if rnd.random() < .55 or u > .62 else U(.03, .34); ph, am, drift, tone = U(0, 6.3), U(.5, 1.7), N(0, .06), .58 + .20 * rnd.random(); rise = max(0, N(.0005, .0022)) * smooth(.15, .5, u)
            for _ in range(7):
                strip(swept(min(1, max(0, u + N(0, .014))), side, t0 + U(0, .05), .0015 + .0045 * out + U(0, .0012), ph + N(0, .25), am, rise + U(0, .0008), drift + N(0, .015)), U(.0035, .0085), rnd.choice((2, 3, 3, 4, 4, 5)), around, .5, tone + U(-.06, .06), root=.35)
        for i in range(200):  # the hairline: short fine hair combed back, thinning out at the edge
            a = U(-3.1, 3.1); e = line(a) - U(-.03, .06); d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))); goal = Vector((d.x * .9 + (.16 if a > 0 else -.16), .55, d.z + .10)) if abs(a) < 1.7 else back; far = U(.25, .5)
            strip([skin(d.lerp(goal, t * far), .0005 + .0075 * t) for t in np.linspace(0, 1, 7)], U(.003, .007), rnd.choice([4, 5, 5, 6, 6]), around, .5, .55 + .15 * rnd.random(), root=.3)
        # The tail falls from the tie and comes forward over her right shoulder.
        if record is not None:  # single hairs show the furrow behind the parting that strips hide, so hair from the front is drawn straight back over it
            for i in range(190 if 'roots' in m else 110):
                th, x, high, ph = U(line(0) + .02 if 'roots' in m else .98, 1.75), N(0, .085), U(.7, 1.1), U(0, 6.3); top = Vector((PART + x, -math.cos(th), math.sin(th))).normalized(); over_ = Vector((PART * .5 + x * 1.7, .75, .85)); pts = []
                for k in range(20):
                    t = k / 19; d = (top * (1 - t) ** 2 + over_ * 2 * t * (1 - t) + back * t * t).normalized(); p = skin(d, .001 + .0225 * high * smooth(0, .20, t) * smooth(1, .62, t) + .001 * math.sin(ph + 7 * t)); pts.append(p.lerp(TIE, smooth(.86, 1, t)))
                strip(pts, U(.006, .010), 2, around, .5, .6)
            for i in range(420 if 'roots' in m else 230):  # and the nape, which the head's own picture shades dark for the strips, is combed up to the tie
                a = rnd.choice((1, -1)) * U(1.62, 3.14); e = lerp(line(a), -.12, U(0, 1) ** 1.3); d0 = (Vector(rnd.choice(m['roots'])) + Vector((N(0, .004), N(0, .004), N(0, .004))) - mid).normalized() if 'roots' in m else Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))); high = U(.002, .008); pts = []
                for k in range(16):
                    t = k / 15; up = .0008 + high * math.sin(math.pi * min(1, t * 1.1))
                    if 'roots' in m: q, n, _, _ = skull.find_nearest(skin(d0, 0).lerp(TIE, t)); pts.append((q + n * up).lerp(TIE, smooth(.55, 1, t)))  # a long neck: up over the skin, not outward from the middle of the head
                    else: pts.append(skin(d0.lerp(back, t), up).lerp(TIE, smooth(.75, 1, t)))
                strip(pts, U(.006, .010), 2, around, .5, .5)
            for i in range(520 if 'roots' in m else 0):  # a denser layer from all over the scalp, close to the skin
                d0 = (Vector(rnd.choice(m['crown'])) + Vector((N(0, .004), N(0, .004), N(0, .004))) - mid).normalized(); high, ph, pts = U(.004, .011) * (.5 + .7 * max(0, d0.z)), U(0, 6.3), []; side = 1 if d0.x > PART * .5 else -1
                bend = Vector((side * .55 * max(0, -d0.y), 0, .10)) if d0.y < 0 else Vector((0, 0, 0))
                for k in range(18): t = k / 17; pts.append(skin(d0 * (1 - t) + bend * math.sin(math.pi * t) + back * t, .0008 + high * smooth(0, .3, t) * smooth(1, .7, t) + .0008 * math.sin(ph + 8 * t)).lerp(TIE, smooth(.84, 1, t)))
                strip(pts, U(.006, .010), 2, around, .5, .55)
        group[0] = 'tail'; path = bez([TIE, TIE + Vector((-.012, .030, -.020)), TIE + Vector((-.055, .030, -.085)), TIE + Vector((-.115, -.020, -.150)), TIE + Vector((-.105, -.150, -.215)), TIE + Vector((-.085, -.205, -.315))], 22)
        if 'roots' in m: path = bez([TIE + Vector(v) for v in ((0, 0, 0), (-.012, .030, -.020), (-.055, .025, -.080), (-.110, -.020, -.120), (-.115, -.100, -.090), (-.100, -.170, -.130), (-.095, -.175, -.280))], 22)  # over a shoulder about 12 cm below the tie
        bits = [(U(0, 6.3), U(.15, 1) ** .6, U(0, 6.3), U(.70, 1), .52 + .22 * rnd.random()) for _ in range(46)]
        for i in range(360):
            a, r0, ph, own, tone = bits[i % 46]; a += N(0, .10); r0 += N(0, .05); ph += N(0, .2); own *= U(.90, 1.0); pts = []
            for k in range(20):
                t = k / 19 * own; j = t * 21; q = path[int(j)].lerp(path[min(21, int(j) + 1)], j % 1); r = r0 * (.006 + .024 * smooth(0, .3, t) - .012 * smooth(.6, 1, t)); w = .010 * smooth(.05, .5, t)
                pts.append(clear(q + Vector((math.cos(a + t * 2) * r + math.cos(ph + 11 * t) * w, math.sin(a + t * 2) * r * .8 + math.sin(ph + 10 * t) * w, math.sin(a * 2) * r * .3)), .003 + .004 * abs(r0)))
            strip(pts, U(.004, .009), rnd.choice([1, 2, 2, 3, 3, 4, 5]), lambda p, o=Vector((math.cos(a), math.sin(a), .1)): o.normalized(), .2, tone + U(-.05, .05))
        for i in range(70): b = U(0, 6.3); strip([TIE + Vector((math.cos(b + 1.2 * t) * .012, .004 + .010 * t - .005, math.sin(b + 1.2 * t) * .012)) for t in np.linspace(0, 1, 6)], .006, rnd.choice((0, 1)), lambda p: (p - TIE).normalized(), .8, .5)
        # The fringe: soft pieces from beside the parting that open over the brows and curve in beside the cheekbones.
        m_brow = MIRA['brow'] + .007
        for side in (1, -1):
            group[0] = 'fringe'
            lean = (.67 - line(0)) * 1.25 if 'roots' in m else 0; tip = lambda d: Vector((d.x, d.y * math.cos(lean) - d.z * math.sin(lean), d.z * math.cos(lean) + d.y * math.sin(lean)))  # a lower hairline brings the roots forward
            for i in range(21):
                q = min(1, (i + rnd.random()) / 20); drop = lerp(1.638, 1.578, max(0, q - .15) / .85) + N(0, .004) + m.get('fringe_up', 0); x0 = PART * .07; tx = side * lerp(.014, .078, q ** m.get('fringe_open', .8)); bow = U(.8, 1.3)
                if 'roots' in m and drop < m_brow and abs(tx) < .062: drop = m_brow + U(0, .006)  # short pieces stop above the brows, long ones pass beside them
                root = skin(tip(Vector((PART + side * (.004 + .26 * q), -.52 + .34 * rnd.random() * (1 - q), .87))), .001)
                P = bez([root, skin(tip(Vector((PART + side * (.10 + .50 * q), -.84, .74))), .0135 * bow), face(x0 + side * (.012 + .046 * q), 1.676, .012 * bow), face(tx * U(.80, .95), lerp(drop, 1.676, .5), .009 * bow), face(tx * U(.98, 1.10), lerp(drop, 1.676, .12), .0075), face(min(.080, abs(tx) * U(1.05, 1.25)) * side, drop, .006)], 16)
                wisp([clear(p, .0035) for p in P], round(lerp(5, 11, min(1, q * 2))), .0030, .0050, [4, 5, 5, 6, 6, 7] if q < .3 else [3, 4, 4, 5, 5, 6], .58 + .16 * rnd.random())
            # Loose strands in front of and behind the ears, each with its own bend.
            group[0] = 'face'
            for a, l, sway, count in ((.92, .140, .030, 7), (1.02, .205, .046, 11), (1.14, .240, .056, 14), (1.30, .170, -.034, 7), (1.50, .225, .050, 9), (1.95, .150, .040, 6)):
                e = line(side * a) + (.24 if 'roots' in m else .10); r = skin(Vector((side * math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))), .0015); l *= U(.88, 1.12); out = Vector((side, -.35, 0)).normalized(); sway *= U(.8, 1.2) * (1.55 if 'roots' in m else 1); y = U(-.012, .012) if 'roots' not in m else rnd.choice((-1, 1)) * U(.022, .042)
                wisp(bez([r, r + out * .014 + Vector((0, y * .5, -l * .16)), r + out * (.014 + sway) + Vector((0, y, -l * .42)), r + out * (.002 - sway) + Vector((0, -y, -l * .72)), r + out * (.010 + sway * 1.3) + Vector((0, -y, -l * .88)), r + out * (.022 - sway * .4) + Vector((0, 0, -l))], 22), count, .0022, .0036, [4, 5, 5, 6, 7], .52 + .10 * rnd.random(), .55, .006)
        group[0] = 'flyaways'
        for i in range(230):  # single hairs that lift off the outline and curl over
            a = U(-3, 3); e = math.asin(U(math.sin(line(a) + .15), .97)); d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))); p = skin(d, .010); n = (p - mid).normalized(); l = U(.025, .085); w = (n.cross(Vector((0, 0, 1))) * U(-1, 1) + Vector((0, .7, -.1))).normalized(); up = U(.06, .30)
            strip(bez([p, p + w * l * .3 + n * l * up, p + w * l * .7 + n * l * up * 1.5, p + w * l * 1.1 + n * l * up * .6, p + w * l * 1.2 + n * l * U(-.2, .1) + Vector((0, 0, -l * .15))], 12), U(.0010, .0017), rnd.choice((3, 4, 5)), around, .3, .55)
    else:
        clumps = [((j + U(.1, .9)) / 34, side, U(0, 6.3), U(-.012, .012), U(-.03, .03)) for side in (1, -1) for j in range(34)]
        for layer, (count, wide, lift, locks, tone) in enumerate([(230, .0210, .0030, (0, 1), .56), (300, .0145, .0085, (0, 1, 2), .66), (380, .0095, .0125, (2, 2, 3, 3), .72), (320, .0065, .0150, (3, 4, 4, 5), .80)]):
            for i in range(count):
                if layer: u, side, ph, sw, dl = rnd.choice(clumps); u += N(0, .014); ph += N(0, .55); sw += N(0, .004)
                else: side = 1 if i % 2 else -1; u, ph, sw, dl = (i // 2 + rnd.random()) / (count / 2), U(0, 6.3), 0, 0
                u = min(1, max(0, u)); pts = lock_path(u, side, U(0, .45) if layer < 2 else U(0, .12), lift + U(0, .004), lerp(.255, .300, u) + dl + U(-.03, .012), ph, sw, 13)
                strip(pts, wide * U(.8, 1.2), rnd.choice(locks), around, .10 if layer else .5, tone + .10 * rnd.random())
        for i in range(110):  # the crown, where hair from both sides crosses over
            side = 1 if i % 2 else -1; strip(lock_path(U(.55, .92), side, 0, .015 + U(0, .005), .30 + U(-.04, .01), U(0, 6.3), U(-.01, .01), 13, U(140, 196)), .0135 * U(.8, 1.2), rnd.choice((0, 1, 2, 2)), around, .1, .68 + .2 * rnd.random())
        # Curtain fringe: thick at the parting, opening over the brows and falling into the hair beside the face.
        def bez(P, n):
            r = []
            for i in range(n):
                Q = list(P)
                while len(Q) > 1: Q = [a.lerp(b, i / (n - 1)) for a, b in zip(Q, Q[1:])]
                r.append(Q[0])
            return r
        for i in range(330):
            side = 1 if i % 2 else -1; q = 1.5 * rnd.random() ** .8; k = round(q * 7) / 7; q = max(0, lerp(q, k, .45)); part = .008; deep = U(0, 1); bow = U(.85, 1.15); lift = U(0, .004)
            root = skin(Vector((part * 8 * .1 + side * (.03 + .50 * q), -.46 + .20 * deep, .90 + .04 * deep)), .004); tx = side * (.020 + .054 * min(1, q) ** .7 + N(0, .0025)); drop = 1.634 - .092 * q ** 1.2 + N(0, .004 + .008 * min(1, q))
            pts = bez([root, skin(Vector((side * (.06 + .55 * q), -.86, .74)), .010 * bow), face(side * min(.066, .006 + .052 * q), 1.672, .0095 * bow + lift), face(tx * .92, lerp(drop, 1.672, .42), .0075 * bow + lift), face(tx * 1.02, lerp(drop, 1.672, .10), .0060 + lift), face(min(.076, abs(tx) * 1.16) * side, drop, .0065 + lift)], 13)
            pts = [clear(p, .0030 + lift * .8 + .003 * math.sin(math.pi * k / 12)) for k, p in enumerate(pts)]
            strip(pts, U(.0035, .0085), rnd.choice([2, 2, 3, 3, 4, 4, 5, 6] if q > .12 else [4, 5, 5, 6]), around, .1, .70 + .12 * rnd.random())
        # Fine hairs along the hairline and a few loose ones over the top.
        for i in range(170):
            a = U(-1.45, 1.45); e = line(a) - U(0, .05); d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))); up = Vector((d.x * 1.0 + .25 * (1 if a > 0 else -1), .35, d.z + .25))
            strip([skin(d.lerp(up, t * .38), .0006 + .004 * t) for t in (0, .25, .5, .75, 1)], U(.004, .008), rnd.choice([4, 5, 6, 6, 7]), around, .5, .7 + .2 * rnd.random())
        for i in range(60):
            u, side = rnd.random(), rnd.choice((1, -1)); pts = lock_path(u, side, U(.05, .5), .020 + U(0, .010), U(.12, .27), U(0, 6), U(-.03, .03), 11); strip(pts, U(.002, .004), 7, around, .4, .95)
    me = bpy.data.meshes.new('hair'); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('hair', me); bpy.context.scene.collection.objects.link(o); g = [o.vertex_groups.new(name=n) for n in weights]
    for v in me.vertices: w = .92 * (1 - smooth(1.39, 1.52, v.co.z)); g[0].add([v.index], 1 - w, 'REPLACE'); g[1].add([v.index], w, 'REPLACE') if w else None
    me.calc_loop_triangles(); print('hair triangles', len(me.loop_triangles)); return o
