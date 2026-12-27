"""Turns the dog from Google DeepMind's dm_control (Apache 2.0) into Ruby: a heavy, brindle mastiff type with hanging ears.

    pip install numpy pillow scipy && pip download --no-deps dm_control && unzip dm_control-*.whl -d /tmp/dm
    python dog/convert.py /tmp/dm web/dog

Writes dog.json (shape, bones, eyelids, and which way and how long the fur grows) and coat.webp (her colours, painted here from noise).
Metres: x to her left, y up, z the way she faces.
"""
import base64, json, struct, sys
import xml.etree.ElementTree as ET
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates

src, out = Path(sys.argv[1]) / 'dm_control/suite', Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
raw = (src / 'dog_assets/dog_skin.skn').read_bytes(); at = 16
nv, nt, nf, nb = struct.unpack('4i', raw[:16])
def take(kind, n):
    global at
    a = np.frombuffer(raw, kind, n, at); at += a.nbytes; return a
turn = lambda a: a[..., [1, 2, 0]]  # their x forward, z up becomes z forward, y up
pos, uv, tri = turn(take('<f4', nv * 3).reshape(-1, 3)), take('<f4', nt * 2).reshape(-1, 2), take('<i4', nf * 3).reshape(-1, 3)
names, home, weight = [], [], np.zeros((nv, nb), np.float32)
for b in range(nb):
    names.append(take('S40', 1)[0].split(b'\0')[0].decode()); home.append(turn(take('<f4', 7)[:3])); n = int(take('<i4', 1)[0]); ids = take('<i4', n); weight[ids, b] = take('<f4', n)
assert at == len(raw)
# Which bone hangs from which, skipping the parts that carry no skin.
parent = {}
def walk(e, above):
    n = e.get('name'); here = n if n in names else above
    if n in names: parent[n] = above
    for c in e.findall('body'): walk(c, here)
walk(next(b for b in ET.parse(src / 'dog.xml').getroot().iter('body') if b.get('name') == 'torso'), None)

best = np.argsort(-weight, 1)[:, :4]; w = np.take_along_axis(weight, best, 1); w /= w.sum(1, keepdims=True)
w8 = np.round(w * 255).astype(int); w8[:, 0] += 255 - w8.sum(1)

home = np.array(home); I = {n: i for i, n in enumerate(names)}
_, same = np.unique(np.round(pos * 1e5).astype(int), axis=0, return_inverse=True); same = same.ravel()  # corners in the same place, split only by the picture's seams
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
part = lambda *n: weight[:, [I[k] for k in n]].sum(1)
def spin(axis, deg):
    a = np.array(axis, float); a /= np.linalg.norm(a); t = np.radians(deg); K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]]); return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K

# ---- sculpt ----
rest = pos.copy(); rows = uv.copy(); mouth = ((uv < 0) | (uv > 1)).any(1) | ((abs(uv[:, 0] - .475) < .01) & (abs(uv[:, 1] - .965) < .02))
# The model has its mouth open. Close it, so that opening it is a movement.
hinge = np.array([0, .686, .306]); shut = 21
P = pos + part('jaw')[:, None] * ((pos - hinge) @ spin([1, 0, 0], -shut).T + hinge - pos)
eye = np.array([.0262, .7035, .3585])
def head(p, lip=0):
    """A broad skull, a short deep muzzle and a square lip."""
    p = p.copy(); x, y, z = p.T; m = smooth(.355, .40, z)
    x = x * (1 + .36 + .46 * m); y = y + m * ((y - .69) * .46 + .006) - lip; z = np.where(z > .36, .36 + (z - .36) * .78, z)
    return np.stack([x, y, z], 1)
