# Turns Mira's hair (hair.py) into single hairs for an Unreal groom: strips become soft clumps of fine, tapering strands rooted on the scalp.
#   python avatar/groom.py assets/character.glb out.strands [--head head.obj] [--marks marks.json] [--count 45000]
#   python avatar/groom.py assets/character.glb out.strands --points head_points.txt    grown on another head, known only by a few hundred points
#       --brows brows.strands also makes eyebrows, if the points file has brow_inner_, brow_centre_ and brow_outer_ labels for left and right
#   write_groom out.strands out.abc [group names]          (groom.cpp, needs the Alembic library)
# --head is another head to grow it on, an OBJ in Unreal's mesh space (centimetres, z up, facing +y, her left at +x), and marks.json its measurements
# in the same space: top, brow, front, back, half_width, centre_x, as described in hair.py. Without them the hair is grown on Mira's own head.
import argparse, json, math, os, sys
import bpy, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hair import grow_long, MIRA
from mathutils import Vector
from mathutils.bvhtree import BVHTree

GROUPS = ['scalp', 'tail', 'fringe', 'face', 'flyaways']
POINTS = 20
FINE = {'scalp': .0082, 'tail': .0082, 'fringe': .0078, 'face': .0076, 'flyaways': .0072}  # thickness at the root in centimetres; a real hair is .005 to .010
PER_CM = {'scalp': 1.0, 'tail': 1.0, 'fringe': 1.5, 'face': 1.8}  # how many hairs a strip gets for its width, relative to the scalp
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))

def to_unreal(p): return np.asarray(p) * [100, -100, 100]   # Blender metres facing -y, right-handed, to Unreal centimetres facing +y, left-handed
def from_unreal(p): return np.asarray(p) * [.01, -.01, .01]

def mesh(name, verts, faces):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, v)) for v in verts], [], faces); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.update(); return o

def read_obj(path):
    V, F = [], []
    for line in open(path):
        p = line.split()
        if p[:1] == ['v']: V.append([float(x) for x in p[1:4]])
        elif p[:1] == ['f']: F.append([int(x.split('/')[0]) - 1 for x in p[1:]][::-1])  # the mirror in from_unreal turns every face over
    return from_unreal(V), F

def read_points(path):
    """Labels and lists of points measured on another head: '[section]', then 'name x y z' or 'x y z;x y z;...', in Unreal centimetres."""
    labels, lists, now = {}, {}, None
    for line in open(path):
        line = line.strip()
        if not line or line[0] == '#': continue
        if line[0] == '[': now = line[1:-1]
        elif now == 'labels': p = line.split(); labels[p[0]] = from_unreal([float(x) for x in p[1:4]])
        else: lists.setdefault(now, []).extend(from_unreal([float(x) for x in q.split()]) for q in line.split(';') if q.strip())
    return labels, {k: np.array(v) for k, v in lists.items()}

def warp(src, dst, ease):
    """A smooth change of shape that takes src to dst."""
    n = len(src); K = np.linalg.norm(src[:, None] - src[None], axis=2); P = np.c_[np.ones(n), src]; A = np.block([[-K - np.eye(n) * ease, P], [P.T, np.zeros((4, 4))]]); w = np.linalg.solve(A, np.r_[dst - src, np.zeros((4, 3))])
    return lambda V: V + -np.linalg.norm(V[:, None] - src[None], axis=2) @ w[:-4] + np.c_[np.ones(len(V)), V] @ w[-4:]

