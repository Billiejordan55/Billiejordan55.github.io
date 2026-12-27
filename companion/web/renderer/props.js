import * as THREE from 'three';
import { furnish } from './floor.js';
import { goneAt } from './room.js';

// Everything bought in the store that can be seen: pieces for the apartment, things she wears, colours for her jacket, and effects.
// Each is built the first time it is wanted. None adds a light, so the room costs the same to draw however full it is.
// Places are in metres, as in room.js: x to her left, y up, z the way she faces.
const TAU = Math.PI * 2;
let seed = 7; const rnd = (a = 0, b = 1) => { seed = seed * 16807 % 2147483647; return a + (b - a) * (seed / 2147483647); };
const paint = (color, roughness = 0.6, metalness = 0, more) => new THREE.MeshStandardMaterial({ color, roughness, metalness, fog: false, ...more });
const lit = (color, power = 1, more) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), fog: false, ...more });
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };
const box = (w, h, d, m, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z);
const rod = (a, b, r, m, top = r) => { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), o = mesh(new THREE.CylinderGeometry(top, r, p.distanceTo(q), 16), m); o.position.lerpVectors(p, q, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.sub(p).normalize()); return o; };
const tube = (points, r, m, closed = false) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), closed), 64, r, 8, closed), m);
const group = (...parts) => { const g = new THREE.Group(); g.add(...parts); return g; };
function picture(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.redraw = (...a) => { draw(c.getContext('2d'), ...a); t.needsUpdate = true; }; t.redraw(); return t; }

let soft; // a round glow that fades to nothing
const glowMap = () => soft ??= picture(64, 64, g => { const f = g.createRadialGradient(32, 32, 0, 32, 32, 32); f.addColorStop(0, '#fff'); f.addColorStop(0.25, '#ffffff66'); f.addColorStop(1, '#fff0'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); });
const airy = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false };
const halo = (color, size, power, x, y, z) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap(), color: new THREE.Color(color).multiplyScalar(power), ...airy })); s.scale.setScalar(size); s.position.set(x, y, z); return s; };
// Where something stands, the floor under it is darker.
const shadow = (w, d, x, z, dark = 0.75) => { const o = mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowMap(), color: '#000', transparent: true, opacity: dark, depthWrite: false, fog: false }), x, 0.006, z); return o; };
function dots(count, size, color, power, more) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const o = new THREE.Points(g, new THREE.PointsMaterial({ map: glowMap(), size, color: new THREE.Color(color).multiplyScalar(power), ...airy, ...more })); o.frustumCulled = false; return o;
}
const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler();
const place = (o, i, x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => o.setMatrixAt(i, M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.setScalar(s)));