skull = np.clip(part('skull', 'jaw') + .7 * part('C_1') + .25 * part('C_2'), 0, 1)
upper = part('skull') * smooth(.335, .385, P[:, 2]) * smooth(.676, .652, P[:, 1]) * (.45 + .55 * smooth(.004, .02, abs(P[:, 0]))) * smooth(.468, .445, P[:, 2]) * ~mouth
S = P + skull[:, None] * (head(P, .020 * upper) - P); S[:, 0] += np.sign(S[:, 0]) * .006 * upper
# The ears stand up on the model. Hers fold forward at the root and hang.
ear_of = np.zeros(nv); up = np.array([.40, .915, .05]); up /= np.linalg.norm(up); root = np.array([.056, .716, .292])
flip = P * [1, 1, 1]; side = np.sign(P[:, 0]); flip[:, 0] = abs(P[:, 0]); rel = flip - root; h = rel @ up
isear = (h > -.004) & (flip[:, 0] > .034) & (P[:, 1] > .708) & (P[:, 2] > .255) & (P[:, 2] < .325)
long, top = 1.62, h[isear].max(); n0 = np.array([0, 0, 1.]); n0 -= up * (n0 @ up); n0 /= np.linalg.norm(n0); w0 = np.cross(up, n0)
steps = np.linspace(0, top * long * 1.02, 200); angle = 168 * smooth(-.006, .017, steps) + 6 * smooth(.02, .1, steps); turnR = [spin([.886, 0, -.464], a) for a in angle]
path = np.cumsum([R @ up for R in turnR], 0) * (steps[1] - steps[0]); start = head(root[None])[0]
k = np.where(isear)[0]; hh = np.clip(h[k], 0, None) * long; j = np.clip(np.searchsorted(steps, hh), 0, 199); u = hh / hh.max()
wide, thick = rel[k] @ w0 * (.88 + 1.75 * u * (1 - .45 * u)), rel[k] @ n0 * (1.0 - .45 * smooth(0, .3, u)); R = np.array(turnR)[j]
q = start + path[j] + (R @ w0) * wide[:, None] + (R @ n0) * thick[:, None]; q[:, 0] += .002 * smooth(0, .2, u) - .020 * u; q[:, 1] -= .007; q[:, 0] *= side[k]
b = smooth(-.004, .012, h[k])[:, None]; S[k] = S[k] * (1 - b) + q * b; ear_of[k] = b[:, 0] * u
# Then the whole body, bone by bone: wider, deeper and heavier. Skin weights blend one part into the next.
new, size = home.copy(), np.tile(np.eye(3), (nb, 1, 1))
def along(v, across, length=1): v = v / np.linalg.norm(v); return across * np.eye(3) + (length - across) * np.outer(v, v)
for n in names:
    i, s = I[n], n[-1]
    if n in ('torso',): size[i] = np.diag([1.48, 1.16, 1.02])
    elif n.startswith('L_'): size[i] = np.diag([1.52, 1.2, 1])
    elif n == 'pelvis': size[i] = np.diag([1.40, 1.1, 1.04])
    elif n.startswith('Ca_'): size[i] = np.diag([1.4, 1.4, 1]) if int(n[3:]) > 3 else np.diag([1.3, 1.15, 1])
    elif n.startswith('C_'): size[i] = np.diag([1.62, 1.05, 1.28])
    elif n in ('skull', 'jaw'): size[i] = np.eye(3) * 1.13
    else:
        new[i, 0] *= 1.24; kid = next((I[c] for c in names if parent[c] == n), None); fat = {'upper_arm': 1.34, 'lower_arm': 1.52, 'hand': 1.50, 'finger': 1.36, 'upper_leg': 1.32, 'lower_leg': 1.42, 'foot': 1.48, 'toe': 1.36, 'scapula': 1.2}[n[:-2]]
        size[i] = np.diag([fat, 1, 1.12 if n[:-2] == 'finger' else 1.18]) if n[:-2] in ('finger', 'toe') else along(home[kid] - home[i], fat) if kid is not None else np.eye(3)
