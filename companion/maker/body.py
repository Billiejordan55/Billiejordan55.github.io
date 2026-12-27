# The body the creator's characters use: Mira's first body without her face, hair and lashes, so the store's clothes fit them. It is a copy, so a new Mira doesn't change them.
#   python maker/body.py web/character.json web/maker/body.json
import base64, json, sys
g = json.load(open(sys.argv[1])); buf = base64.b64decode(g['buffers'][0]['uri'].split(',')[1]); GONE = {'skin', 'hair', 'lashes'}
name = lambda n: g['materials'][g['meshes'][n['mesh']]['primitives'][0]['material']]['name']
for n in g['nodes']:
    if 'mesh' in n and name(n) in GONE: n.pop('mesh'); n.pop('skin', None)
use = {k: [] for k in ('meshes', 'materials', 'textures', 'images', 'accessors', 'bufferViews')}
def keep(kind, i):
    if i not in use[kind]: use[kind].append(i)
    return use[kind].index(i)
def textures(o):  # every { index } inside a material is a texture
    if isinstance(o, dict): return {k: ({**v, 'index': keep('textures', v['index'])} if isinstance(v, dict) and 'index' in v else textures(v)) for k, v in o.items()}
    return o
for n in g['nodes']:
    if 'mesh' in n: n['mesh'] = keep('meshes', n['mesh'])
meshes = [json.loads(json.dumps(g['meshes'][i])) for i in use['meshes']]
for m in meshes:
    for p in m['primitives']: p['material'] = keep('materials', p['material']); p['indices'] = keep('accessors', p['indices']); p['attributes'] = {k: keep('accessors', v) for k, v in p['attributes'].items()}; assert not p.get('targets')
for s in g['skins']: s['inverseBindMatrices'] = keep('accessors', s['inverseBindMatrices'])
materials = [textures(g['materials'][i]) for i in use['materials']]; tex = [json.loads(json.dumps(g['textures'][i])) for i in use['textures']]
for t in tex:
    if 'source' in t: t['source'] = keep('images', t['source'])
    for e in t.get('extensions', {}).values(): e['source'] = keep('images', e['source'])
images = [dict(g['images'][i]) for i in use['images']]; acc = [dict(g['accessors'][i]) for i in use['accessors']]
for a in acc + images: a['bufferView'] = keep('bufferViews', a['bufferView'])
out, views = bytearray(), []
for i in use['bufferViews']: v = dict(g['bufferViews'][i]); o = v.get('byteOffset', 0); out += b'\0' * (-len(out) % 4); d = buf[o:o + v['byteLength']]; v['byteOffset'] = len(out); out += d; views.append(v)
g.update(meshes=meshes, materials=materials, textures=tex, images=images, accessors=acc, bufferViews=views, buffers=[{'byteLength': len(out), 'uri': 'data:application/octet-stream;base64,' + base64.b64encode(bytes(out)).decode()}])
json.dump(g, open(sys.argv[2], 'w'), separators=(',', ':')); print(round(len(out) / 1e6, 2), 'MB', [m['name'] for m in materials])