// ---- for the apartment ---- `side` is the wall a piece belongs to: it hides with that wall when the camera goes past.
const PIECES = {
  string_lights: { side: 'window', build() {
    const points = [], at = []; for (let s = 0; s < 5; s++) for (let i = 0; i <= 8; i++) { const k = i / 8, x = -3.2 + (s + k) * 1.24, y = 2.7 - 0.3 * Math.sin(k * Math.PI); points.push([x, y, -3.14]); if (i % 2) at.push([x, y - 0.05, -3.14]); }
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.019, 10, 8), lit('#ffc27a', 3.2), at.length), g = dots(at.length, 0.3, '#ff9d45', 0.34); at.forEach((p, i) => { place(bulbs, i, ...p); g.geometry.attributes.position.setXYZ(i, ...p); });
    return { root: group(tube(points, 0.004, paint('#1b1512')), bulbs, g), tick: t => { g.material.color.set('#ff9d45').multiplyScalar(0.32 + 0.04 * Math.sin(t * 1.3)); } };
  } },
  lanterns: { side: 'ceiling', build() {
    const skin = picture(256, 128, g => { const f = g.createLinearGradient(0, 0, 0, 128); f.addColorStop(0, '#6d0f12'); f.addColorStop(0.45, '#ff6a3a'); f.addColorStop(0.62, '#ff8a4c'); f.addColorStop(1, '#7c1414'); g.fillStyle = f; g.fillRect(0, 0, 256, 128); g.fillStyle = '#4d080a88'; for (let y = 4; y < 128; y += 9) g.fillRect(0, y, 256, 1.6); });
    const paper = lit('#fff', 1.25, { map: skin }), cap = paint('#c79a45', 0.35, 1), hang = [[-2.5, 2.22, -2.45, 0.2], [-1.75, 2.48, -2.75, 0.15], [-0.95, 2.3, -2.95, 0.17], [1.15, 2.42, -2.9, 0.18], [2.2, 2.2, -2.3, 0.21]];
    const root = group(...hang.map(([x, y, z, r]) => { const b = mesh(new THREE.SphereGeometry(r, 28, 18), paper); b.scale.y = 0.82; b.position.y = y - 3; const g = group(rod([0, 0, 0], [0, y - 3 + r * 0.82, 0], 0.003, cap), b, mesh(new THREE.CylinderGeometry(r * 0.36, r * 0.36, 0.022, 20), cap, 0, y - 3 + r * 0.8), mesh(new THREE.CylinderGeometry(r * 0.36, r * 0.36, 0.022, 20), cap, 0, y - 3 - r * 0.8), mesh(new THREE.CylinderGeometry(0.004, 0.02, 0.13, 8), paint('#a8242a', 0.8), 0, y - 3 - r * 0.8 - 0.075), halo('#ff5a2a', r * 5.5, 0.2, 0, y - 3, 0)); g.position.set(x, 3, z); return g; }));
    return { root, tick: t => root.children.forEach((g, i) => { g.rotation.z = Math.sin(t * 0.7 + i * 1.9) * 0.022; g.rotation.x = Math.cos(t * 0.55 + i) * 0.016; }) };
  } },
  name_sign: { side: 'window', build(it) {
    const write = (g, name) => { g.clearRect(0, 0, 1024, 320); g.textAlign = 'center'; g.textBaseline = 'middle'; let size = 190; const font = () => { g.font = `italic ${size}px "Snell Roundhand", "Segoe Script", "Brush Script MT", Marcellus, Georgia, serif`; }; font(); while (g.measureText(name).width > 880 && size > 40) { size -= 8; font(); }
      g.lineJoin = 'round'; for (const [w, blur, c] of [[16, 60, '#ff2f7a22'], [9, 34, '#ff2f7a66'], [5, 10, '#ff4f92'], [2, 0, '#ffd9e8']]) { g.shadowColor = '#ff2f7a'; g.shadowBlur = blur; g.lineWidth = w; g.strokeStyle = c; g.strokeText(name, 512, 160); } };
    const map = picture(1024, 320, g => write(g, it.name)), sign = mesh(new THREE.PlaneGeometry(1.7, 0.53), new THREE.MeshBasicMaterial({ map, ...airy, side: THREE.DoubleSide }), -1.15, 2.06, -3.02); sign.material.color.setScalar(1.9);
    const wire = paint('#15191b'); return { root: group(sign, halo('#ff2f7a', 2.2, 0.1, -1.15, 2.06, -3.05), rod([-1.6, 2.2, -3.03], [-1.6, 2.78, -3.03], 0.002, wire), rod([-0.7, 2.2, -3.03], [-0.7, 2.78, -3.03], 0.002, wire)), rename: name => map.redraw(name), tick: t => { sign.material.color.setScalar(Math.sin(t * 31) * Math.sin(t * 0.61) > 0.985 ? 1 : 1.9); } };
  } },
  fish_tank: { side: 'window', build() {
    const x = 2.42, z = -2.72, wood = paint('#2b1d15', 0.5), water = picture(256, 128, g => { const f = g.createLinearGradient(0, 0, 0, 128); f.addColorStop(0, '#5fe0e8'); f.addColorStop(0.35, '#1b8fa8'); f.addColorStop(1, '#06303f'); g.fillStyle = f; g.fillRect(0, 0, 256, 128); g.globalAlpha = 0.16; g.fillStyle = '#d8ffff'; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(10 + i * 30, 0); g.lineTo(24 + i * 30, 0); g.lineTo(i * 34 - 10, 128); g.lineTo(i * 34 - 34, 128); g.fill(); } });
    const root = group(shadow(1.3, 0.9, 0, 0), box(0.84, 0.62, 0.36, wood, 0, 0.34, 0), box(0.012, 0.56, 0.01, paint('#0d0907'), 0, 0.34, 0.181), mesh(new THREE.PlaneGeometry(0.8, 0.42), lit('#fff', 0.85, { map: water }), 0, 0.88, -0.155), box(0.8, 0.045, 0.32, paint('#6d5a44', 0.95, 0, { emissive: '#1d4a50', emissiveIntensity: 0.5 }), 0, 0.68, 0), box(0.84, 0.035, 0.36, paint('#101517', 0.4), 0, 1.105, 0), box(0.76, 0.006, 0.1, lit('#c9fbff', 3), 0, 1.085, 0));
    const weed = lit('#2f8f4e', 0.42, { side: THREE.DoubleSide }), stems = []; for (let i = 0; i < 12; i++) { const h = rnd(0.12, 0.3), s = mesh(new THREE.PlaneGeometry(0.018, h, 1, 5).translate(0, h / 2, 0), weed, rnd(-0.36, 0.36), 0.7, rnd(-0.12, 0.08)); stems.push(s); root.add(s); }
    for (let i = 0; i < 4; i++) { const r = mesh(new THREE.IcosahedronGeometry(rnd(0.03, 0.055), 1), paint('#4b5a5e', 0.9, 0, { emissive: '#0e3a42', emissiveIntensity: 0.6 }), rnd(-0.33, 0.33), 0.72, rnd(-0.08, 0.08)); r.scale.y = 0.7; root.add(r); }
    const fish = ['#ff7a2a', '#ffb52e', '#ff4f5e', '#ff7a2a', '#f3f0e6', '#ffb52e', '#7fd7ff'].map((c, i) => { const m = lit(c, 0.95), b = mesh(new THREE.SphereGeometry(0.022, 14, 10), m); b.scale.set(1.5, 0.85, 0.5); const tail = mesh(new THREE.CircleGeometry(0.022, 3).rotateZ(Math.PI).translate(-0.012, 0, 0), new THREE.MeshBasicMaterial({ color: m.color, side: THREE.DoubleSide, fog: false }), -0.032); const g = group(b, tail); g.userData = { a: rnd(0, TAU), r: rnd(0.16, 0.31), y: rnd(0.78, 1.02), s: rnd(0.22, 0.5) * (i % 2 ? 1 : -1), tail }; root.add(g); return g; });
    const air = dots(16, 0.022, '#d6fbff', 0.8); root.add(air);
    root.add(mesh(new THREE.BoxGeometry(0.82, 0.42, 0.34), new THREE.MeshStandardMaterial({ color: '#9fe6ee', roughness: 0.03, metalness: 0, transparent: true, opacity: 0.1, depthWrite: false, fog: false }), 0, 0.89, 0), halo('#2fc4dc', 2.1, 0.13, 0, 0.92, 0.1)); root.position.set(x, 0, z); root.rotation.y = -0.12;
    return { root, tick: t => {
      for (const f of fish) { const u = f.userData, a = u.a + t * u.s; f.position.set(Math.cos(a) * u.r, u.y + Math.sin(a * 1.7) * 0.03, Math.sin(a) * 0.1); f.rotation.y = Math.atan2(-Math.cos(a) * 0.1 * u.s, -Math.sin(a) * u.r * u.s); u.tail.rotation.y = Math.sin(t * 9 + u.a) * 0.6; }
      stems.forEach((s, i) => { s.rotation.z = Math.sin(t * 0.8 + i) * 0.12; }); const p = air.geometry.attributes.position; for (let i = 0; i < 16; i++) p.setXYZ(i, -0.28 + Math.sin(t * 3 + i * 2) * 0.008 + (i % 3) * 0.012, 0.71 + (t * 0.11 + i / 16) % 1 * 0.36, -0.02); p.needsUpdate = true;
    } };
  } },
  telescope: { side: 'window', build() {
    const brass = paint('#c89a4c', 0.28, 1), dark = paint('#15181a', 0.45, 0.6), wood = paint('#5b3a22', 0.55), tubeBody = group(rod([0, 0, 0.36], [0, 0, -0.42], 0.042, dark, 0.05), rod([0, 0, -0.42], [0, 0, -0.5], 0.058, brass), rod([0, 0, 0.36], [0, 0, 0.46], 0.028, brass), rod([0, 0, 0.46], [0, 0.05, 0.5], 0.018, dark), rod([0, 0.075, 0.2], [0, 0.075, -0.04], 0.013, brass), mesh(new THREE.TorusGeometry(0.046, 0.007, 8, 28), brass, 0, 0, 0.02));
    tubeBody.position.y = 1.24; tubeBody.rotation.set(0.42, -0.22, 0); const legs = [0.4, 2.5, 4.6].map(a => rod([Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36], [Math.cos(a) * 0.03, 1.14, Math.sin(a) * 0.03], 0.014, wood, 0.018));
    const root = group(shadow(1, 1, 0, 0, 0.6), ...legs, mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.1, 20), brass, 0, 1.16, 0), tubeBody); root.position.set(-2.05, 0, -2.72); return { root };
  } },
  arcade: { side: 'left', build() {
    const s = new THREE.Shape([[-0.36, 0], [0.3, 0], [0.3, 0.8], [0.42, 0.92], [0.42, 0.98], [0.2, 1.08], [0.1, 1.5], [0.3, 1.6], [0.3, 1.82], [-0.36, 1.82]].map(p => new THREE.Vector2(...p))), panel = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false }), dark = paint('#101316', 0.5), side = paint('#3a1248', 0.45, 0, { emissive: '#2a0a3a', emissiveIntensity: 0.6 });
    const body = new THREE.ExtrudeGeometry(new THREE.Shape([[-0.35, 0.02], [0.27, 0.02], [0.27, 0.8], [0.39, 0.92], [0.39, 0.96], [0.17, 1.07], [0.07, 1.5], [0.26, 1.61], [0.26, 1.8], [-0.35, 1.8]].map(p => new THREE.Vector2(...p))), { depth: 0.58, bevelEnabled: false });
    const game = picture(192, 160, (g, t = 0) => { // a car on a night road, seen from behind
      g.fillStyle = '#070418'; g.fillRect(0, 0, 192, 160); const sun = g.createLinearGradient(0, 20, 0, 80); sun.addColorStop(0, '#ffd45e'); sun.addColorStop(1, '#ff2f7a'); g.fillStyle = sun; g.beginPath(); g.arc(96, 72, 34, Math.PI, 0); g.fill(); g.fillStyle = '#070418'; for (let y = 50; y < 72; y += 6) g.fillRect(56, y, 80, 1.6);
      g.fillStyle = '#12082c'; g.fillRect(0, 72, 192, 88); g.strokeStyle = '#26d9ff'; g.lineWidth = 1; for (let i = 0; i < 9; i++) { const k = ((i + t * 3) % 9) / 9, y = 72 + 88 * k * k; g.globalAlpha = k; g.beginPath(); g.moveTo(0, y); g.lineTo(192, y); g.stroke(); } for (let i = -9; i <= 9; i++) { g.globalAlpha = 0.6; g.beginPath(); g.moveTo(96 + i * 6, 72); g.lineTo(96 + i * 46, 160); g.stroke(); }
      g.globalAlpha = 1; const x = 96 + Math.sin(t * 1.3) * 26; g.fillStyle = '#ff2f7a'; g.fillRect(x - 16, 130, 32, 12); g.fillStyle = '#ff8fb8'; g.fillRect(x - 10, 122, 20, 9); g.fillStyle = '#ffef8a'; g.fillRect(x - 15, 134, 6, 3); g.fillRect(x + 9, 134, 6, 3); g.fillStyle = '#fff'; g.font = 'bold 13px monospace'; g.textAlign = 'left'; g.fillText(String(Math.floor(t * 50) % 100000).padStart(5, '0'), 8, 16); });
    const title = picture(256, 72, g => { g.fillStyle = '#1b0730'; g.fillRect(0, 0, 256, 72); g.fillStyle = '#ffd45e'; g.font = 'italic bold 38px Figtree, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('NIGHT ROAD', 128, 38); });
    const screen = mesh(new THREE.PlaneGeometry(0.5, 0.39), lit('#fff', 1.5, { map: game }), 0.126, 1.29, 0.29), sign = mesh(new THREE.PlaneGeometry(0.56, 0.17), lit('#fff', 1.7, { map: title }), 0.266, 1.71, 0.29); screen.rotation.y = sign.rotation.y = Math.PI / 2; screen.rotation.order = 'YXZ'; screen.rotation.x = -0.23;
    const inner = group(mesh(panel, side, 0, 0, -0.03), mesh(panel, side, 0, 0, 0.58), mesh(body, dark), screen, sign, rod([0.31, 1.0, 0.15], [0.29, 1.09, 0.15], 0.006, paint('#bbb', 0.3, 1)), mesh(new THREE.SphereGeometry(0.02, 16, 12), paint('#d21f35', 0.3), 0.29, 1.1, 0.15), ...['#ffd45e', '#26d9ff', '#ff2f7a'].map((c, i) => mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.014, 16), lit(c, 1.3), 0.31, 1.03, 0.32 + i * 0.06)));
    const root = group(shadow(1.3, 1.1, 0, 0.29), inner, halo('#ff3f9a', 1.8, 0.09, 0.35, 1.4, 0.29)); root.position.set(-3.6, 0, 2.35); let last = 0; return { root, tick: t => { if (t - last > 0.09 || t < last) { last = t; game.redraw(t); } } };
  } },
  blossom_tree: { build() {
    const bark = paint('#4a3328', 0.9), pot = paint('#27414a', 0.35), root = group(box(0.3, 0.07, 0.2, pot, 0, 0.035, 0), box(0.28, 0.012, 0.18, paint('#2c2a1c', 1), 0, 0.072, 0), tube([[0.02, 0.06, 0], [-0.03, 0.13, 0.01], [0.03, 0.2, 0], [0, 0.29, -0.01], [0.05, 0.36, 0]], 0.014, bark), tube([[0.02, 0.19, 0], [0.09, 0.23, 0.03], [0.16, 0.25, 0.04]], 0.008, bark), tube([[-0.01, 0.24, 0], [-0.08, 0.29, -0.02], [-0.16, 0.31, -0.01]], 0.008, bark), tube([[-0.03, 0.12, 0], [-0.09, 0.17, 0.05], [-0.13, 0.19, 0.07]], 0.006, bark));
    const clouds = [[0.05, 0.4, 0, 0.1], [0.17, 0.28, 0.04, 0.075], [-0.17, 0.34, -0.01, 0.08], [-0.13, 0.215, 0.07, 0.05], [-0.04, 0.37, 0.04, 0.07]], n = 420, petals = new THREE.InstancedMesh(new THREE.CircleGeometry(0.0125, 5), paint('#fff', 0.8, 0, { side: THREE.DoubleSide, emissive: '#ff8fb4', emissiveIntensity: 0.16 }), n), c = new THREE.Color();
    for (let i = 0; i < n; i++) { const [x, y, z, r] = clouds[i % 9 < 4 ? 0 : i % 5], a = rnd(0, TAU), v = rnd(-1, 1), d = r * Math.cbrt(rnd(0.3, 1)), f = Math.sqrt(1 - v * v); place(petals, i, x + Math.cos(a) * f * d, y + v * d * 0.55, z + Math.sin(a) * f * d, rnd(0, 6), rnd(0, 6), 0, rnd(0.7, 1.25)); petals.setColorAt(i, c.set(['#ffb7cf', '#ff9dbd', '#ffd6e2', '#f77fa8'][i % 4])); }
    root.add(petals); root.position.set(-2.55, 0.345, 0.92); root.rotation.y = 1.1; root.scale.setScalar(1.25); return { root };
  } },
  disco_ball: { side: 'ceiling', build() {
    const x = 0.95, y = 2.5, z = -0.6, ball = mesh(new THREE.SphereGeometry(0.17, 26, 16), new THREE.MeshStandardMaterial({ color: '#e9eef2', roughness: 0.12, metalness: 1, flatShading: true, envMapIntensity: 4, emissive: '#7f93a8', emissiveIntensity: 0.3, fog: false }), x, y, z), n = 130, light = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.17, 0.17), new THREE.MeshBasicMaterial({ ...airy, map: glowMap(), color: '#fff', side: THREE.DoubleSide }), n), rays = [], c = new THREE.Color(); light.frustumCulled = false;
    for (let i = 0; i < n; i++) { rays.push([rnd(0, TAU), rnd(-0.95, 0.25)]); light.setColorAt(i, c.set(['#ffb3d1', '#ffe2a8', '#a8ecff', '#d7b8ff'][i % 4]).multiplyScalar(0.8)); }
    const lo = [-3.88, 0.012, -3.25], hi = [3.92, 2.83, 4.76], from = [x, y, z];
    return { root: group(ball, rod([x, y + 0.16, z], [x, 3, z], 0.005, paint('#222')), light, halo('#cfe6ff', 0.8, 0.12, x, y, z)), tick: t => { ball.rotation.y = t * 0.35;
      rays.forEach(([a, v], i) => { const b = a + t * 0.35, f = Math.sqrt(1 - v * v), d = [Math.cos(b) * f, v, -Math.sin(b) * f]; let best = 99, axis = 0; for (let k = 0; k < 3; k++) { const s = ((d[k] > 0 ? hi : lo)[k] - from[k]) / (d[k] || 1e-6); if (s > 0 && s < best) { best = s; axis = k; } } place(light, i, x + d[0] * best, y + d[1] * best, z + d[2] * best, axis === 1 ? Math.PI / 2 : 0, axis === 0 ? Math.PI / 2 : 0, 0, 0.5 + best * 0.16); }); light.instanceMatrix.needsUpdate = true; } };
  } },
  holo_planet: { build() {
    const n = 1500, stars = dots(n, 0.02, '#3fdcff', 1.5), ring = dots(500, 0.02, '#ff6fb0', 1.5), p = stars.geometry.attributes.position, q = ring.geometry.attributes.position; for (let i = 0; i < n; i++) { const v = 1 - 2 * (i + 0.5) / n, a = i * 2.39996, f = Math.sqrt(1 - v * v), land = Math.sin(a * 0.9 + v * 4) + Math.sin(v * 9 - a * 0.4) > 0.1 ? 1 : 0.94; p.setXYZ(i, Math.cos(a) * f * 0.26 * land, v * 0.26 * land, Math.sin(a) * f * 0.26 * land); } for (let i = 0; i < 500; i++) { const a = rnd(0, TAU), r = rnd(0.36, 0.45); q.setXYZ(i, Math.cos(a) * r, 0, Math.sin(a) * r); }
    const globe = group(stars, ring); globe.position.y = 1.18; ring.rotation.x = 0.35; const dark = paint('#14181b', 0.35, 0.7), beam = mesh(new THREE.CylinderGeometry(0.34, 0.1, 0.62, 40, 1, true), new THREE.MeshBasicMaterial({ ...airy, color: '#0f5a70', opacity: 0.3, side: THREE.DoubleSide }), 0, 0.88, 0);
    const root = group(shadow(0.9, 0.9, 0, 0), mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.52, 40), dark, 0, 0.26, 0), mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.05, 40), dark, 0, 0.54, 0), mesh(new THREE.TorusGeometry(0.13, 0.008, 8, 48).rotateX(Math.PI / 2), lit('#5fe6ff', 2.6), 0, 0.568, 0), beam, globe, halo('#2fc4ff', 1.4, 0.14, 0, 1.18, 0)); root.position.set(-2.25, 0, -0.95); return { root, tick: t => { stars.rotation.y = t * 0.22; ring.rotation.y = -t * 0.12; globe.position.y = 1.18 + Math.sin(t * 0.9) * 0.012; } };
  } },
  robot_vacuum: { build() {
    const shell = paint('#1c2124', 0.3, 0.3), root = group(shadow(0.5, 0.5, 0, 0, 0.7), mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.07, 40), shell, 0, 0.05, 0), mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.025, 24), paint('#0c0f10', 0.2), 0, 0.095, 0), mesh(new THREE.TorusGeometry(0.115, 0.004, 6, 48).rotateX(Math.PI / 2), lit('#5fe6ff', 2.2), 0, 0.087, 0), box(0.05, 0.01, 0.006, lit('#ffb45e', 2.4), 0, 0.055, 0.168)); let a = 1.35, pace = 1, was = null;
    return { root, tick(t, it) { // round the edge of the rug, stopping politely if she is in the way
      const dt = was === null ? 0 : Math.min(0.1, Math.max(0, t - was)); was = t; const x = Math.cos(a) * 1.95, z = 0.95 + Math.sin(a) * 1.35, near = it.people().some(b => b && Math.hypot(x - (b.v['body.x'] ?? 0), z - (b.v['body.z'] ?? 0)) < 0.62);
      pace += ((near ? 0 : 1) - pace) * Math.min(1, dt * 3); a += dt * 0.13 * pace; root.position.set(x, 0, z); root.rotation.y = Math.atan2(-Math.sin(a) * 1.95, Math.cos(a) * 1.35); } };
  } },
};

