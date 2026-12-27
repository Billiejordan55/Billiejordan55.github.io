# Compares a converted stand-in (made with legs 1.0) with the character it came from. Prints the largest and typical distances in millimetres.
#   python unreal/check.py assets/character-web.glb /tmp/standin/out.glb
import json, struct, sys
import numpy as np
def load(path):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; g = json.loads(b[20:20 + n]); data = b[28 + n:]
    def at(a): v = g['bufferViews'][a['bufferView']]; return v.get('byteOffset', 0) + a.get('byteOffset', 0)
    def read(i):
        x = g['accessors'][i]; r = np.frombuffer(data, '<f4', x['count'] * 3, at(x)).reshape(-1, 3).copy() if 'bufferView' in x else np.zeros((x['count'], 3))
        if 'sparse' in x: s = x['sparse']; r[np.frombuffer(data, {5121: 'u1', 5123: '<u2', 5125: '<u4'}[s['indices']['componentType']], s['count'], at(s['indices']))] = np.frombuffer(data, '<f4', s['count'] * 3, at(s['values'])).reshape(-1, 3)
        return r
    out = {}
    for m in g['meshes']:
        for p in m['primitives']: k = g['materials'][p['material']]['name']; P = read(p['attributes']['POSITION']); out[k + (('L' if P[:, 0].mean() > 0 else 'R') if k == 'eyes' else '')] = P, {n: read(t['POSITION']) for n, t in zip(m.get('extras', {}).get('targetNames', []), p.get('targets', []))}
    return out
a, b = load(sys.argv[1]), load(sys.argv[2]); bad = 0
for k in ('skin', 'lashes', 'eyesL', 'eyesR', 'hands'):
    d = np.linalg.norm(a[k][0] - b[k][0], axis=1) * 1000; print(f'{k}: at rest, worst {d.max():.2f} mm, typical {np.median(d):.3f} mm'); bad |= np.median(d) > 0.1
    s = {n: np.linalg.norm(a[k][1][n] - t, axis=1).max() * 1000 for n, t in b[k][1].items() if n in a[k][1] and not n.startswith('viseme') and n != 'jawOpen' and np.abs(a[k][1][n]).max() > 1e-4}
    if s: w = max(s, key=s.get); print(f'   {len(s)} expressions compared, worst {w} {s[w]:.2f} mm'); bad |= s[w] > 0.5
t = b['skin'][1]['jawOpen']; print(f"jaw, moved by its joint: chin drops {-t[:, 1].min() * 1000:.1f} mm"); bad |= t[:, 1].min() > -0.005
sys.exit(int(bad))
