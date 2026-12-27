# Makes the smaller copy of a character that phones download. Names, meshes, materials and face shapes stay the same.
#   python avatar/pack-phone.py web/character.json web/motions.json web/you/*n.json web/you/*-motions.json   (writes character-phone.json and so on beside them)
# Pictures are halved; shapes are stored as whole numbers, at most 0.03 mm out. src/renderer/unpack.js opens it. Needs pillow and numpy.
# Run it again whenever one of those files changes.
import base64, hashlib, io, json, sys, zlib
import numpy as np
from PIL import Image
SMALL = {'eye': 512, 'lashes': 512, 'legs': 512, 'hands': 512, 'hands_normal': 512, 'body_normal': 512, 'brocade_orm': 512, 'brocade_normal': 1024, 'head_normal': 512}; MOST = 1024
COLS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}

def squeeze(shapes): z = zlib.compressobj(9, zlib.DEFLATED, -15); return z.compress(bytes(shapes)) + z.flush()
def columns(q): # each column on its own, as steps from one row to the next, low bytes and then high ones
    d = (np.diff(q, axis=0, prepend=0) & 65535).T.reshape(-1); return (d & 255).astype('u1').tobytes() + (d >> 8).astype('u1').tobytes()
# `of` names the full version it was made from, so a test can tell when a copy is out of date.
def save(path, g): g['of'] = hashlib.sha256(open(path, 'rb').read()).hexdigest()[:16]; to = path.replace('.json', '-phone.json'); text = json.dumps(g, separators=(',', ':')); open(to, 'w').write(text); print(f'{to}: {len(text)} bytes')
# Recorded movement keeps every number exactly.
def pack_motions(path, g):
    wide = 3 + 3 * len(g['bones']); q = np.frombuffer(base64.b64decode(g.pop('data')), '<i2').reshape(-1, wide).astype(np.int64)
    save(path, {**g, 'rows': len(q), 'packed': base64.b64encode(squeeze(columns(q))).decode()})

def pack(path):
    g = json.load(open(path))
    if 'clips' in g: return pack_motions(path, g)
    raw = base64.b64decode(g['buffers'][0]['uri'].split(',')[1]); bv = g['bufferViews']
    data = [raw[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in bv]; how = ['raw'] * len(bv)
    morphs = {a for m in g['meshes'] for p in m['primitives'] for t in p.get('targets', []) for a in t.values()}
    for im in g['images']:
        i = im['bufferView']; p = Image.open(io.BytesIO(data[i])); most = SMALL.get(im['name'], MOST)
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
            if len(data[i]) == count * cols * (4 if kind == 5126 else 2):
                shapes += columns(q); continue
            how[i] = 'raw'
        shapes += data[i]
    squeezed = squeeze(shapes); art = b''.join(d for d, h in zip(data, how) if h == 'picture')
    for v, d in zip(bv, data): v['byteLength'] = len(d); v.pop('byteOffset', None)
    g['buffers'] = []; g['packed'] = {'views': how, 'shapes': base64.b64encode(squeezed).decode(), 'pictures': base64.b64encode(art).decode()}
    save(path, g)
for path in sys.argv[1:]: pack(path)