// The floor each covers, so that nobody walks through it: [min x, max x, min z, max z].
export const FLOOR = { fish_tank: [1.98, 2.86, -3.6, -2.5], telescope: [-2.4, -1.7, -3.6, -2.38], arcade: [-4, -3.14, 2.3, 2.98], holo_planet: [-2.45, -2.05, -1.15, -0.75] };

// ---- worn on her head ---- written where they sit while she stands in her first pose. Her eyes are at (±0.03, 1.613, 0.029).
const WORN = {
  round_glasses: () => { const wire = paint('#caa45c', 0.25, 1), g = group(tube([[-0.009, 1.614, 0.062], [0, 1.619, 0.066], [0.009, 1.614, 0.062]], 0.0011, wire)); for (const s of [-1, 1]) { const lens = group(mesh(new THREE.TorusGeometry(0.0225, 0.0012, 8, 48), wire), mesh(new THREE.CircleGeometry(0.0225, 36), new THREE.MeshPhysicalMaterial({ color: '#cfe0e2', roughness: 0.02, transparent: true, opacity: 0.1, depthWrite: false, envMapIntensity: 2 }))); lens.position.set(s * 0.0315, 1.611, 0.058); lens.rotation.y = s * 0.14; g.add(lens, tube([[s * 0.0535, 1.615, 0.054], [s * 0.068, 1.616, 0.02], [s * 0.0735, 1.613, -0.03], [s * 0.074, 1.6, -0.052]], 0.0011, wire)); } return g; },
  neon_visor: () => { const arc = (r, h, y) => new THREE.CylinderGeometry(r, r, h, 48, 1, true, -1.12, 2.24).translate(0, y, -0.012), g = group(mesh(arc(0.079, 0.032, 1.612), new THREE.MeshPhysicalMaterial({ color: '#190a26', roughness: 0.06, metalness: 0.5, side: THREE.DoubleSide, envMapIntensity: 2.2 })), mesh(arc(0.0796, 0.0016, 1.6285), lit('#ff4fa0', 2.6, { side: THREE.DoubleSide })), mesh(arc(0.0796, 0.0016, 1.5955), lit('#38e0ff', 2.4, { side: THREE.DoubleSide }))); for (const s of [-1, 1]) g.add(tube([[s * 0.071, 1.612, 0.023], [s * 0.076, 1.613, -0.02], [s * 0.074, 1.602, -0.052]], 0.003, paint('#17131c', 0.3))); return g; },
  gold_earrings: () => { const gold = paint('#e0b25a', 0.2, 1, { envMapIntensity: 1.6 }), g = new THREE.Group(); for (const s of [-1, 1]) { const x = s * 0.0735; g.add(tube([[x, 1.566, -0.036], [x + s * 0.002, 1.559, -0.034], [x, 1.553, -0.035]], 0.0008, gold)); const drop = mesh(new THREE.LatheGeometry([[0, 0], [0.004, 0.003], [0.0055, 0.008], [0.004, 0.015], [0.0012, 0.026], [0, 0.028]].map(p => new THREE.Vector2(...p)), 20), gold, x + s * 0.001, 1.525, -0.035); g.add(drop); } return g; },
  headphones: () => { const dark = paint('#1a1d20', 0.4, 0.2), pad = paint('#0c0d0f', 0.9), red = paint('#b3262e', 0.35, 0.1), points = []; for (let i = 0; i <= 12; i++) { const a = Math.PI * i / 12; points.push([Math.cos(a) * 0.1, 1.6 + Math.sin(a) * 0.146, -0.045]); } const g = group(tube(points, 0.0062, dark)); for (const s of [-1, 1]) { const cup = group(mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.022, 36), red), mesh(new THREE.TorusGeometry(0.027, 0.0095, 12, 36).rotateX(Math.PI / 2), pad, 0, -0.012), mesh(new THREE.TorusGeometry(0.021, 0.0014, 8, 36).rotateX(Math.PI / 2), lit('#ffd9a0', 2), 0, 0.0115)); cup.position.set(s * 0.099, 1.592, -0.04); cup.rotation.z = -s * Math.PI / 2; g.add(cup); } return g; },
  camellia: () => { const petal = paint('#c42a3a', 0.55, 0, { side: THREE.DoubleSide, emissive: '#5a0a14', emissiveIntensity: 0.25 }), g = new THREE.Group(); for (let r = 0; r < 4; r++) for (let i = 0; i < 6 - r; i++) { const p = mesh(new THREE.SphereGeometry(0.0125 - r * 0.0017, 14, 8, 0, Math.PI), petal), a = i / (6 - r) * TAU + r * 0.6, d = 0.015 - r * 0.0042; p.scale.z = 0.45; p.position.set(Math.cos(a) * d, Math.sin(a) * d, r * 0.0028); p.rotation.set(0.35 * Math.sin(a), -0.35 * Math.cos(a), a); g.add(p); } g.add(mesh(new THREE.SphereGeometry(0.0048, 12, 8), paint('#f0c04c', 0.6, 0, { emissive: '#6a4a08', emissiveIntensity: 0.4 }), 0, 0, 0.012)); g.position.set(0.081, 1.648, -0.005); g.rotation.set(-0.1, 1.05, 0); return group(g); },
};