def fit_head(V, F, eyes, points):
    """Mira's own head bent onto the measured one: first by its landmarks, then until its skin passes through the points."""
    L, lists = read_points(points); front = V[np.abs(V[:, 0]) < .004]; low = V[:, 2] < 1.60; ear = lambda s: V[(V[:, 0] * s > .064) & (V[:, 2] < 1.66) & (V[:, 2] > 1.57)]
    tree = BVHTree.FromPolygons([Vector(v) for v in V], F); hit = lambda o, d: np.array(tree.ray_cast(Vector(o), Vector(d))[0]); mid = np.array([0, .055, 1.615]); nose = front[np.argmin(front[:, 1])]; chin = front[(front[:, 2] < 1.53) & (front[:, 2] > 1.49)]
    mine = {'top_of_skull': front[np.argmax(front[:, 2])], 'skull_back': front[np.argmax(front[:, 1])], 'nose_tip': nose, 'chin_front': chin[np.argmin(chin[:, 1])], 'brow_line_middle': hit((0, -.4, MIRA['brow']), (0, 1, 0)),
        'hairline_middle': hit(mid + np.array([0, -math.cos(.67), math.sin(.67)]) * .3, -np.array([0, -math.cos(.67), math.sin(.67)])), 'nape_hairline_middle': hit(mid + np.array([0, math.cos(.62), -math.sin(.62)]) * .3, -np.array([0, math.cos(.62), -math.sin(.62)]))}
    for s, name in ((1, 'left'), (-1, 'right')):
        mine[f'pupil_{name}'] = np.array(eyes[0 if s > 0 else 1]); e = ear(s); out = e[np.argmax(e[:, 0] * s)]; mine[f'widest_above_ear_{name}'] = hit((s * .4, float(out[1]) - .01, MIRA['brow'] + .012), (-s, 0, 0))
    names = [n for n in mine if n in L]; a, b = np.array([mine[n] for n in names]), np.array([L[n] for n in names]); A = np.linalg.lstsq(np.c_[a, np.ones(len(a))], b, rcond=None)[0]; V = np.c_[V, np.ones(len(V))] @ A; a = np.c_[a, np.ones(len(a))] @ A
    go = warp(a, b, .02); V = go(V); goal = np.concatenate([lists[k] for k in ('scalp', 'forehead', 'around_ears_skin', 'neck_skin')])
    goal = np.r_[goal, [L[k] for k in L if k.startswith('brow_') and k != 'brow_line_middle']]
    for step in range(6):
        t = BVHTree.FromPolygons([Vector(v) for v in V], F); near = np.array([t.find_nearest(Vector(g))[0] for g in goal]); gap = np.linalg.norm(goal - near, axis=1); ok = gap < .03; V = warp(np.r_[near[ok], b], np.r_[goal[ok], b], .008)(V)
    t = BVHTree.FromPolygons([Vector(v) for v in V], F); gap = np.array([t.find_nearest(Vector(g))[3] for g in goal]) * 1000; print('the fitted head misses the measured points by %.2f mm on average, %.2f mm at most' % (gap.mean(), gap.max()))
    m = dict(top=L['top_of_skull'][2], brow=L['brow_line_middle'][2], front=L['forehead_front'][1], back=L['skull_back'][1], half_width=(L['widest_above_ear_left'][0] - L['widest_above_ear_right'][0]) / 2, centre_x=0.0)
    c = np.array([0, m['front'] + (.055 - MIRA['front']) * (m['back'] - m['front']) / (MIRA['back'] - MIRA['front']), m['brow'] + (1.615 - MIRA['brow']) * (m['top'] - m['brow']) / (MIRA['top'] - MIRA['brow'])])
    h = lists['hairline'] - c; turn = np.abs(np.arctan2(h[:, 0], -h[:, 1])) / math.pi; up = np.arcsin(h[:, 2] / np.linalg.norm(h, axis=1)); m['hairline'] = [float(np.mean(up[np.argsort(np.abs(turn - x))[:4]])) for x in (0, .22, .34, .42, .5, .6, .75, 1)]
    return V, m, L, lists

def inside(bvh, p): q, n, _, _ = bvh.find_nearest(Vector(p)); return (Vector(p) - q).dot(n)

def trim(H, G, W, L, bvh, seed=9):
    """Leaves out hairs that run through the head or over a brow or an eye, and ends fringe hairs before they reach a brow or an eye."""
    rng = np.random.default_rng(seed); cut = 0
    for i in np.flatnonzero((G == GROUPS.index('fringe')) | (G == GROUPS.index('face'))):
        t = np.linspace(0, 1, 160); P = np.array([np.interp(t, np.linspace(0, 1, POINTS), H[i][:, c]) for c in range(3)]).T; top = rng.uniform(.005, .010)
        bad = (P[:, 1] < -.05) & (np.abs(P[:, 0]) < .060) & (P[:, 2] < L['brow_centre_left'][2] + top) & (P[:, 2] > L['pupil_left'][2] - .015)
        if bad.any(): e = t[np.argmax(bad)]; H[i] = np.array([np.interp(np.linspace(0, max(e, .1), POINTS), np.linspace(0, 1, POINTS), H[i][:, c]) for c in range(3)]).T; cut += 1
    low = np.array([inside(bvh, p) for h in H for p in h]).reshape(len(H), -1); sunk = (low < -.0015).any(1) & (G != GROUPS.index('tail')); H, G, W = H[~sunk], G[~sunk], W[~sunk]; print('left out', int(sunk.sum()), 'hairs that ran through the head')
    over = ((G == GROUPS.index('scalp')) | (G == GROUPS.index('flyaways'))) & ((H[..., 1] < -.05) & (np.abs(H[..., 0]) < .054) & (H[..., 2] < L['brow_centre_left'][2] + .007) & (H[..., 2] > L['pupil_left'][2] - .015)).any(1); H, G, W = H[~over], G[~over], W[~over]
    print('left out', int(over.sum()), 'hairs over the brows; shortened', cut, 'above them'); return H, G, W