# A shorter neck, held a little further forward.
base = home[I['C_7']]; new[:, 1] = np.where([n[:-2] in ('lower_arm', 'hand', 'finger', 'lower_leg', 'foot', 'toe') for n in names], home[:, 1] + .035 * smooth(.32, .02, home[:, 1]), new[:, 1])  # shorter legs
for n in ['C_6', 'C_5', 'C_4', 'C_3', 'C_2', 'C_1', 'skull', 'jaw']: d = home[I[n]] - base; new[I[n]] = base + [0, d[1] * .86, d[2] * 1.03]
near = lambda p, who: np.einsum('vb,vbk->vk', who, new[None] + np.einsum('bij,vbj->vbi', size, p[:, None] - home[None]))
W = weight / weight.sum(1, keepdims=True); V = near(S, W)
V[:, 1] -= .028 * part(*[n for n in names if n.startswith('L_')], 'pelvis', 'torso') * smooth(.46, .36, rest[:, 1]) * smooth(.12, -.02, rest[:, 2]) * smooth(-.36, -.2, rest[:, 2])  # less of a greyhound's tuck
one = np.zeros((1, nb)); one[0, I['skull']] = 1
eye_at = near(head(eye[None]), one)[0]; ear_at = near(start[None], one)[0]; ear_mid = near((start + path[70])[None], one)[0]
toe = V[part('toe_L', 'finger_L', 'toe_R', 'finger_R') > .5][:, 1].min(); V[:, 1] -= toe; new[:, 1] -= toe; eye_at[1] -= toe; ear_at[1] -= toe; ear_mid[1] -= toe
# Two bones carry each ear, so they swing when she moves her head.
for s, c in (('L', 1), ('R', -1)):
    for n, at_, above in ((f'ear_{s}', ear_at, 'skull'), (f'ear_tip_{s}', ear_mid, f'ear_{s}')):
        parent[n] = above; I[n] = len(names); names.append(n); new = np.vstack([new, at_ * [c, 1, 1]])
    on = np.where((side == c) & (ear_of > 0), 1, 0); a, b = smooth(.10, .3, ear_of) * on, smooth(.35, .75, ear_of) * on
    W = W * (1 - a)[:, None]; W = np.hstack([W, (a * (1 - b))[:, None], (a * b)[:, None]])
nb = len(names)

# ---- eyelids: where each point near the eye goes when it shuts ----
ball = .0182; lid = np.zeros((nv, 3)); mirrored = V * [1, 1, 1]; mirrored[:, 0] = abs(V[:, 0]); r = mirrored - eye_at; far = np.linalg.norm(r, axis=1); face = np.array([.55, .12, .83]); face /= np.linalg.norm(face)
flat = np.cross([0, 1, 0], face); flat /= np.linalg.norm(flat); high = np.cross(face, flat); a, b, c = r @ flat, r @ high, r @ face
close = smooth(.044, .026, far) * (W[:, I['skull']] > .3) * (c > -.012); goal = -.0085
down = np.where(b > goal, goal - b, 0) * smooth(.046, .022, abs(b - goal)) * smooth(.034, .020, abs(a)) + np.where(b <= goal, (goal - b) * .9, 0) * smooth(.016, .006, abs(b - goal)) * smooth(.022, .014, abs(a))
nb2 = b + down; depth = np.sqrt(np.clip((ball * 1.05) ** 2 - a ** 2 - nb2 ** 2, 0, None)); lid = (down[:, None] * high + np.clip(depth - c, 0, .02)[:, None] * face * smooth(.002, .008, -down)[:, None]) * close[:, None]; lid[:, 0] *= side

def normals(v):
    f = np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]]); n = np.zeros((same.max() + 1, 3))
    for k in range(3): np.add.at(n, same[tri[:, k]], f)
    return (n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12))[same]
N = normals(V)

