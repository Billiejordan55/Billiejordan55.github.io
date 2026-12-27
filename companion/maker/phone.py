# Phone copies of the creator's pictures and body, at half the size or less: python maker/phone.py web/maker
import base64, hashlib, io, json, os, sys
from PIL import Image
D = sys.argv[1]
def smaller(im, most, quality):
    k = min(1, most / max(im.size)); im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS); b = io.BytesIO(); im.save(b, 'WEBP', quality=quality, method=6, alpha_quality=85); return b.getvalue()
for name, most in {'marks': 512, 'fine': 1024, 'strands': 512, 'iris': 512, **{f'face-{i}': 1024 for i in range(9)}}.items(): open(f'{D}/{name}-phone.webp', 'wb').write(smaller(Image.open(f'{D}/{name}.webp'), most, 82))
g = json.load(open(f'{D}/body.json')); g['of'] = hashlib.sha256(open(f'{D}/body.json', 'rb').read()).hexdigest()[:16]; buf = base64.b64decode(g['buffers'][0]['uri'].split(',')[1]); pics = {im['bufferView']: im['name'] for im in g['images']}; out = bytearray()
for i, v in enumerate(g['bufferViews']):
    d = buf[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]
    if i in pics: d = smaller(Image.open(io.BytesIO(d)), 512, 80)
    out += b'\0' * (-len(out) % 4); v['byteOffset'], v['byteLength'] = len(out), len(d); out += d
g['buffers'] = [{'byteLength': len(out), 'uri': 'data:application/octet-stream;base64,' + base64.b64encode(bytes(out)).decode()}]; json.dump(g, open(f'{D}/body-phone.json', 'w'), separators=(',', ':'))
print({f: os.path.getsize(f'{D}/{f}') for f in sorted(os.listdir(D)) if 'phone' in f})
