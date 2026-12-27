import * as THREE from 'three';
import { place } from './places.js';
import { onGround, inReach } from './floor.js';
import { LEVEL } from './quality.js';
import { goneAt, onRoom, BOUNDS } from './room.js';
import { PLACES, PIECES, THINGS } from '../touchables.js';

// Finds what is under the pointer, down to its real shape, and makes it glow softly.
// Each place is one large mesh, so its triangles are shared out over the boxes in touchables.js once, when somebody first points at something there.
const V3 = THREE.Vector3, step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const size = b => (b[1] - b[0]) * (b[3] - b[2]) * (b[5] - b[4]), small = i => !i.floor && [...(i.boxes ?? []), ...(i.solid ?? [])].every(b => Math.max(b[1] - b[0], b[3] - b[2], b[5] - b[4]) < 0.5);
const inside = (b, x, y, z) => x >= b[0] && x <= b[1] && y >= b[2] && y <= b[3] && z >= b[4] && z <= b[5];
const SUN = new V3(Math.sin(0.419), 0.0733, -Math.cos(0.419)).normalize(), GROUND = /^(floor|sand|deck|sea|sky|window|land|water|grass)$/;
// Which of the boxes a point belongs to: the smallest one round it, or -1.
export function boxAt(items, x, y, z) { let best = -1, least = Infinity; items.forEach((it, i) => { for (const b of it.boxes ?? []) if (inside(b, x, y, z)) { const s = size(b); if (s < least) { least = s; best = i; } } for (const b of it.solid ?? []) if (inside(b, x, y, z)) { const s = size(b); if (s < least) { least = s; best = i; } } }); return best; }
// Whether a side of the room has dissolved for this camera. The same rule as gone() in room.js and melt() in places.js.
export function dissolved(id, p, c, back = 1) {
  if (id === 'cafe') return p.z > 3.4 && back > 0 && step(2.8, 3.4, c.z) > 0.5;
  if (id === 'adventure') return !!place.now?.gone(p, c);
  return id === 'home' && goneAt(p) > 0.4;
}

const GLOW = {
  vertexShader: 'varying vec3 vN, vV; void main() { vec4 p = modelViewMatrix * vec4( position, 1.0 ); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; gl_Position.z -= 0.0004 * gl_Position.w; }',
  fragmentShader: 'varying vec3 vN, vV; uniform float on; void main() { float e = 1.0 - abs( dot( normalize( vN + 1e-5 ), normalize( vV ) ) ); gl_FragColor = vec4( vec3( 1.0, 0.78, 0.5 ) * ( 0.045 + 0.22 * e * e ) * on, 1.0 ); }',
};