# ---- collar: a strap round the middle of the neck ----
c0, c1 = new[I['C_5']], new[I['C_3']]; mid = c0 * .72 + c1 * .28 + [0, -.03, .012]; ax = np.array([0, .80, .60]); ax /= np.linalg.norm(ax); left = np.array([1., 0, 0]); fwd = np.cross(left, ax)
neck = (part(*[n for n in names[:57] if n.startswith('C_')], 'skull', 'jaw', 'torso') > .5); rel = V - mid; high_ = rel @ ax; A = np.arctan2(rel @ left, rel @ fwd); rad = np.hypot(rel @ left, rel @ fwd); ring = 72; prof = [(-.0135, -.010), (-.0135, .0055), (-.011, .0068), (.011, .0068), (.0135, .0055), (.0135, -.010)]
CV, CT, CW = [], [], []
angles = np.linspace(-np.pi, np.pi, ring, endpoint=False); pick = [np.where(neck & (abs(high_) < .034) & (abs(np.angle(np.exp(1j * (A - t)))) < .16) & (rad < .16))[0] for t in angles]
rr = np.array([np.percentile(rad[p], 97) + .008 if len(p) else np.nan for p in pick]); rr = np.interp(np.arange(ring), np.where(~np.isnan(rr))[0], rr[~np.isnan(rr)], period=ring); rr = np.real(np.fft.ifft(np.fft.fft(rr) * (abs(np.fft.fftfreq(ring) * ring) < 3)))
for t, r0, p in zip(angles, rr, pick):
    ww = W[p].mean(0) if len(p) else ww
    for hh_, out_ in prof: CV.append(mid + ax * hh_ + (left * np.sin(t) + fwd * np.cos(t)) * (r0 + out_)); CW.append(ww)
m = len(prof)
for i in range(ring):
    for j in range(m): a, b, c, d = i * m + j, i * m + (j + 1) % m, (i + 1) % ring * m + j, (i + 1) % ring * m + (j + 1) % m; CT += [[a, b, c], [b, d, c]]
