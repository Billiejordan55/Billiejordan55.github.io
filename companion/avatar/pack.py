# Shrinks the avatar for the web: pictures become WebP, and the file becomes the JSON the page loads.
#   python avatar/pack.py assets/character.glb assets/character-web.glb && node glb-to-gltf.mjs
import io, json, struct, sys
from PIL import Image
LIMIT = {'face': (2048, 90), 'face_normal': (1024, 88), 'hair': (2048, 86), 'eye': (1024, 92), 'brocade': (2048, 82), 'brocade_normal': (1024, 86), 'brocade_orm': (1024, 80), 'hands': (1024, 84), 'hands_normal': (1024, 84), 'body_normal': (1024, 84), 'legs': (1024, 82), 'lashes': (1024, 90)}
b = open(sys.argv[1], 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; g = json.loads(b[20:20 + n]); data = b[28 + n:]
views = [data[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in g['bufferViews']]
for im in g['images']:
    size, q = LIMIT[im['name']]; p = Image.open(io.BytesIO(views[im['bufferView']])); p = p.resize((size, round(size * p.height / p.width)), Image.LANCZOS) if p.width > size else p
    o = io.BytesIO(); p.save(o, 'WEBP', quality=q, method=6, exact=True, alpha_quality=90); views[im['bufferView']] = o.getvalue(); im['mimeType'] = 'image/webp'
for t in g['textures']: t.setdefault('extensions', {})['EXT_texture_webp'] = {'source': t.pop('source')} if 'source' in t else t['extensions']['EXT_texture_webp']
g['extensionsUsed'] = sorted({*g.get('extensionsUsed', []), 'EXT_texture_webp'}); g['extensionsRequired'] = sorted({*g.get('extensionsRequired', []), 'EXT_texture_webp'})
out = bytearray()
for v, d in zip(g['bufferViews'], views): v['byteOffset'] = len(out); v['byteLength'] = len(d); out += d + b'\0' * (-len(d) % 4)
g['buffers'] = [{'byteLength': len(out)}]; j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
open(sys.argv[2], 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(out)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(out), 0x004E4942) + out)