export class Reach {
  // stage(): the pieces bought in the store. things(): what the activities use. people(): [{ id, body } or { id, dog }].
  constructor({ scene, camera, canvas, stage, things, people }) {
    Object.assign(this, { scene, camera, canvas, stage, things, people }); this.ray = new THREE.Raycaster(); this.ray.params.Points.threshold = 0; this.known = new Map(); onRoom(() => this.known.clear()); this.shown = null; this.now = null; this.until = 0; this.t = 0;
    this.glow = new THREE.ShaderMaterial({ ...GLOW, uniforms: { on: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  }
  // The shapes of the place they are in now: for each item, the triangles that are its own.
  get here() {
    const items = PLACES[place.id], group = this.scene.getObjectByName({ home: 'apartment' }[place.id] ?? place.id); let k = this.known.get(place.id);
    if (k?.group === group || !group) return k ?? { items, parts: [] };
    const parts = []; for (const mesh of group.children) {
      if (!mesh.isMesh || mesh.isInstancedMesh || GROUND.test(mesh.name) || mesh.material.transparent || !mesh.geometry.index || mesh.geometry.index.count < 30) continue;
      const p = mesh.geometry.attributes.position, idx = mesh.geometry.index.array, of = items.map(() => []), rest = []; if (mesh.material.isShaderMaterial) continue;
      for (let t = 0; t < idx.length; t += 3) {
        const a = idx[t], b = idx[t + 1], c = idx[t + 2], i = boxAt(items, (p.getX(a) + p.getX(b) + p.getX(c)) / 3, (p.getY(a) + p.getY(b) + p.getY(c)) / 3, (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3); (i < 0 ? rest : of[i]).push(a, b, c);
      }
      const add = (item, list) => { if (!list.length) return; const box = new THREE.Box3(), v = new V3(); for (const i of list) box.expandByPoint(v.fromBufferAttribute(p, i)); parts.push({ item, mesh, box, index: new Uint32Array(list) }); };
      of.forEach((l, i) => add(items[i], l)); add(null, rest);
    }
    if (!parts.length) return { items, parts }; // still loading
    this.known.clear(); this.known.set(place.id, k = { group, items, parts }); return k;
  }
  // What a click there would be on: { item, at, far, root }, or null for the floor and for nothing at all.
  pick(e) {
    const r = this.canvas.getBoundingClientRect(), at = (x, y) => this.cast(new THREE.Vector2((e.clientX + x - r.left) / r.width * 2 - 1, 1 - (e.clientY + y - r.top) / r.height * 2)), hit = at(0, 0);
    // A finger is wide: just beside something small counts as on it, so long as nothing else was touched.
    if (e.pointerType === 'touch' && (!hit || !hit.item.person && !small(hit.item) && !hit.root)) for (let k = 0; k < 8; k++) { const h = at(Math.cos(k * 0.785) * 10, Math.sin(k * 0.785) * 10); if (h && !h.item.person && (small(h.item) || h.root) && (!hit || h.far < hit.far + 0.3)) return h; }
    return hit;
  }
  cast(xy) {
    this.camera.updateMatrixWorld(); this.ray.setFromCamera(xy, this.camera); const ray = this.ray.ray, eye = ray.origin, id = place.id, back = -ray.direction.z, { items, parts } = this.here; let best = null, near = Infinity; const v = new V3(), a = new V3(), b = new V3(), c = new V3();
    const take = (item, p, root, part) => { const far = p.distanceTo(eye); if (far < near) { near = far; best = { item, at: p.clone(), far, root, part }; } };
    const box = new THREE.Box3(), open = p => !dissolved(id, p, eye, back);
    for (const p of parts) {
      if (!ray.intersectBox(p.box, v) || !p.box.containsPoint(eye) && v.distanceTo(eye) > near) continue; const pos = p.mesh.geometry.attributes.position, idx = p.index;
      for (let t = 0; t < idx.length; t += 3) { a.fromBufferAttribute(pos, idx[t]); b.fromBufferAttribute(pos, idx[t + 1]); c.fromBufferAttribute(pos, idx[t + 2]); if (ray.intersectTriangle(a, b, c, false, v) && v.distanceTo(eye) < near && open(v)) take(p.item, v, null, p); }
    }
    const solid = (item, b, root) => { box.min.set(b[0], b[2], b[4]); box.max.set(b[1], b[3], b[5]); if (!box.containsPoint(eye) && ray.intersectBox(box, v) && open(v)) take(item, v, root, parts.find(p => p.item === item)); };
    for (const item of items) {
      for (const b of item.solid ?? []) solid(item, b);
      for (const [x, y, z, r] of item.balls ?? []) if (ray.intersectSphere(new THREE.Sphere(a.set(x, y, z), r), v) && v.distanceTo(eye) > 0.3 && open(v)) take(item, v);
      if (item.bulbs) this.scene.getObjectByName('cafe')?.traverse(o => { if (o.name !== 'bulbs') return; const m = new THREE.Matrix4(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); if (ray.intersectSphere(new THREE.Sphere(a.setFromMatrixPosition(m), item.bulbs), v)) take(item, v); } });
    }
    for (const [item, root] of this.loose()) {
      if (!root.visible) continue; for (const b of item.solid ?? []) solid(item, b, root);
      const h = this.ray.intersectObject(root, true).find(h => !h.object.isPoints && h.object.visible && h.object.material.blending !== THREE.AdditiveBlending && h.point.y > 0.02); if (h) take(item, h.point, root);
    }
    // The floor hides whatever is under it, and a click there means walking.
    const land = onGround(eye, ray.direction), floor = land && new V3(land.x, land.y, land.z), down = floor ? floor.distanceTo(eye) : Infinity, on = { adventure: f => inReach(f.x, f.z), home: f => f.x > BOUNDS[0] && f.x < BOUNDS[1] && f.z > BOUNDS[2] && f.z < BOUNDS[3], beach: f => f.z > -6.8 && Math.hypot(f.x, f.z) < 60, cafe: f => Math.abs(f.x) < 5.2 && Math.abs(f.z) < 5.5 }[id];
    const walks = floor && on(floor); if (walks && down < near - (id === 'adventure' ? -0.06 : 0.004)) { near = down; best = null; }
    for (const w of this.people()) this.person(w, take);
    if (best && !best.item) best = { ...best, item: OTHER[id] };
    if (!best && !walks) best = this.beyond(ray, id);
    return best && { ...best, floor: walks ? floor : null };
  }
  *loose() {
    if (place.id !== 'home') return; const t = this.things(), s = this.stage(), seen = new Set();
    for (const n in THINGS) if (t?.[n]) { seen.add(t[n]); yield [THINGS[n], t[n]]; }
    for (const id of s?.on ?? []) if (PIECES[id] && s.made[id]) yield [{ id, ...PIECES[id] }, s.made[id].root];
  }
  person({ item, body, dog, horse, ball, wide = 0.17 }, take) {
    const ray = this.ray.ray, on = new V3(), hit = (a, b, r) => { if (ray.distanceSqToSegment(a, b, on) < r * r && on.distanceTo(ray.origin) > 0.4) take(item, on); };
    if (dog) { const h = dog.headAt(), y = dog.root.position.y; hit(h, h.clone().setY(h.y + 0.001), 0.17); hit(new V3(dog.x, y + 0.14, dog.z), new V3(dog.x, y + 0.42, dog.z), 0.2); return; }
    if (horse) { const at = (x, y, z) => horse.root.localToWorld(new V3(x, y, z)); hit(at(0, 1.1, -0.6), at(0, 1.1, 0.5), 0.42); hit(at(0, 1.3, 0.6), at(0, 1.75, 1.3), 0.2); hit(at(0, 0.2, 0.6), at(0, 0.9, 0.6), 0.22); hit(at(0, 0.2, -0.6), at(0, 0.9, -0.6), 0.22); return; }
    if (ball) { const c = new V3(ball.x, ball.y + 0.25, ball.z); hit(c, c.clone().setY(c.y + 0.3), 0.4); return; }
    const head = body.pos('Head'), hips = body.pos('Hips'); head.y += 0.12; hit(head, hips, wide); for (const s of ['Left', 'Right']) { const knee = body.pos(`${s}Leg`); hit(hips, knee, wide * 0.7); hit(knee, body.pos(`${s}Foot`), wide * 0.6); hit(body.pos(`${s}Arm`), body.pos(`${s}Hand`), 0.08); }
  }
  // Too far away to have a shape here.
  beyond(ray, id) {
    const d = ray.direction, of = n => PLACES[id].find(i => i.id === n), at = ray.at(40, new V3());
    const item = id === 'home' ? of('window') : id === 'cafe' ? of(d.y > 0.12 ? 'sky' : 'city') : id === 'adventure' ? of(d.y > 0.02 ? 'sky' : 'hills') : d.angleTo(SUN) < 0.09 ? of('sun') : of(d.y > 0.01 || d.z > 0.2 ? 'sky' : 'sea');
    return { item, at, far: Infinity };
  }

  // ---- the glow ----
  // Lights something up until told otherwise, or for a moment.
  show(hit, seconds = Infinity) {
    const key = hit && (hit.root ?? hit.part) || null; this.until = this.t + seconds; if (key === this.now) return; this.now = key; if (!key) return;
    this.drop(); const group = this.shown = new THREE.Group(); this.follows = []; this.made = [];
    const lay = (geometry, from) => { const m = new THREE.Mesh(geometry, this.glow); m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 5; m.raycast = () => {}; from.updateWorldMatrix(true, false); m.matrix.copy(from.matrixWorld); this.follows.push([m, from]); group.add(m); };
    if (hit.root) hit.root.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.geometry.attributes.normal && o.material.blending !== THREE.AdditiveBlending) lay(o.geometry, o); });
    else for (const p of this.here.parts) if (p.item === hit.item && p.mesh.geometry.attributes.normal) { const g = new THREE.BufferGeometry(); for (const n of ['position', 'normal']) g.setAttribute(n, p.mesh.geometry.attributes[n]); g.setIndex(new THREE.BufferAttribute(p.index, 1)); this.made.push(g); lay(g, p.mesh); }
    this.scene.add(group);
  }
  drop() { if (!this.shown) return; this.scene.remove(this.shown); for (const g of this.made) { g.deleteAttribute('position'); g.deleteAttribute('normal'); g.dispose(); } this.shown = null; this.glow.uniforms.on.value = 0; }
  update(dt) {
    this.t += dt; if (!this.shown) return; if (this.t > this.until) this.now = null; const u = this.glow.uniforms.on; u.value += ((this.now ? 1 : 0) - u.value) * Math.min(1, dt * (this.now ? 14 : 6));
    if (!this.now && u.value < 0.02) this.drop(); else for (const [m, from] of this.follows) { m.matrix.copy(from.matrixWorld); m.visible = from.visible; }
  }
}
// Walls and whatever else has no box of its own.
export const OTHER = {
  home: { id: 'wall', what: 'the wall', plain: true, moves: ['raise_eyebrow', 'shrug', 'tilt_head'], lines: ['That’s a wall. A good one, though.', 'Knocking? Next door’s asleep.', 'I keep meaning to hang something there.'] },
  beach: { id: 'driftwood', what: 'something half-hidden in the sand', plain: true, moves: ['face_curious', 'shrug'], lines: ['Finders keepers.', 'The sea leaves the strangest presents.'] },
  cafe: { id: 'terrace', what: 'part of the rooftop café', plain: true, moves: ['look_around', 'nod'], lines: ['Somebody put a lot of love into this place.', 'I notice something new every time we come here.'] },
  adventure: { id: 'village', what: 'part of the village', plain: true, moves: ['look_around', 'nod'], lines: ['Old place. It’s seen some things.', 'I wonder who built that.'] },
};
export const FLOORS = {
  home: { id: 'floor', what: 'the floor', plain: true, moves: ['look_down', 'giggle'], lines: ['Did you drop something?', 'Mind the wet bit. That’s from my boots.'] },
  beach: { id: 'sand', what: 'the sand', plain: true, moves: ['look_down', 'face_content'], lines: ['Still warm. Feel it.', 'We’ll be finding that in our shoes for a week.'] },
  cafe: { id: 'deck', what: 'the wooden deck', plain: true, moves: ['look_down', 'shrug'], lines: ['It creaks in one spot. I’ll find it again.', 'Did you drop something?'] },
  adventure: { id: 'path', what: 'the ground', plain: true, moves: ['look_down', 'shrug'], lines: ['Tracks. Ours, probably.', 'That way? I’m with you.'] },
};