const DYES = { emerald: [0.32, 1.25, 0.62], midnight: [0.2, 0.6, 3.6], crimson: [2.1, 0.42, 0.36], silver: [1.05, 1.5, 2.6] };

// ---- effects ---- they fall or drift round her, wherever she is in the room.
const falling = (count, geometry, material, colours, { wide = 2.2, speed = 0.5, spin = 1, sway = 0.25, scale = () => 1 }) => {
  const o = new THREE.InstancedMesh(geometry, material, count), c = new THREE.Color(), bits = Array.from({ length: count }, (_, i) => { o.setColorAt(i, c.set(colours[i % colours.length])); return { x: rnd(-wide, wide), z: rnd(-wide, wide), y: rnd(0, 2.8), v: speed * rnd(0.7, 1.35), a: rnd(0, TAU), s: scale() }; }); o.frustumCulled = false;
  return { root: o, tick: t => { bits.forEach((b, i) => { const y = 2.85 - (2.8 - b.y + t * b.v) % 2.85, a = b.a + t * spin; place(o, i, b.x + Math.sin(a * 0.7) * sway, y, b.z + Math.cos(a * 0.6) * sway, a, a * 0.8 + b.a, 0, b.s * Math.min(1, y * 8, (2.85 - y) * 8)); }); o.instanceMatrix.needsUpdate = true; } };
};
const EFFECTS = {
  petals: () => falling(260, new THREE.CircleGeometry(0.024, 6).scale(1, 0.68, 1), paint('#fff', 0.8, 0, { side: THREE.DoubleSide, emissive: '#ff7fa8', emissiveIntensity: 0.22 }), ['#ffb7cf', '#ff9dbd', '#ffd6e2'], { speed: 0.26, spin: 1.1, sway: 0.3, scale: () => rnd(0.7, 1.25) }),
  snow: () => falling(750, new THREE.IcosahedronGeometry(0.0085, 0), lit('#eaf6ff', 0.95), ['#ffffff', '#dbeeff'], { speed: 0.3, spin: 0.6, sway: 0.16, scale: () => rnd(0.6, 1.5) }),
  fireflies: () => { const n = 70, o = dots(n, 0.15, '#ffd36a', 2.4, { vertexColors: true }), b = Array.from({ length: n }, () => [rnd(-2.6, 2.6), rnd(0.3, 2.3), rnd(-2.4, 1.6), rnd(0, 9), rnd(0.2, 0.5)]), c = new THREE.BufferAttribute(new Float32Array(n * 3), 3); o.geometry.setAttribute('color', c); return { root: o, tick: t => { const p = o.geometry.attributes.position; b.forEach(([x, y, z, a, s], i) => { const w = a + t * s, k = Math.max(0, Math.sin(t * 1.1 + a * 3)) ** 2; p.setXYZ(i, x + Math.sin(w) * 0.45, y + Math.sin(w * 1.7) * 0.22, z + Math.cos(w * 0.8) * 0.45); c.setXYZ(i, k, k, k); }); p.needsUpdate = c.needsUpdate = true; } }; },
};
// Paper thrown up in one burst, which falls and settles.
function burst() {
  const n = 360, o = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.04, 0.024), paint('#fff', 0.5, 0, { side: THREE.DoubleSide, emissive: '#fff', emissiveIntensity: 0.05 }), n), c = new THREE.Color(); o.frustumCulled = false;
  const bits = Array.from({ length: n }, (_, i) => { o.setColorAt(i, c.set(['#e8b84a', '#c8353d', '#38c6dc', '#f2ece2', '#ff6fa8'][i % 5])); const s = i % 2 ? 1 : -1, a = rnd(0, TAU); return { x: s * 0.9, z: 0.1, vx: -s * rnd(0.1, 1.9) + Math.cos(a) * 0.5, vz: Math.sin(a) * 1.1, vy: rnd(3.2, 5.6), a, w: rnd(3, 9) }; });
  return { root: o, life: 7, tick: t => { bits.forEach((b, i) => { const k = 1 - Math.exp(-t * 1.9), y = Math.max(0.012, 0.7 + (b.vy + 0.62) * k / 1.9 * 1.05 - 0.62 * t), down = y <= 0.012; place(o, i, b.x + b.vx * k * 0.85, y, b.z + b.vz * k * 0.85, down ? Math.PI / 2 : b.a + t * b.w, down ? 0 : b.a, down ? b.a : t * b.w * 0.6, Math.min(1, (7 - t) * 1.5)); }); o.instanceMatrix.needsUpdate = true; } };
}

