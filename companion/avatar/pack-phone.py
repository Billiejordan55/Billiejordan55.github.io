# Makes the smaller copy of a character that phones download. Names, meshes, materials and face shapes stay the same.
#   python avatar/pack-phone.py web/character.json web/motions.json web/you/*n.json web/you/*-motions.json   (writes character-phone.json and so on beside them)
# Pictures are halved, half the strands at the back of her hair are left out; shapes are stored as whole numbers, at most 0.03 mm out. src/renderer/unpack.js opens it. Needs pillow and numpy.
# Run it again whenever one of those files changes.
import base64, hashlib, io, json, sys, zlib
import numpy as np
from PIL import Image
SMALL = {'eye': 512, 'lashes': 512, 'legs': 512, 'hands': 512, 'hands_normal': 512, 'body_normal': 512, 'brocade_orm': 512, 'brocade_normal': 1024, 'head_normal': 512}; MOST = 1024
COLS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}; DT = {5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}

def squeeze(shapes): z = zlib.compressobj(9, zlib.DEFLATED, -15); return z.compress(bytes(shapes)) + z.flush()
def columns(q): # each column on its own, as steps from one row to the next, low bytes and then high ones
    d = (np.diff(q, axis=0, prepend=0) & 65535).T.reshape(-1); return (d & 255).astype('u1').tobytes() + (d >> 8).astype('u1').tobytes()
# `of` names the full version it was made from, so a test can tell when a copy is out of date.
def save(path, g): g['of'] = hashlib.sha256(open(path, 'rb').read()).hexdigest()[:16]; to = path.replace('.json', '-phone.json'); text = json.dumps(g, separators=(',', ':')); open(to, 'w').write(text); print(f'{to}: {len(text)} bytes')
# Recorded movement keeps every number exactly.
def pack_motions(path, g):
    wide = 3 + 3 * len(g['bones']); q = np.frombuffer(base64.b64decode(g.pop('data')), '<i2').reshape(-1, wide).astype(np.int64)
    save(path, {**g, 'rows': len(q), 'packed': base64.b64encode(squeeze(columns(q))).decode()})

# Leaves out every second strand behind her temples; the fringe and the loose hair round her face stay whole. A strand is a piece whose triangles share corners, so what stays is untouched.
def thin(g, data):
    mat = next((i for i, m in enumerate(g['materials']) if m['name'] == 'hair'), None)
    for m in g['meshes']:
        for p in m['primitives']:
            if p.get('material') != mat or mat is None or p.get('targets'): continue
            get = lambda a: np.frombuffer(data[a['bufferView']], DT[a['componentType']])[:a['count'] * COLS[a['type']]].reshape(a['count'], -1)
            ia = g['accessors'][p['indices']]; tri = get(ia).reshape(-1, 3).astype(np.int64); n = g['accessors'][p['attributes']['POSITION']]['count']
            if len(tri) < 50000: continue  # already a light version
            root = np.arange(n)
            while True: # every corner takes the lowest number it is joined to
                low = root[tri].min(1); new = root.copy(); np.minimum.at(new, tri.reshape(-1), np.repeat(low, 3)); new = new[new]
                if (new == root).all(): break
                root = new
            strands, which = np.unique(root, return_inverse=True); pos = get(g['accessors'][p['attributes']['POSITION']])
            front = np.bincount(which, pos[:, 2]) / np.bincount(which) > -0.02; keep = front | (np.arange(len(strands)) * 7919 % len(strands) % 2 == 0); keep_v = keep[which]; keep_t = keep_v[tri[:, 0]]; to = np.cumsum(keep_v) - 1
            def put(a, x): a['count'] = len(x); data[a['bufferView']] = x.tobytes() + b'\0' * (-x.nbytes % 4)
            put(ia, to[tri[keep_t]].reshape(-1).astype(DT[ia['componentType']]))
            for i in set(p['attributes'].values()): put(g['accessors'][i], get(g['accessors'][i])[keep_v])
            print(f'hair: {len(strands)} strands, {len(tri)} triangles, now {keep_t.sum()}')

def pack(path):
    g = json.load(open(path))
    if 'clips' in g: return pack_motions(path, g)
    raw = base64.b64decode(g['buffers'][0]['uri'].split(',')[1]); bv = g['bufferViews']
    data = [raw[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in bv]; how = ['raw'] * len(bv)
    thin(g, data)
    morphs = {a for m in g['meshes'] for p in m['primitives'] for t in p.get('targets', []) for a in t.values()}
    for im in g['images']:
        i = im['bufferView']; p = Image.open(io.BytesIO(data[i])); most = SMALL.get(im.get('name'), MOST)
        if p.width > most: p = p.resize((most, round(most * p.height / p.width)), Image.LANCZOS)
        o = io.BytesIO(); p.save(o, 'WEBP', quality=84, method=6, exact=True, alpha_quality=88); im['mimeType'] = 'image/webp'
        if len(o.getvalue()) < len(data[i]) or p.width == most: data[i] = o.getvalue()
        how[i] = 'picture'
    assert not any('byteStride' in v for v in bv), 'interleaved shapes are not handled'
    uses = {}
    for n, a in enumerate(g['accessors']):
        if 'bufferView' in a: uses.setdefault(a['bufferView'], []).append((n, a, a['count'], a['componentType'], a['type'], a.get('byteOffset', 0)))
        if 'sparse' in a:
            s = a['sparse']; uses.setdefault(s['indices']['bufferView'], []).append((n, a, s['count'], s['indices']['componentType'], 'SCALAR', s['indices'].get('byteOffset', 0)))
            uses.setdefault(s['values']['bufferView'], []).append((n, a, s['count'], a['componentType'], a['type'], s['values'].get('byteOffset', 0)))
    shapes = bytearray()
    for i, v in enumerate(bv):
        if how[i] == 'picture': continue
        use = uses.get(i, [])
        if len(use) == 1 and use[0][5] == 0 and use[0][3] in (5123, 5126) and use[0][4] != 'MAT4':
            n, a, count, kind, shape, _ = use[0]; cols = COLS[shape]; x = np.frombuffer(data[i], '<f4' if kind == 5126 else '<u2')[:count * cols].reshape(count, cols)
            if kind == 5126:
                levels = 2047 if n in morphs else 32767; step = np.maximum(np.abs(x).max(0), 1e-9) / levels; q = np.round(x / step).astype(np.int64) # zero stays exactly zero
                how[i] = {'type': 'f32', 'count': count, 'cols': cols, 'step': [float(f'{s:.9g}') for s in step]}
            else: q = x.astype(np.int64); how[i] = {'type': 'u16', 'count': count, 'cols': cols}
            if len(data[i]) == -(-count * cols * (4 if kind == 5126 else 2) // 4) * 4 or len(data[i]) == count * cols * (4 if kind == 5126 else 2):
                shapes += columns(q); continue
            how[i] = 'raw'
        shapes += data[i]
    squeezed = squeeze(shapes); art = b''.join(d for d, h in zip(data, how) if h == 'picture')
    for v, d in zip(bv, data): v['byteLength'] = len(d); v.pop('byteOffset', None)
    g['buffers'] = []; g['packed'] = {'views': how, 'shapes': base64.b64encode(squeezed).decode(), 'pictures': base64.b64encode(art).decode()}
    save(path, g)
for path in sys.argv[1:]: pack(path)
