# Paints the two skies as panoramas, in linear light: python places/sky.py <work folder>
# The clear sky comes from Blender's own model of the atmosphere. The clouds are worked out here, by following each line of sight through them.
#   pip install bpy numba numpy opencv-python-headless pillow
import bpy, math, os, sys
import numpy as np, cv2
from numba import njit, prange

TMP = sys.argv[1]; os.makedirs(TMP, exist_ok=True); W, H = 4096, 2048; R = 6.36e6
# u 0.5 looks along -z, u grows toward +x, and v 0 is straight up. renderer/places.js reads it the same way.
SKIES = {
    'beach': dict(sun=(24, 4.2), gain=.95, cover=.46, base=1700, thick=650, size=1500, stretch=2.0, cirrus=.5, seed=5),
    'cafe': dict(sun=(-38, -1.6), gain=1.0, cover=.46, base=2600, thick=420, size=1700, stretch=2.6, cirrus=.5, seed=11),
}
def clear(name, az, el):
    bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = 4
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; t = w.node_tree; s = t.nodes.new('ShaderNodeTexSky')
    s.sky_type = 'MULTIPLE_SCATTERING'; s.sun_disc = False; s.sun_elevation = math.radians(el); s.sun_rotation = math.radians(az); s.air_density = 1; s.aerosol_density = 1.2; s.ozone_density = 1.6
    t.links.new(s.outputs[0], t.nodes['Background'].inputs[0])
    cd = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', cd); S.collection.objects.link(cam); S.camera = cam; cd.type = 'PANO'; cd.panorama_type = 'EQUIRECTANGULAR'; cam.rotation_euler = (math.pi / 2, 0, 0) # looks along Blender's +y, the app's -z
    S.render.resolution_x, S.render.resolution_y = 1024, 512; S.render.image_settings.file_format = 'OPEN_EXR'; S.view_settings.view_transform = 'Standard'; S.render.filepath = f'{TMP}/clear-{name}.exr'; bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(S.render.filepath); a = np.empty(1024 * 512 * 4, np.float32); im.pixels.foreach_get(a); return a.reshape(512, 1024, 4)[::-1, :, :3].copy()

@njit(cache=True, fastmath=True)
def rnd(x, y, z, s):
    n = np.uint32(x) * np.uint32(374761393) + np.uint32(y) * np.uint32(668265263) + np.uint32(z) * np.uint32(2147483647) + np.uint32(s) * np.uint32(1274126177)
    n = np.uint32(n ^ (n >> np.uint32(13))) * np.uint32(1274126177); return np.uint32(n ^ (n >> np.uint32(16))) / 4294967295.0
@njit(cache=True, fastmath=True)
def noise(x, y, z, s):
    a, b, c = math.floor(x), math.floor(y), math.floor(z); u, v, w = x - a, y - b, z - c; u, v, w = u * u * (3 - 2 * u), v * v * (3 - 2 * v), w * w * (3 - 2 * w); a, b, c = int(a), int(b), int(c); t = 0.0
    for i in range(2):
        for j in range(2):
            for k in range(2): t += rnd(a + i, b + j, c + k, s) * (u if i else 1 - u) * (v if j else 1 - v) * (w if k else 1 - w)
    return t
@njit(cache=True, fastmath=True)
def fbm(x, y, z, s, n):
    t, a = 0.0, .5
    for i in range(n): t += a * noise(x, y, z, s + i); x, y, z, a = x * 2.03 + 7.1, y * 2.01 + 3.3, z * 2.02 + 1.7, a * .5
    return t / (1 - .5 ** n)
@njit(cache=True, fastmath=True)
def thickness(x, h, z, cover, size, stretch, seed, n):  # how dense the cloud is at a point, with h from 0 at its base to 1 at its top
    if h <= 0 or h >= 1: return 0.0
    big = fbm(x / size / stretch, h * .35, z / size, seed, n); patches = noise(x / 14000, 0, z / 9000, seed + 40)
    shape = min(1.0, h * 6) * (1 - h) ** .6; return max(0.0, (big - (1 - cover) - .10 * (patches - .5) * 2) * 6.0) * shape
