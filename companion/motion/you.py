# Makes the recordings for the user's own character (web/you/man-motions.json and woman-motions.json) from Microsoft Rocketbox (MIT).
#   python motion/you.py read <Rocketbox checkout> /tmp/you man|woman [part parts]     (slow: opens each recording in Blender)
#   python motion/you.py write /tmp/you web/you man|woman
import base64, glob, json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from convert import BONES, ORDER, HERE, turns

WHO = {'man': ('m', 'Male_Adult_07'), 'woman': ('f', 'Female_Adult_14')}
LIST = [l.split('#')[0].split() for l in open(f'{HERE}/you.txt')]; LIST = [l for l in LIST if l]

def read(src, out, who, part=0, parts=1):
    import bpy
    out = f'{out}/{who}'; os.makedirs(out, exist_ok=True); sex, avatar = WHO[who]
    files = [('rest', f'{src}/Assets/Avatars/Adults/{avatar}/Export/{avatar}_facial.fbx')] + [(l[0], f) for l in LIST for f in glob.glob(f'{src}/Assets/Animations/*/{sex}_{l[0]}.max.fbx')[:1]]
    for name, f in files[part::parts]:
        if os.path.exists(f'{out}/{name}.npy'): continue
        bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=f)
        a = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); names = ['Bip01 ' + b for b in BONES]
        for o in list(bpy.data.objects):
            if o.type == 'MESH': bpy.data.objects.remove(o)
        if name == 'rest': M = [[a.matrix_world @ a.data.bones[b].matrix_local for b in names]]
        else:
            r = a.animation_data.action.frame_range; M = []
            for i in range(int(r[0]), int(r[1]) + 1): bpy.context.scene.frame_set(i); w = a.matrix_world.copy(); M.append([w @ a.pose.bones[b].matrix for b in names])
        np.save(f'{out}/{name}.npy', np.array(M, np.float32))

def write(src, out, who):
    src = f'{src}/{who}'; os.makedirs(out, exist_ok=True); rest = np.load(f'{src}/rest.npy'); clips = {}; data = bytearray()
    for name, lo, hi, rate, *more in LIST:
        lo, hi, rate = float(lo), float(hi), float(rate); f = f'{src}/{name}.npy'
        if not os.path.exists(f): print('no recording:', who, name); continue
        M = np.load(f)[int(lo * 30):int(hi * 30) + 1]; hips, q, feet = turns(M, rest); stride = 0
        if 'loop' in more:
            # The recording is one full stride, stored on the spot with its length.
            stride = float(hips[-1, 2] - hips[0, 2]); hips[:, 2] -= hips[0, 2] + np.linspace(0, stride, len(hips)); print(who, name, round(stride / ((len(q) - 1) / 30), 2), 'metres a second')
        elif 'sit' in more: hips[:, 2] -= .45
        n = max(2, int(round((len(q) - 1) / 30 * rate)) + 1); t = np.linspace(0, len(q) - 1, n); i = np.minimum(t.astype(int), len(q) - 2); f = (t - i)[:, None]
        hips = hips[i] * (1 - f) + hips[i + 1] * f; b = q[i + 1] * np.where((q[i] * q[i + 1]).sum(-1, keepdims=True) < 0, -1, 1); p = q[i] * (1 - f[..., None]) + b * f[..., None]
        p /= np.linalg.norm(p, axis=-1, keepdims=True); p *= np.where(p[..., 3:] < 0, -1, 1)
        frame = np.concatenate([np.clip(hips * 8000, -32767, 32767), (p[..., :3] * 32767).reshape(n, -1)], 1).round().astype('<i2')
        clips[name] = [len(data) // frame[0].nbytes, n, round((n - 1) / ((len(q) - 1) / 30), 3)] + ([round(stride, 3)] if stride else []); data += frame.tobytes()
        if '-v' in sys.argv: print(f'{who} {name:26} {(n - 1) / clips[name][2]:5.1f}s hips {hips[0].round(2)} to {hips[-1].round(2)}')
    json.dump({'bones': ORDER, 'clips': clips, 'data': base64.b64encode(bytes(data)).decode()}, open(f'{out}/{who}-motions.json', 'w'), separators=(',', ':'))
    print(who, len(clips), 'clips', os.path.getsize(f'{out}/{who}-motions.json') // 1000, 'KB')

if __name__ == '__main__':
    if sys.argv[1] == 'read': read(*sys.argv[2:5], *map(int, sys.argv[5:7]))
    else: write(*sys.argv[2:5])
