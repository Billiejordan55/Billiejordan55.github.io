// The things Mira picks up and uses in her apartment: teapot and mugs, a hob and pan, a watering can, an easel, a book and a screen.
// All of it is drawn here, with no outside pictures. web/activities.js decides what happens to them.
import * as THREE from 'three';
import { SHEET, FRAME } from './pictures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), { clamp, lerp } = THREE.MathUtils, smooth = k => k * k * (3 - 2 * k);
const paint = (color, roughness = 0.6, metalness = 0, more) => new THREE.MeshStandardMaterial({ color, roughness, metalness, fog: false, ...more });
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };
const group = (...of) => { const g = new THREE.Group(); g.add(...of); return g; };
const turned = (points, n = 40) => new THREE.LatheGeometry(points.map(p => new THREE.Vector2(...p)), n);
const tube = (points, r, m, n = 24) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => V(...p))), n, r, 10), m);
const picture = (w, h) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d'), map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; return { cv, c, map }; };
const soft = () => { const { c, map } = picture(64, 64), g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); return map; };

const TOP = 0.94; // the kitchen counter, as built in room/build.py
export const PLACES = {
  tea: { x: -1.62, z: 3.9, turn: 0 }, hob: V(-0.14, TOP, 4.44), pot: V(-1.95, TOP, 4.38), hers: V(-1.63, TOP, 4.33), yours: V(-1.41, TOP, 4.33), bowl: V(-0.44, TOP, 4.34), spoon: V(0.06, TOP + 0.012, 4.3),
  can: V(-2.47, 0, -2.42), easel: V(1.15, 0, 4.24), screen: V(0, 1.42, 0.7),
};
export const DRINKS = { tea: ['Tea', '#7a3d12'], coffee: ['Coffee', '#1c0e07'], chocolate: ['Hot chocolate', '#4a2413'] };
export const DISHES = { noodles: ['Noodles', '#d9a95c', ['#e8b04a', '#5fae57', '#d2503f']], curry: ['Vegetable curry', '#b8681c', ['#e0812b', '#6aa84f', '#e8d9a8']], pancakes: ['Pancakes', '#e2b56c', ['#f1dfb2', '#7a2f45', '#d9a24a']] };

