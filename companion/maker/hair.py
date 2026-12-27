# Grows the creator's hairstyles on its head (web/maker/hair-*.json) and makes the grey picture of strands that any hair colour is laid over (strands.webp).
#   python maker/hair.py web/character.json web/maker [style ...]      (run maker/face.py first; it leaves the head in /tmp/maker-face.npz)
import base64, io, json, os, sys, zlib
import bpy
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from strands import grow, grow_long
BODY, OUT = sys.argv[1:3]; z = np.load('/tmp/maker-face.npz')

def mesh(name, P, faces):
    me = bpy.data.meshes.new(name); me.from_pydata([(x, -zz, y) for x, y, zz in P.tolist()], [], faces); me.update(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
g = json.load(open(BODY)); buf = base64.b64decode(g['buffers'][0]['uri'].split(',')[1])
def acc(i): a = g['accessors'][i]; b = g['bufferViews'][a['bufferView']]; t = {5126: np.float32, 5123: np.uint16, 5125: np.uint32}[a['componentType']]; n = {'VEC3': 3, 'SCALAR': 1}[a['type']]; return np.frombuffer(buf, t, a['count'] * n, b.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n)
def part(name): p = g['meshes'][next(n for n in g['nodes'] if n.get('name') == name)['mesh']]['primitives'][0]; return acc(p['attributes']['POSITION']), [tuple(map(int, t)) for t in acc(p['indices']).reshape(-1, 3)]
im = g['images'][next(i for i, m in enumerate(g['images']) if m['name'] == 'hair')]; v = g['bufferViews'][im['bufferView']]; pic = np.asarray(Image.open(io.BytesIO(buf[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])).convert('RGBA'), np.float32)
grey = pic[..., :3].mean(2); on = pic[..., 3] > 128; grey = np.clip((grey / grey[on].mean()) ** .8 * 128, 0, 255); Image.fromarray(np.uint8(np.dstack([grey] * 3 + [pic[..., 3]]))).save(f'{OUT}/strands.webp', quality=86, method=6, exact=True, alpha_quality=90)

for o in list(bpy.data.objects): bpy.data.objects.remove(o)
base, F = z['base'], z['F'][:11144]; F = F[(base[F.clip(0)][:, :, 1] > 1.462).all(1)]
head = mesh('head', base, [tuple(int(i) for i in q if i >= 0) for q in F]); neck = mesh('neck', *part('face')); neck.location = (0, 0, 0); jacket = mesh('jacket', *part('jacket')); collar = mesh('collar', *part('collar'))
P = base[:11248]; top = P[:, 1].max(); mid = P[(np.abs(P[:, 1] - 1.66) < .012)]
MARKS = dict(top=float(top), brow=1.6330, front=float(-mid[:, 2].max()), back=float(-P[P[:, 1] > 1.6][:, 2].min()), half_width=float(np.abs(mid[:, 0]).max()), centre_x=0.0); print(MARKS)
bob = lambda p, r: 1.508 - .10 * max(0, -.03 - p.y) * 0 + r.gauss(0, .007) + .04 * r.random() ** 5
STYLES = {'knot': lambda: grow(head, MARKS), 'tail': lambda: grow_long(head, [jacket, neck], MARKS, tied=True, fringe=.2), 'long': lambda: grow_long(head, [jacket, neck], MARKS, fringe=.32), 'fringe': lambda: grow_long(head, [jacket, neck], MARKS, seed=3), 'shoulder': lambda: grow_long(head, [jacket, neck], MARKS, seed=5, cut=1.452), 'bob': lambda: grow_long(head, [neck], MARKS, seed=8, cut=bob)}
for style in sys.argv[3:] or STYLES:
    o = STYLES[style](); me = o.data; me.calc_loop_triangles(); n = len(me.loops); tri = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', tri)
    vi = np.empty(n, np.int32); me.loops.foreach_get('vertex_index', vi); uv = np.empty(n * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    ca = me.color_attributes[0]; col = np.empty(len(ca.data) * 4, np.float32); ca.data.foreach_get('color', col); col = col.reshape(-1, 4); col = col if ca.domain == 'CORNER' else col[vi]
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); nr = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('normal', nr); nr = nr.reshape(-1, 3)
    key = np.c_[vi, np.round(uv * 4096).astype(int)]; _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True); back = back.reshape(-1); vi, uv, col = vi[first], uv[first], col[first]; idx = back[tri]
    p = co[vi][:, [0, 2, 1]] * [1, 1, -1]; nn = nr[vi][:, [0, 2, 1]] * [1, 1, -1]; names = [q.name for q in o.vertex_groups]; w = np.zeros((len(vi), 2)); hi = names.index('Head')
    full = np.zeros((len(me.vertices), len(names)))
    for q in me.vertices:
        for e in q.groups: full[q.index, e.group] = e.weight
    full = full / full.sum(1, keepdims=True).clip(1e-6); chest = (1 - full[:, hi])[vi]
    lo, size = p.min(0), float((p.max(0) - p.min(0)).max()); blob = bytearray()
    def put(a, t): a = np.ascontiguousarray(a, t); blob.extend(b'\0' * (-len(blob) % 4)); at = len(blob); blob.extend(a.tobytes()); return [at, a.size, a.dtype.name]
    j = {'at': lo.tolist(), 'size': size, 'position': put(np.round((p - lo) / size * 65535), np.uint16), 'normal': put(np.round(nn * 127), np.int8), 'uv': put(np.round(uv * [1, -1] * 65535 + [0, 65535]), np.uint16), 'color': put(np.round(col[:, :3].clip(0, 1) * 255), np.uint8), 'chest': put(np.round(chest * 255), np.uint8), 'index': put(idx, np.uint32)}
    c = zlib.compressobj(9, zlib.DEFLATED, -15); j['data'] = base64.b64encode(c.compress(bytes(blob)) + c.flush()).decode(); json.dump(j, open(f'{OUT}/hair-{style}.json', 'w'), separators=(',', ':'))
    print(style, len(vi), 'vertices', len(idx) // 3, 'triangles', round(os.path.getsize(f'{OUT}/hair-{style}.json') / 1e6, 2), 'MB', names, 'lowest', p[:, 1].min().round(3)); bpy.data.objects.remove(o)