def even(pts, n):
    """The same path with n points at even distances, on a smooth curve through the originals."""
    P = np.asarray(pts, float); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; keep = np.r_[True, np.diff(d) > 1e-7]; P, d = P[keep], d[keep]
    from scipy.interpolate import PchipInterpolator
    return PchipInterpolator(d, P)(np.linspace(0, d[-1], n))

def strands(record, scalp, count, seed=5):
    """One array of POINTS points per hair, with its group, its clump and how thick it is at each point."""
    rng = np.random.default_rng(seed); share = np.array([0 if g == 'flyaways' else w * PER_CM[g] * (1 if lock < 3 else .75) for g, _, _, w, lock in record]); loose = sum(g == 'flyaways' for g, *_ in record) * 3
    many = np.maximum(3, np.round(share / share.sum() * (count - loose))).astype(int); out, groups, thick = [], [], []
    for (g, pts, normals, width, lock), n in zip(record, many):
        if g == 'flyaways': n = 3
        P = even(pts, 40); N = np.array([np.interp(np.linspace(0, 1, 40), np.linspace(0, 1, len(normals)), np.array(normals)[:, k]) for k in range(3)]).T
        D = np.gradient(P, axis=0); D /= np.linalg.norm(D, axis=1)[:, None] + 1e-12; S = np.cross(D, N); S /= np.linalg.norm(S, axis=1)[:, None] + 1e-12; U = np.cross(S, D); t = np.linspace(0, 1, 40)
        fine = {'scalp': 4, 'tail': 5, 'fringe': 4, 'face': 5, 'flyaways': 1}[g]; middles = rng.uniform(-.5, .5, (max(1, n // fine), 2))  # the smaller clumps within a strip
        for i in range(n):
            m = middles[rng.integers(len(middles))]; a = rng.uniform(-.5, .5, 2); join = smooth(.15, .95, t) * rng.uniform(.45, .9)  # hairs start apart and gather toward the tip
            x = (a[0] * (1 - join) + m[0] * join) * width * 1.25; y = (a[1] * (1 - join) + m[1] * join) * min(width, .006) * .7
            if g == 'flyaways': x, y = x * 6 * t, y * 5 * t
            ph = rng.uniform(0, 6.3, 4); k = rng.uniform(.3, 1) ** 2 * (.0009 if g == 'scalp' else .0016) * smooth(.05, .6, t); x = x + k * np.sin(ph[0] + t * (5 + ph[2])); y = y + k * .7 * np.sin(ph[1] + t * (6 + ph[3]))
            if rng.random() < .035 and g != 'flyaways': y = y + rng.uniform(.002, .009) * np.sin(np.pi * t) ** 2  # a hair that has worked loose
            Q = P + S * x[:, None] + U * y[:, None]; start = 0; end = 1 - rng.uniform(0, 1) ** 2.2 * (.10 if g == 'scalp' else .32)
            if g == 'scalp': start = rng.choice([0, rng.uniform(0, .55)], p=[.35, .65])  # roots all over the scalp, not only along the parting
            Q = np.array([np.interp(np.linspace(start, end, 40), t, Q[:, c]) for c in range(3)]).T
            if g != 'tail':  # grow out of the skin
                q = scalp.find_nearest(Vector(Q[0]))[0]
                if q is not None and (Vector(Q[0]) - q).length < .04: Q += (np.array(q) - Q[0]) * (1 - smooth(0, .16 if start else .07, np.linspace(0, 1, 40)))[:, None]
            out.append(even(Q, POINTS)); groups.append(GROUPS.index(g)); s = np.linspace(0, 1, POINTS); thick.append(FINE[g] * rng.uniform(.8, 1.15) * (1 - .85 * smooth(.45, 1, s)))
    return np.array(out), np.array(groups), np.array(thick)

def outside(H, G, bvh, gap=.0004):
    """Lifts any point that ended up under the skin back to just above it; the roots stay where they are."""
    moved = 0
    for h in H:
        for i in range(1, POINTS):
            q, n, _, d = bvh.find_nearest(Vector(h[i]), .03)
            if q is None: continue
            deep = (Vector(h[i]) - q).dot(n)
            if deep < gap and abs(deep) > .75 * d and deep > -.02: h[i] += np.array(n) * (gap - deep); moved += 1
    return moved

def write(path, H, G, W, uv):
    """count, points per hair; then for each hair sorted by group: group, root uv, points (Unreal cm), thickness."""
    order = np.argsort(G, kind='stable')
    with open(path, 'wb') as f:
        np.array([len(H), H.shape[1]], np.int32).tofile(f); G[order].astype(np.int32).tofile(f); uv[order].astype(np.float32).tofile(f); to_unreal(H[order]).astype(np.float32).tofile(f); W[order].astype(np.float32).tofile(f)

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('model'); ap.add_argument('out'); ap.add_argument('--head'); ap.add_argument('--marks'); ap.add_argument('--points'); ap.add_argument('--brows'); ap.add_argument('--look', default='TIED'); ap.add_argument('--count', type=int, default=45000); a = ap.parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True); marks = None; over = []
    if a.head and not a.points:
        head = mesh('head', *read_obj(a.head)); marks = {k: v * (-.01 if k in ('front', 'back') else .01) for k, v in json.load(open(a.marks)).items()} if a.marks else None
    else:
        bpy.ops.import_scene.gltf(filepath=a.model); found = {}
        for o in list(bpy.data.objects):
            if o.type == 'MESH' and o.active_material: found.setdefault(o.active_material.name.split('.')[0], []).append(o)
        flat = lambda name, os_: mesh(name, *(lambda vs, fs: (vs, fs))(*join(os_)))
        def join(os_):
            V, F = [], []
            for o in os_: b = len(V); V += [o.matrix_world @ v.co for v in o.data.vertices]; F += [[b + i for i in p.vertices] for p in o.data.polygons]
            return V, F
        if a.points:
            V, F = join(found['skin']); E = np.array(join(found['eyes'])[0]); eyes = [(lambda e: e[np.argmin(e[:, 1])])(E[E[:, 0] * s > 0]) for s in (1, -1)]
            if a.head: V, F = read_obj(a.head); V = np.array(V); L, lists = read_points(a.points)  # the head itself is known, so nothing needs fitting
            else: V, _, L, lists = fit_head(np.array(V), F, eyes, a.points)
            head = mesh('head_fit', V, F)
        else: head = flat('head_rest', found['skin']); over = [flat('jacket_rest', found['brocade'])]
    bvh = BVHTree.FromObject(head, bpy.context.evaluated_depsgraph_get()); m = {**MIRA, **(marks or {})}
    if a.points:
        import style as styles; style = styles.style
        T = np.array([(f[0], f[i], f[i + 1]) for f in F for i in range(1, len(f) - 1)]); H, G, thin = style(V, T, bvh, L, lists, a.count, POINTS, look=getattr(styles, a.look)); rng = np.random.default_rng(3); s = np.linspace(0, 1, POINTS)
        if a.brows:
            from style import brows
            b, g, t = brows(L, lists, bvh); write(a.brows, b, g, .0060 * t[:, None] * (1 - .80 * smooth(.45, 1, np.linspace(0, 1, b.shape[1]))), np.c_[np.clip(.5 + b[:, 0, 0] * 6, 0, 1), np.clip((b[:, 0, 2] - L['brow_line_middle'][2]) * 30 + .5, 0, 1)]); print('brow hairs', len(b))
        W = np.array([FINE[g] for g in GROUPS])[G][:, None] * (thin * rng.uniform(.85, 1.12, len(G)))[:, None] * (1 - .85 * smooth(.5, 1, s)); fixed = outside(H, G, bvh); H, G, W = trim(H, G, W, L, bvh); np.savez(a.out + '.head.npz', V=V, F=T)
    else:
        record = []; grow_long(head, over, marks, tied=True, record=record); H, G, W = strands(record, bvh, a.count); fixed = outside(H, G, bvh)
    c = np.array([m['centre_x'], (m['front'] + m['back']) / 2, (m['top'] + m['brow']) / 2 - .02]); d = H[:, 0] - c; d /= np.linalg.norm(d, axis=1)[:, None]
    uv = np.c_[.5 + np.arctan2(d[:, 0], -d[:, 1]) / (2 * np.pi), .5 + np.arcsin(np.clip(d[:, 2], -1, 1)) / np.pi]
    write(a.out, H, G, W, uv); print('strands', len(H), {g: int((G == i).sum()) for i, g in enumerate(GROUPS)}, 'points moved out of the skin', fixed)