export class Things {
  constructor(scene) {
    const g = this.group = new THREE.Group(); g.name = 'things'; (scene.getObjectByName('apartment') ?? scene).add(g);
    this.clock = 0; this.moving = []; this.carried = new Map(); this.puffs = []; this.pours = []; this.glow = soft(); this.drops = [];
    const clay = paint('#2d5a5e', 0.35), glaze = paint('#d8cbb4', 0.4), gold = paint('#c79a4b', 0.3, 1), steel = paint('#a9b0b3', 0.3, 0.9), black = paint('#17191b', 0.45, 0.4), wood = paint('#7a4c2b', 0.6), dark = paint('#34241b', 0.6);
    this.put('pot', group(mesh(turned([[0, 0], [0.055, 0], [0.078, 0.03], [0.08, 0.065], [0.06, 0.105], [0.036, 0.118], [0, 0.12]]), clay), mesh(new THREE.SphereGeometry(0.012, 16, 12), gold, 0, 0.13, 0),
      tube([[0.07, 0.05, 0], [0.1, 0.062, 0], [0.118, 0.1, 0], [0.134, 0.112, 0]], 0.0095, clay), tube([[-0.058, 0.1, 0], [-0.115, 0.1, 0], [-0.122, 0.055, 0], [-0.072, 0.035, 0]], 0.0075, gold)), PLACES.pot, 0);
    const mug = body => { const drink = mesh(new THREE.CircleGeometry(0.0355, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#7a3d12', fog: false }), 0, 0.01, 0); drink.castShadow = false; drink.visible = false; const o = group(mesh(turned([[0, 0], [0.034, 0], [0.039, 0.006], [0.04, 0.09], [0.0365, 0.09], [0.0355, 0.008], [0, 0.007]]), body), tube([[0.038, 0.072, 0], [0.066, 0.068, 0], [0.066, 0.03, 0], [0.038, 0.022, 0]], 0.0055, body), drink); o.userData.drink = drink; o.userData.full = 0; return o; };
    this.put('hers', mug(paint('#8c2a33', 0.35)), PLACES.hers, 2.2); this.put('yours', mug(clay), PLACES.yours, 0.6);
    // The hob, the pan on it and what goes in it.
    this.put('hob', group(mesh(new THREE.BoxGeometry(0.32, 0.024, 0.3), black, 0, 0.012, 0)), PLACES.hob); this.ring = mesh(new THREE.RingGeometry(0.04, 0.105, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#000', fog: false }), 0, 0.0255, 0); this.ring.castShadow = false; this.hob.add(this.ring); this.heat = 0;
    this.put('pan', group(mesh(turned([[0, 0], [0.105, 0], [0.138, 0.045], [0.142, 0.05], [0.134, 0.046], [0.1, 0.006], [0, 0.006]]), black), tube([[0.12, 0.035, 0.04], [0.2, 0.055, 0.06], [0.32, 0.06, 0.09]], 0.011, wood)), PLACES.hob.clone().setY(TOP + 0.027), -0.5);
    this.food = mesh(new THREE.SphereGeometry(0.108, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.24, 1), paint('#d9a95c', 0.55), 0, 0.008, 0); this.food.visible = false; this.pan.add(this.food); this.bits = [];
    const cube = new THREE.BoxGeometry(0.019, 0.013, 0.023); for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 0.018 + 0.074 * Math.sqrt((i % 13) / 13), b = mesh(cube, paint('#fff', 0.5), Math.cos(a) * r, 0, Math.sin(a) * r); b.rotation.set(i, i * 2, i * 3); b.userData.at = [a, r]; b.visible = false; this.pan.add(b); this.bits.push(b); }
    this.put('bowl', group(mesh(turned([[0, 0], [0.035, 0], [0.07, 0.04], [0.078, 0.062], [0.074, 0.062], [0.064, 0.04], [0.03, 0.008], [0, 0.008]]), glaze)), PLACES.bowl); this.raw = Array.from({ length: 16 }, (_, i) => { const a = i * 2.4, r = 0.05 * Math.sqrt((i % 8) / 8), b = mesh(cube, paint('#fff', 0.5), Math.cos(a) * r, 0.034 + (i > 7 ? 0.014 : 0), Math.sin(a) * r); b.rotation.set(i, i, i * 2); this.bowl.add(b); return b; });
    this.put('spoon', group(tube([[0, 0.02, 0], [0, 0.17, 0], [0, 0.29, 0]], 0.0062, wood), mesh(new THREE.SphereGeometry(0.024, 20, 12).scale(1, 1.4, 0.4), wood)), PLACES.spoon, 0, [Math.PI / 2, 0, 0.5]);
    this.dish('noodles');
    this.put('can', group(mesh(turned([[0, 0], [0.085, 0], [0.088, 0.01], [0.08, 0.15], [0.074, 0.15], [0.08, 0.012], [0, 0.012]]), paint('#a4552f', 0.32, 0.9)), tube([[0.078, 0.03, 0], [0.16, 0.1, 0], [0.245, 0.2, 0]], 0.0105, paint('#a4552f', 0.32, 0.9)), mesh(new THREE.CylinderGeometry(0.026, 0.012, 0.03, 20).rotateZ(-0.7), gold, 0.255, 0.21, 0), tube([[-0.07, 0.14, 0], [-0.045, 0.235, 0], [0.045, 0.235, 0], [0.07, 0.14, 0]], 0.0085, gold)), PLACES.can, 0.6);
    // The easel stands by the front wall. A drawing on it stays there until the next one is started.
    const leg = (a, b, r = 0.013) => tube([a, b], r, dark, 1); this.sheet = picture(SHEET.w, SHEET.h); this.blank();
    const board = this.board = group(mesh(new THREE.BoxGeometry(0.64, 0.52, 0.018), wood, 0, 0, -0.011), mesh(new THREE.PlaneGeometry(0.6, 0.484), new THREE.MeshStandardMaterial({ map: this.sheet.map, emissiveMap: this.sheet.map, emissive: new THREE.Color(0.2, 0.2, 0.2), roughness: 0.9, fog: false }))); board.position.set(0, 1.27, 0.01); board.rotation.x = -0.12;
    this.put('easel', group(leg([-0.3, 0, 0.1], [-0.05, 1.68, -0.08]), leg([0.3, 0, 0.1], [0.05, 1.68, -0.08]), leg([0, 0, -0.42], [0, 1.6, -0.1]), mesh(new THREE.BoxGeometry(0.62, 0.026, 0.07), dark, 0, 0.995, 0.05), board), PLACES.easel, Math.PI);
    this.put('pencil', group(tube([[0, 0, 0], [0, 0.17, 0]], 0.0042, paint('#c0392f', 0.5), 1), mesh(new THREE.ConeGeometry(0.0042, 0.016, 10).rotateX(Math.PI), paint('#2a2320', 0.7), 0, -0.007, 0)), PLACES.easel.clone().add(V(0.2, 1.022, -0.06)), 0, [0, 0, Math.PI / 2]);
    // A book whose two halves open and whose pages turn.
    const cover = paint('#7d2530', 0.5), page = this.leaf = picture(512, 680); const paper = new THREE.MeshStandardMaterial({ map: page.map, emissiveMap: page.map, emissive: new THREE.Color(0.1, 0.1, 0.1), roughness: 0.9, side: THREE.DoubleSide, fog: false });
    const half = s => { const h = group(mesh(new THREE.BoxGeometry(0.15, 0.004, 0.21), cover, s * 0.075, -0.002, 0), mesh(new THREE.BoxGeometry(0.14, 0.012, 0.196), paint('#e8dfcc', 0.9), s * 0.071, 0.006, 0)); const p = mesh(new THREE.PlaneGeometry(0.14, 0.196).rotateX(-Math.PI / 2), paper, s * 0.071, 0.0125, 0); p.castShadow = false; h.add(p); return h; };
    this.leftHalf = half(-1); this.rightHalf = half(1); this.turning = group(mesh(new THREE.PlaneGeometry(0.138, 0.194).rotateX(-Math.PI / 2).translate(0.069, 0, 0), paper)); this.turning.position.y = 0.0135; this.turning.visible = false; this.put('book', group(this.leftHalf, this.rightHalf, this.turning), V(0, 0, 0)); this.book.visible = false; this.open = this.openTo = 0; this.text('');
    // The screen: a thin sheet of light that comes and goes.
    this.film = picture(FRAME.w, FRAME.h); this.film.map.generateMipmaps = false; this.film.map.minFilter = THREE.LinearFilter; const wide = 3, tall = wide * FRAME.h / FRAME.w; this.light = new THREE.MeshBasicMaterial({ map: this.film.map, transparent: true, opacity: 0, side: THREE.FrontSide, fog: false });
    const face = new THREE.PlaneGeometry(wide, tall), front = new THREE.Mesh(face.clone().rotateY(Math.PI), this.light), back = new THREE.Mesh(face.clone().translate(0, 0, 0.002), this.light), rim = this.rim = new THREE.MeshBasicMaterial({ color: '#4fc3d6', transparent: true, opacity: 0, fog: false }), bar = (w, h, x, y) => new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.004), rim).translateX(x).translateY(y);
    this.put('screen', group(front, back, bar(wide + 0.02, 0.006, 0, tall / 2 + 0.005), bar(wide + 0.02, 0.006, 0, -tall / 2 - 0.005), bar(0.006, tall, wide / 2 + 0.006, 0), bar(0.006, tall, -wide / 2 - 0.006, 0)), PLACES.screen); this.screen.traverse(o => { o.castShadow = o.receiveShadow = false; }); this.screen.visible = false; this.shown = this.showing = 0;
    this.shine = new THREE.PointLight('#9fc4e8', 0, 5, 1.5); this.shine.position.set(0, 1.4, 0.1); g.add(this.shine);
    this.water = new THREE.MeshStandardMaterial({ color: '#bfe3ea', roughness: 0.05, transparent: true, opacity: 0.55, fog: false });
  }
  put(name, o, at, turn = 0, tip) { o.name = name; o.position.copy(at); if (tip) o.rotation.set(...tip); else o.rotation.y = turn; o.userData.home = { at: o.position.clone(), q: o.quaternion.clone() }; this[name] = o; this.group.add(o); }

  // ---- carrying ----
  // Keeps a thing in a hand: grip() gives the place, and shape(o) sets how it is held there.
  carry(name, grip, shape) { this.moving = this.moving.filter(m => m.o !== this[name]); this.carried.set(this[name], { grip, shape, k: 0, from: this[name].position.clone(), q: this[name].quaternion.clone() }); }
  letGo(name) { this.carried.delete(this[name]); }
  // Moves a thing through the air to a place, or home.
  send(name, seconds = 0.5, at = null) { const o = this[name], h = o.userData.home; this.carried.delete(o); this.moving = this.moving.filter(m => m.o !== o); this.moving.push({ o, t: 0, seconds, from: o.position.clone(), q: o.quaternion.clone(), to: at?.clone() ?? h.at, toQ: h.q }); }
  // What stands along the kitchen wall is left out when the view is from behind it, like the wall itself.
  clear(behind) { if (behind === this.behind) return; this.behind = behind; for (const n of ['pot', 'hers', 'yours', 'hob', 'pan', 'bowl', 'spoon', 'easel', 'pencil']) this[n].visible = !behind; }
  tidy() { for (const n of ['pot', 'hers', 'spoon', 'bowl', 'can', 'pencil']) if (this.carried.has(this[n]) || this[n].position.distanceTo(this[n].userData.home.at) > 0.01) this.send(n, 0.6); this.pour(null); this.letGo('book'); this.book.visible = false; this.heat = 0; this.show(false); }

  // ---- steam, and anything poured ----
  steam(at, amount = 1) { this.puffs.push({ at, amount, next: 0 }); return this.puffs.at(-1); }
  still(s) { this.puffs = this.puffs.filter(p => p !== s); }
  // from() is where it leaves, floor the height it lands at. Null stops it.
  pour(from, floor, colour = '#bfe3ea', rose = false) { this.pouring = from && { from, floor, rose }; if (from) this.water.color.set(colour); }
  drop(make) { let o = this.drops.find(d => !d.visible && d.userData.kind === make.kind); if (!o) { o = make.make(); o.userData.kind = make.kind; this.drops.push(o); this.group.add(o); } o.visible = true; o.userData.t = 0; return o; }

  fill(name, k, colour) { const d = this[name].userData.drink; this[name].userData.full = k; d.visible = k > 0.02; d.position.y = 0.012 + 0.068 * clamp(k, 0, 1); if (colour) d.material.color.set(colour); }
  dish(kind) { const [, sauce, bits] = DISHES[kind]; this.food.material.color.set(sauce); this.kind = kind; [...this.bits, ...this.raw].forEach((b, i) => b.material.color.set(bits[i % bits.length])); this.cook(0); }
  // k: nothing in the pan at 0, just cooked at 1, burnt by 1.6.
  cook(k) { const [, sauce, bits] = DISHES[this.kind], burnt = new THREE.Color('#1a100a'), dark = clamp((k - 1.05) / 0.55, 0, 0.85), raw = clamp(k, 0, 1); this.food.visible = k > 0; this.food.scale.set(0.9 + 0.1 * raw, 0.7 + raw * 0.3, 0.9 + 0.1 * raw); this.food.material.color.set(sauce).lerp(new THREE.Color('#fff2d8'), 0.35 * (1 - raw)).lerp(burnt, dark);
    this.bits.forEach((b, i) => { b.visible = k > 0; b.position.y = 0.036 - b.userData.at[1] ** 2 * 1.9; b.material.color.set(bits[i % 3]).lerp(burnt, dark); }); this.raw.forEach(b => { b.visible = k === 0; }); }
  stir(a) { this.bits.forEach(b => { const [p, r] = b.userData.at; b.position.x = Math.cos(p + a * 0.35) * r; b.position.z = Math.sin(p + a * 0.35) * r; }); }

  // ---- easel, book, screen ----
  blank() { const { c, map } = this.sheet; c.fillStyle = SHEET.paper; c.fillRect(0, 0, SHEET.w, SHEET.h); c.fillStyle = '#0000000a'; for (let i = 0; i < 900; i++) c.fillRect((i * 97) % SHEET.w, (i * 61.7) % SHEET.h, 2, 1); map.needsUpdate = true; }
  onSheet(x, y, out = V(0, 0, 0)) { this.board.updateWorldMatrix(true, false); return this.board.localToWorld(out.set((x / SHEET.w - 0.5) * 0.6, (0.5 - y / SHEET.h) * 0.484, 0.004)); }
  text(words) { const { c, map } = this.leaf; c.fillStyle = '#ece3d0'; c.fillRect(0, 0, 512, 680); c.fillStyle = '#3a322b'; c.font = '25px Georgia, serif'; let y = 74, l = ''; for (const w of `${words} `.repeat(words ? 6 : 1).split(' ')) { if (c.measureText(`${l}${w}`).width > 400) { c.fillText(l, 56, y); y += 37; l = ''; if (y > 620) break; } l += `${w} `; } map.needsUpdate = true; }
  turnPage() { this.page = 0; this.turning.visible = true; }
  show(on) { this.showing = on ? 1 : 0; if (on) this.screen.visible = true; }

  // Just after her body has moved.
  update(dt) {
    this.clock += dt; const T = this.clock;
    for (const [o, c] of this.carried) { c.k = Math.min(1, c.k + dt / 0.18); o.position.copy(c.grip()); o.quaternion.identity(); c.shape(o, T); if (c.k < 1) { o.position.lerpVectors(c.from, o.position.clone(), c.k); o.quaternion.copy(c.q.clone().slerp(o.quaternion, c.k)); } }
    this.moving = this.moving.filter(m => { m.t = Math.min(1, m.t + dt / m.seconds); const k = smooth(m.t); m.o.position.lerpVectors(m.from, m.to, k); m.o.position.y += Math.sin(Math.PI * k) * Math.min(0.08, m.from.distanceTo(m.to) * 0.2); m.o.quaternion.copy(m.q).slerp(m.toQ, k); return m.t < 1; });
    for (const p of this.puffs) if ((p.next -= dt) < 0 && p.amount > 0) { p.next = 0.16 / p.amount; const o = this.drop({ kind: 'puff', make: () => new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, transparent: true, depthWrite: false, fog: false, color: '#c9d6da' })) }); o.position.copy(p.at()); o.userData.v = V((Math.random() - 0.5) * 0.03, 0.11 + Math.random() * 0.05, (Math.random() - 0.5) * 0.03); o.userData.a = 0.055 + 0.045 * Math.min(2, p.amount); }
    if (this.pouring) { const p = this.pouring, n = p.rose ? 4 : 5; for (let i = 0; i < n; i++) { const o = this.drop({ kind: 'drop', make: () => { const d = new THREE.Mesh(this.bead ??= new THREE.SphereGeometry(0.0042, 8, 6).scale(0.8, 2.4, 0.8), this.water); return d; } }); o.position.copy(p.from()); o.position.y -= i * 0.006; const s = p.rose ? 0.16 : 0.012; o.userData.v = V((Math.random() - 0.5) * s, -0.3, (Math.random() - 0.5) * s); o.userData.floor = p.floor; } }
    for (const o of this.drops) { if (!o.visible) continue; const u = o.userData; u.t += dt; o.position.addScaledVector(u.v, dt); if (u.kind === 'drop') { u.v.y -= 9.8 * dt; if (o.position.y < u.floor || u.t > 2) o.visible = false; } else { const k = u.t / 1.7; o.scale.setScalar(0.03 + 0.12 * k); o.material.opacity = u.a * Math.sin(Math.PI * Math.min(1, k)); if (k >= 1) o.visible = false; } }
    this.warm = lerp(this.warm ?? 0, this.heat, 1 - Math.exp(-dt * 1.6)); this.ring.material.color.setRGB(2.2 * this.warm, 0.26 * this.warm, 0.05 * this.warm);
    this.open += (this.openTo - this.open) * (1 - Math.exp(-dt * 5)); this.leftHalf.rotation.z = -(1 - this.open) * Math.PI * 0.98 - 0.12 * this.open; this.rightHalf.rotation.z = 0.12 * this.open;
    if (this.turning.visible) { this.page += dt / 0.9; this.turning.rotation.z = 0.12 + smooth(Math.min(1, this.page)) * (Math.PI - 0.24); if (this.page >= 1) this.turning.visible = false; }
    if (this.shown !== this.showing) { this.shown = clamp(this.shown + Math.sign(this.showing - this.shown) * dt / 0.9, 0, 1); const k = smooth(this.shown); this.light.opacity = k * 0.94; this.rim.opacity = k * 0.8; this.screen.scale.set(1, Math.max(0.01, k), 1); if (!this.shown) this.screen.visible = false; }
    this.shine.intensity = this.shown * 3.2;
  }
}