CV, CT, CW = np.array(CV), np.array(CT), np.array(CW); CW = sum(np.roll(CW, k * m, 0) for k in range(-9, 10)) / 19; front = mid + fwd * (rr[ring // 2] + .007)

# ---- paint ----
SIZE = 2048; rng = np.random.default_rng(7)
def noise(p, freq, octaves=3, seed=0):
    g = np.random.default_rng(seed).random((32, 32, 32)); out = 0; amp = .5; p = p * freq + seed * 3.7
    for _ in range(octaves): out = out + amp * map_coordinates(g, (p % 32).T, order=1, mode='grid-wrap'); p = p * 2.03 + 5.1; amp *= .5
    return out / (1 - .5 ** octaves)
image, who = np.zeros((SIZE, SIZE, 3), np.float32), np.full((SIZE, SIZE), -1, np.int32); bary = np.zeros((SIZE, SIZE, 3), np.float32)
px = np.stack([rows[:, 0] % 1 * SIZE - .5, (1 - rows[:, 1]) % 1 * SIZE - .5], 1)
for f, t in enumerate(tri):
    if mouth[t].any(): continue
    a, b, c = px[t]; lo, hi = np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1, np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1
    if (hi - lo).max() > 500: continue
    lo = np.clip(lo, 0, SIZE - 1); hi = np.clip(hi, 0, SIZE - 1); X, Y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if abs(d) < 1e-9: continue
    v = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / d; w = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / d; ok = (v > -.02) & (w > -.02) & (v + w < 1.02)
    who[Y[ok], X[ok]] = f; bary[Y[ok], X[ok]] = np.stack([1 - v[ok] - w[ok], v[ok], w[ok]], 1)
on = who >= 0; T, B = tri[who[on]], bary[on][..., None]; mix = lambda a: (a[T] * B).sum(1) if a.ndim > 1 else (a[T] * B[..., 0]).sum(1)
p, n, v = mix(P.astype(np.float64)), mix(N), mix(V); limbs = mix(part(*[f'{l}_{s}' for l in ('upper_arm', 'lower_arm', 'hand', 'finger', 'upper_leg', 'lower_leg', 'foot', 'toe') for s in 'LR'])); hd = mix(part('skull', 'jaw')); ear = mix(ear_of); neckish = mix(part(*[n for n in names[:57] if n.startswith('C_')])); tail = mix(part(*[n for n in names[:57] if n.startswith('Ca_')])); paws = mix(part('finger_L', 'finger_R', 'toe_L', 'toe_R'))
warp = np.stack([noise(p, 9, 2, 1), noise(p, 9, 2, 2), noise(p, 9, 2, 3)], 1) - .5; q = p + warp * [.02, .03, .05]
# Stripes run down her sides, round her legs, and break up into flecks on her face.
body = noise(q * [13, 11, 84], 1, 3, 4); leg = noise(q * [26, 74, 30], 1, 3, 5); face_ = noise(q * [66, 44, 60], 1, 3, 6); g = np.clip(limbs * 1.2, 0, 1); f_ = np.clip(hd * 1.3, 0, 1)
stripe = body * (1 - g) * (1 - f_) + leg * g * (1 - f_) + face_ * f_
stripe = stripe + (noise(q * [150, 60, 150], 1, 2, 8) - .5) * .34 + (noise(q, 7, 2, 9) - .5) * .22
shade = -.01 + .03 * f_ + .05 * np.clip(neckish, 0, 1) + .035 * smooth(0, .22, p[:, 2]) * (1 - f_) + .05 * g + .035 * smooth(.45, .53, p[:, 1]) + .05 * smooth(.2, .8, ear) + .04 * tail
dark = .93 * smooth(.38, .68, stripe + shade)
light = np.array([.215, .110, .050]) * (1 + .55 * smooth(.40, .30, p[:, 1]) * (1 - g))[:, None] * (.78 + .44 * noise(p, 14, 2, 11))[:, None]; red = np.array([.165, .070, .027]); light = light * (1 - .5 * f_[:, None]) + red * .5 * f_[:, None]
black = np.array([.021, .0125, .0085]); C = light * (1 - dark[:, None]) + black * dark[:, None]
def lay(mask, colour): global C; C = C * (1 - mask[:, None]) + np.array(colour) * mask[:, None]
edge = (noise(p, 60, 3, 12) - .5)
lay(.86 * smooth(.385, .440, p[:, 2] + edge * .07 + .25 * np.clip(.66 - p[:, 1], 0, .05)) * f_, [.013, .009, .0075])  # muzzle
ex = np.linalg.norm(p * [1, 1, 1] * [np.sign(1), 1, 1] - np.stack([np.sign(p[:, 0]) * eye[0], np.full(len(p), eye[1]), np.full(len(p), eye[2])], 1), axis=1); lay(.8 * smooth(.027, .016, ex + edge * .010), [.012, .008, .0065])
lay(.75 * smooth(.25, .9, ear), [.030, .015, .010])
chest = smooth(.050, .030, np.hypot(p[:, 0] * .95, (p[:, 1] - .400 - .45 * abs(p[:, 0])) * 1.9) + edge * .055) * smooth(.185, .215, p[:, 2]) * (n[:, 2] > .1); lay(.96 * chest, [.40, .345, .29])
chin = smooth(.020, .011, np.hypot(p[:, 0], (p[:, 2] - .405) * .55) + edge * .018) * smooth(-.2, -.6, n[:, 1]) * mix(part('jaw')); lay(.92 * chin, [.36, .31, .26]); lay(.45 * smooth(.6, 1, paws), black)
# Fine hairs, combed the way the coat lies.
grain = noise(p * [900, 700, 160], 1, 2, 13) * (1 - g) + noise(p * [900, 170, 900], 1, 2, 14) * g; C *= (.62 + .76 * grain)[:, None]
old = np.asarray(Image.open(src / 'dog_assets/skin_texture.png').convert('RGB').resize((SIZE, SIZE), Image.BICUBIC)).astype(np.float32)[on] / 255
nose = (np.isin(who[on], np.where((rest[tri][:, :, 2].min(1) > .4535) & (rest[tri][:, :, 1].min(1) > .655))[0])) * (old[:, 0] - old[:, 1] > .22); island = (p[:, 2] > .4525) & (p[:, 1] > .655) & (abs(p[:, 0]) < .0155); lay(island * 1., [.011, .010, .010])
lay(.7 * (smooth(.4, .9, ear) * 0 + ((n[:, 0] * np.sign(p[:, 0]) < -.2) & (ear > .12))), [.060, .030, .022])  # inside of the ears
image[on] = C; i = distance_transform_edt(~on, return_distances=False, return_indices=True); image = image[i[0], i[1]]
srgb = np.where(image < .0031308, image * 12.92, 1.055 * np.clip(image, 1e-6, 1) ** (1 / 2.4) - .055); Image.fromarray((np.clip(srgb, 0, 1) * 255 + .5).astype(np.uint8)).save(out / 'coat.webp', quality=86, method=6)

# ---- fur: how long, and which way it lies ----
lie = np.tile([0, -.45, -1.], (nv, 1)); g = np.clip(part(*[f'{l}_{s}' for l in ('upper_arm', 'lower_arm', 'hand', 'lower_leg', 'foot') for s in 'LR']), 0, 1)[:, None]; lie = lie * (1 - g) + np.array([0, -1, -.25]) * g; e = (ear_of > .1)[:, None]; lie = np.where(e, [0, -1, -.1], lie)
lie = lie - N * (lie * N).sum(1, keepdims=True); lie /= np.maximum(np.linalg.norm(lie, axis=1, keepdims=True), 1e-6)
nosey = (rest[:, 2] > .4515) & (rest[:, 1] > .653); d_eye = np.linalg.norm(mirrored - eye_at, axis=1)
fur = np.where(mouth | nosey, 0, 1.) * (1 - .55 * part('skull', 'jaw')) * (1 - .5 * part('finger_L', 'finger_R', 'toe_L', 'toe_R')) * smooth(ball * .95, ball * 1.7, d_eye) * smooth(.0, .02, V[:, 1])
for a in (fur,): m_ = np.full(same.max() + 1, 9.); np.minimum.at(m_, same, a); fur = m_[same]
# What kind of surface: 0 coat, 1 wet nose, 2 inside the mouth.
kind = np.where(mouth, 2, np.where(nosey & (abs(rest[:, 0]) < .017), 1, 0)); tongue = mouth & (part('jaw') > .5) & (rest[:, 1] > .612) & (abs(rest[:, 0]) < .021) & (rest[:, 2] < .43); kind = np.where(tongue, 3, kind)

# ---- write ----
def pack(who):
    best = np.argsort(-who, 1)[:, :4]; w = np.take_along_axis(who, best, 1); w = w / w.sum(1, keepdims=True); w = np.round(w * 255).astype(int); w[:, 0] += 255 - w.sum(1); return best.astype(np.uint8), w.astype(np.uint8)
b64 = lambda a: base64.b64encode(a.tobytes()).decode(); lo, span = V.min(0), np.ptp(V, 0); q16 = lambda v: np.round((v - lo) / span * 65535).astype('<u2')
i8 = lambda a, extra: np.hstack([np.round(np.clip(a, -1, 1) * 127), np.round(extra)[:, None]]).astype(np.int8); joint, share = pack(W); LID = .024
cj, cw = pack(CW); ctri = CT
json.dump({
    'credit': 'Shape and skeleton from dm_control, Google DeepMind (Apache 2.0), reshaped by dog/convert.py',
    'bones': [{'name': n, 'parent': names.index(parent[n]) if parent[n] else -1, 'at': [round(float(x), 5) for x in new[i]]} for i, n in enumerate(names)],
    'lo': lo.tolist(), 'size': span.tolist(), 'position': b64(q16(V)), 'normal': b64(i8(N, kind)), 'lie': b64(i8(lie, fur * 127)), 'lid': b64(i8(lid / LID, kind * 0)), 'lidSize': LID,
    'uv': b64(np.round(np.stack([rows[:, 0] % 1, (1 - rows[:, 1]) % 1], 1) * 65535).astype('<u2')), 'joint': b64(joint), 'weight': b64(share), 'index': b64(tri.astype('<u2')),
    'eye': {'at': eye_at.tolist(), 'r': ball, 'face': face.tolist()}, 'jawHinge': None,
    'collar': {'position': b64(CV.astype('<f4')), 'joint': b64(cj), 'weight': b64(cw), 'index': b64(ctri.astype('<u2')), 'front': front.tolist()},
}, open(out / 'dog.json', 'w'), separators=(',', ':'))
if '--check' in sys.argv: np.savez('/tmp/dog.npz', pos=V, uv=np.stack([rows[:, 0] % 1, rows[:, 1] % 1], 1), tri=tri, normal=N, home=new, lid=lid, eye=eye_at, ball=ball, cv=CV, ct=CT, kind=kind, face=face)