@njit(cache=True, fastmath=True)
def shell(y, h): return -R * y + math.sqrt((R * y) ** 2 + 2 * R * h + h * h)
@njit(parallel=True, cache=True, fastmath=True)
def clouds(W, H, low, sun, cover, base, thick, size, stretch, cirrus, seed, red):
    """For each direction: how much of the sky still shows, how much sunlight the cloud sends, and how much sky light."""
    out = np.zeros((low, W, 4), np.float32)
    for j in prange(low):
        el = (0.5 - (j + .5) / H) * math.pi
        for i in range(W):
            az = ((i + .5) / W - .5) * 2 * math.pi; x, y, z = math.sin(az) * math.cos(el), math.sin(el), -math.cos(az) * math.cos(el)
            y = max(y, .006)
            mu = x * sun[0] + y * sun[1] + z * sun[2]; phase = .22 + 1.9 * (.55 * (1 - .72 ** 2) / (1 + .72 ** 2 - 2 * .72 * mu) ** 1.5 + .45 * (1 - .15 ** 2) / (1 + .15 ** 2 + 2 * .15 * mu) ** 1.5) * .35
            clear, lit, amb = 1.0, 0.0, 0.0; a, b = shell(y, base), shell(y, base + thick); n = 44; step = (b - a) / n; t = a + step * rnd(i, j, 1, 9)
            if a < 90000:
                for k in range(n):
                    px, pz = x * t, z * t; h = (y * t + t * t / (2 * R) - base) / thick; d = thickness(px, h, pz, cover, size, stretch, seed, 6)
                    if d > .004:
                        shade = 0.0
                        for q in range(1, 6): s = 90.0 * q * q * .5; shade += thickness(px + sun[0] * s, h + max(sun[1], .02) * s / thick, pz + sun[2] * s, cover, size, stretch, seed, 4) * 90.0 * q
                        ext = d * .0035; cut = math.exp(-ext * min(step, 260.0)); glow = .72 * math.exp(-shade * .0035) + .28 * math.exp(-shade * .0008)
                        lit += clear * (1 - cut) * glow * phase; amb += clear * (1 - cut) * (.45 + .55 * h); clear *= cut
                        if clear < .02: break
                    t += step
            far = math.exp(-a / 42000); hold = 1 - (1 - clear) * far; lit *= far; amb *= far
            # Thin ice cloud much higher up, combed out by the wind.
            c = shell(y, 8500.0)
            if c < 160000:
                cx, cz = x * c / 1000, z * c / 1000; wx = fbm(cx * .05, 3, cz * .05, seed + 60, 3) * 9; wz = fbm(cx * .05, 8, cz * .05, seed + 70, 3) * 9
                v = fbm((cx * .8 + cz * .6 + wx) * .045, 1, (cz * .8 - cx * .6 + wz) * .32, seed + 80, 6); m = noise(cx * .03, 0, cz * .03, seed + 90); v = max(0.0, v - .50 + .22 * (m - .5)) * 3.2 * cirrus * math.exp(-c / 60000)
                v = min(v, .7); lit += hold * v * phase * .75; amb += hold * v * .25; hold *= 1 - v * .5
            out[j, i, 0], out[j, i, 1], out[j, i, 2] = hold, lit, amb
    return out

if __name__ == '__main__':
    for name, o in SKIES.items():
        if len(sys.argv) > 2 and name not in sys.argv[2:]: continue
        az, el = map(math.radians, o['sun']); sky = cv2.resize(clear(name, *o['sun']), (W, H), interpolation=cv2.INTER_CUBIC).clip(0); up = H // 2 + 4
        sky[H // 2 - 6:] = sky[H // 2 - 8]; sky /= np.percentile(sky[H // 4:H // 2 - 20].max(-1), 60); sky *= .55 * o['gain']
        light = np.array([math.sin(az) * math.cos(max(el, .02)), math.sin(max(el, .02)), -math.cos(az) * math.cos(max(el, .02))])
        c = cv2.GaussianBlur(clouds(W, H, up, light, o['cover'], o['base'], o['thick'], o['size'], o['stretch'], o['cirrus'], o['seed'], 0.0), (0, 0), .7)
        sun = np.array([1.9, .74, .27]) if name == 'beach' else np.array([1.2, .36, .27]); amb = sky[H // 8:H // 2].mean((0, 1)) * (1.05 if name == 'beach' else .8)
        sky[:up] = sky[:up] * c[..., :1] + c[..., 1:2] * sun + c[..., 2:3] * amb
        sky[H // 2 - 3:] = cv2.GaussianBlur(sky[H // 2 - 14:H // 2 - 4].mean(0, keepdims=True), (0, 0), 20)
        np.save(f'{TMP}/sky-{name}.npy', sky.astype(np.float16)); print(name, sky[:up].mean((0, 1)), sky[:up].max())
        v = sky[:up + 40]; v = v / (v + .6) * 1.25; cv2.imwrite(f'{TMP}/sky-{name}.jpg', (np.clip(cv2.resize(v, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA)[..., ::-1], 0, 1) ** (1 / 2.2) * 255).astype(np.uint8))