export const VISIBLE = { pieces: Object.keys(PIECES), worn: Object.keys(WORN), dyes: Object.keys(DYES), effects: Object.keys(EFFECTS) };

export class Stage {
  constructor(scene, camera) { this.scene = scene; this.camera = camera; this.body = null; this.name = 'Mira'; this.made = {}; this.on = new Set(); this.shots = []; this.jacket = null; this.t = 0; this.away = false; this.people = () => [this.body]; }
  // Shows exactly these and puts everything else away.
  show(ids) {
    this.on = new Set(ids); furnish(Object.fromEntries(ids.filter(id => id in FLOOR).map(id => [id, FLOOR[id]])));
    for (const id of this.on) { const m = this.made[id] ??= this.make(id); if (m) m.root.visible = !(this.away && id in PIECES); }
    for (const id in this.made) if (!this.on.has(id) && this.made[id]) this.made[id].root.visible = false;
    if (!this.jacket) this.scene.traverse(o => { if (o.isMesh && o.material.name === 'brocade') this.jacket = o.material; });
    this.jacket?.color.setRGB(...(DYES[ids.find(id => id in DYES)] ?? [1, 1, 1]));
  }
  make(id) {
    if (id in PIECES) { const m = PIECES[id].build(this); m.side = PIECES[id].side; this.scene.add(m.root); return m; }
    if (id in EFFECTS) { const m = EFFECTS[id](); m.floats = true; this.scene.add(m.root); return m; }
    if (id in WORN && this.body) {
      const bone = this.body.bones.Head, { pos, q } = this.body.rest.Head, root = WORN[id](); bone.updateWorldMatrix(true, false);
      root.matrixAutoUpdate = false; root.matrix.compose(pos, q, bone.getWorldScale(new THREE.Vector3())).invert(); root.traverse(o => { if (o.isMesh) o.castShadow = !o.material.transparent; }); bone.add(root); return { root };
    }
    return null;
  }
  // Hides the pieces of the apartment while she is somewhere else.
  home(yes) { this.away = !yes; this.show([...this.on]); }
  rename(name) { if (name === this.name) return; this.name = name; this.made.name_sign?.rename(name); }
  confetti() { const b = burst(); b.from = this.t; this.shots.push(b); this.scene.add(b.root); if (this.shots.length > 3) this.shots[0].life = 0; }
  // An effect for a few seconds, whether or not it is in use.
  moment(id, seconds) { if (id === 'confetti') return this.confetti(); if (this.on.has(id)) return; const m = EFFECTS[id](); m.floats = true; m.life = seconds; m.from = this.t; this.shots.push(m); this.scene.add(m.root); }
  tick(dt) {
    this.t += dt; const t = matchMedia('(prefers-reduced-motion: reduce)').matches ? 3 : this.t, c = this.camera.position, x = this.body?.v['body.x'] ?? 0, z = this.body?.v['body.z'] ?? 0;
    const past = { window: goneAt({ x: 0, y: 1, z: -3.6 }) > 0.4, left: goneAt({ x: -4, y: 1, z: 0 }) > 0.4, right: goneAt({ x: 4, y: 1, z: 0 }) > 0.4, ceiling: goneAt({ x: 0, y: 2.9, z: 0 }) > 0.4 };
    for (const id of this.on) { const m = this.made[id]; if (!m) continue; if (this.away && id in PIECES) continue; if (m.side) m.root.visible = !past[m.side]; if (m.floats) m.root.position.set(x, 0, z); m.tick?.(t, this); }
    this.shots = this.shots.filter(m => { const age = this.t - m.from; if (age < m.life) { if (!age) m.root.position.set(x, 0, z); m.tick(m.floats ? this.t : age); return true; } this.scene.remove(m.root); m.root.geometry.dispose(); m.root.material.dispose(); return false; });
  }
}
