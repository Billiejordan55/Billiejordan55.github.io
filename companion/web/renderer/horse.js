import * as THREE from 'three';
import { Spring, wander, smooth } from './motion.js';
import { LEVEL } from './quality.js';

// The horses of the adventure world. The shape is "HORSE [DRAFT HORSE]" by BlueMesh, fitted out by adventure/horse.py; how they move is worked out here, as with Ruby in dog.js.
// In a horse's own space x is its left, y is up and z is the way it faces. Every bone's rest rotation is zero. Metres, seconds, radians unless a name says degrees.
const { clamp, lerp } = THREE.MathUtils, V3 = THREE.Vector3, Q4 = THREE.Quaternion, RAD = Math.PI / 180, TAU = Math.PI * 2;
const X = new V3(1, 0, 0), Y = new V3(0, 1, 0), Z = new V3(0, 0, 1), about = (axis, deg) => new Q4().setFromAxisAngle(axis, deg * RAD);
const near = a => Math.atan2(Math.sin(a), Math.cos(a)), swap = (s, from, to) => { if (!s.includes(from)) throw new Error(`horse shader: ${from}`); return s.replace(from, to); };
export const ROOM = 0.55; // half the width it needs
export const PACES = { walk: 1.7, trot: 3.5, canter: 7 };
// When each hoof leaves the ground, as a share of the stride. The gaits run into each other as it speeds up. down: how much of the stride a hoof stays on the ground. beat: strides a second. rise: how far the back goes up and down.
const GAITS = [
  { pace: 0, at: { LH: 0, LF: 0.25, RH: 0.5, RF: 0.75 }, down: 0.66, beat: 0.55, rise: 0, rock: 0, lift: 0.08 },
  { pace: 1.7, at: { LH: 0, LF: 0.22, RH: 0.5, RF: 0.72 }, down: 0.62, beat: 0.98, rise: 0.014, rock: 0.4, lift: 0.11 },
  { pace: 2.4, at: { LH: 0, LF: 0.44, RH: 0.5, RF: 0.94 }, down: 0.5, beat: 1.3, rise: 0.03, rock: 0.5, lift: 0.14 },
  { pace: 3.6, at: { LH: 0, LF: 0.5, RH: 0.5, RF: 1 }, down: 0.42, beat: 1.42, rise: 0.045, rock: 0.4, lift: 0.17 },
  { pace: 5.2, at: { LH: 0, LF: 0.36, RH: 0.27, RF: 0.86 }, down: 0.36, beat: 1.62, rise: 0.055, rock: 3.4, lift: 0.19 },
  { pace: 7.2, at: { LH: 0, LF: 0.42, RH: 0.22, RF: 0.70 }, down: 0.30, beat: 1.85, rise: 0.065, rock: 4.2, lift: 0.21 },
];
export function gaitAt(pace) {
  let i = 0; while (i < GAITS.length - 2 && pace > GAITS[i + 1].pace) i++; const a = GAITS[i], b = GAITS[i + 1], t = clamp((pace - a.pace) / (b.pace - a.pace), 0, 1), g = { at: {} };
  for (const k of ['down', 'beat', 'rise', 'rock', 'lift']) g[k] = lerp(a[k], b[k], t); for (const k in a.at) g.at[k] = a.at[k] + (((b.at[k] - a.at[k] + 0.5) % 1 + 1) % 1 - 0.5) * t; return g;
}
const LEGS = { LF: ['fore', 'shin', 'hoof', 'L', 1], RF: ['fore', 'shin', 'hoof', 'R', -1], LH: ['thigh', 'gaskin', 'hock', 'L', 1, 'heel'], RH: ['thigh', 'gaskin', 'hock', 'R', -1, 'heel'] };
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
export const COATS = { bay: { grey: 0, tone: '#ffffff', hair: '#120d0a', cloth: '#7a1414' }, grey: { grey: 1, tone: '#a9adb3', hair: '#c9c7c2', cloth: '#1d3f5e' }, black: { grey: 1, tone: '#1d1b1c', hair: '#0a0909', cloth: '#5a4312' }, chestnut: { grey: 0, tone: '#ffb27a', hair: '#7a3d1c', cloth: '#2f4a25' } };

function shape(d) {
  const g = new THREE.BufferGeometry(), q = new Uint16Array(bytes(d.position)), p = new Float32Array(q.length); for (let i = 0; i < q.length; i++) p[i] = d.lo[i % 3] + q[i] / 65535 * d.size[i % 3];
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Int8Array(bytes(d.normal)), 4), 3, 0, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(bytes(d.uv)), 2, true)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(bytes(d.index)), 1));
  const joint = new Uint8Array(bytes(d.joint)), weight = new Uint8Array(bytes(d.weight)), n = p.length / 3, each = joint.length / n, four = a => { if (each === 4) return a; const o = new Uint8Array(n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < each; k++) o[i * 4 + k] = a[i * each + k]; return o; };
  g.setAttribute('skinIndex', new THREE.BufferAttribute(four(joint), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(four(weight), 4, true)); if (d.tone) g.setAttribute('tone', new THREE.BufferAttribute(new Uint8Array(bytes(d.tone)), 2, true)); if (d.colour) g.setAttribute('paint', new THREE.BufferAttribute(new Uint8Array(bytes(d.colour)), 4, true)); return g;
}
export async function loadHorses(base) {
  const load = async (name, colour) => { const t = await new THREE.TextureLoader().loadAsync(base + name); if (colour) t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; return t; };
  const [r, coat, bumps, strands] = await Promise.all([fetch(`${base}horse${LEVEL.small ? '-phone' : ''}.json`), load('coat.webp', true), load('coat-normal.webp'), load('strands.webp')]); if (!r.ok) throw new Error(`horse.json: ${r.status}`); const d = await r.json();
  return { d, coat, bumps, strands, body: shape(d.body), hair: shape(d.hair), tack: shape(d.tack) };
}

export class Horse {
  // kit: from loadHorses(). ground(x, z): how high the ground is. ridden: whether it wears a saddle.
  constructor(kit, { name, coat = 'bay', ridden = true, ground = () => 0, seed = 1 }) {
    this.name = name; this.coat = coat; this.ground = ground; this.seed = seed; this.ridden = ridden; const { d } = kit; this.root = new THREE.Group(); this.root.name = `horse-${name.toLowerCase()}`; this.bones = {}; this.rest = {}; this.above = {}; this.order = [];
    for (const b of d.bones) { const o = new THREE.Bone(), at = new V3(...b.at), up = d.bones[b.parent]; o.name = b.name; this.bones[b.name] = o; this.rest[b.name] = at; this.order.push(b.name); if (up) { this.above[b.name] = up.name; this.bones[up.name].add(o); o.position.copy(at).sub(this.rest[up.name]); } else { this.root.add(o); o.position.copy(at); } }
    this.w = {}; for (const n of this.order) this.w[n] = { p: this.rest[n].clone(), q: new Q4() };
    this.legs = {}; for (const [k, [a, b, c, side, s, e]] of Object.entries(LEGS)) { const r = n => this.rest[n + side], foot = r(e ?? c), l = this.legs[k] = { up: a + side, low: b + side, shank: c + side, tip: e && e + side, s, front: !e, U: r(a).distanceTo(r(b)), L: r(b).distanceTo(r(c)), home: new V3(foot.x, 0, foot.z), high: foot.y, pole: new V3(0, 0, 1) }; l.up0 = this.frame(r(b).clone().sub(r(a)), l.pole); l.low0 = this.frame(r(c).clone().sub(r(b)), l.pole); if (e) l.cannon = r(c).clone().sub(foot); }
    this.x = this.z = this.turn = 0; this.pace = this.want = 0; this.toward = null; this.stride = seed * 0.37 % 1; this.time = seed * 13.7; this.rate = 0; this.grazing = 0; this.lean = 0; this.y = 0; this.tip = 0; this.hold = null; this.look = null; this.offs = {};
    this.s = Object.fromEntries(['bend', 'nod', 'yaw', 'pitch', 'graze', 'earL', 'earR', 'swish', 'collect', 'roll', 'step'].map(k => [k, new Spring()])); this.shared = { time: { value: 0 }, breath: { value: 0 } };
    this.dress(kit); this.update(0.001);
  }
  dress(kit) {
    const order = this.order.map(n => this.bones[n]), tone = COATS[this.coat], { shared } = this; this.root.updateMatrixWorld(true); const skeleton = new THREE.Skeleton(order), skinned = (g, m, name) => { const o = new THREE.SkinnedMesh(g, m); o.name = name; o.frustumCulled = false; o.castShadow = o.receiveShadow = true; this.root.add(o); o.bind(skeleton, new THREE.Matrix4()); return o; };
    const hide = new THREE.MeshPhysicalMaterial({ map: kit.coat, normalMap: kit.bumps, roughness: 0.52, sheen: 0.25, sheenRoughness: 0.4, sheenColor: new THREE.Color(tone.tone).multiplyScalar(0.5) }); hide.onBeforeCompile = s => { Object.assign(s.uniforms, shared, { grey: { value: tone.grey }, tone_: { value: new THREE.Color(tone.tone) } });
      s.vertexShader = swap(swap(s.vertexShader, '#include <common>', '#include <common>\nuniform float breath; varying vec3 vRest;'), '#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; transformed += normal * breath * smoothstep( -0.45, 0.0, position.z ) * smoothstep( 0.65, 0.3, position.z ) * smoothstep( 0.7, 0.95, position.y );');
      s.fragmentShader = swap(swap(s.fragmentShader, '#include <common>', `#include <common>\nuniform float grey; uniform vec3 tone_; varying vec3 vRest; float h3( vec3 p ) { p = fract( p * 0.1031 ); p += dot( p, p.zyx + 31.32 ); return fract( ( p.x + p.y ) * p.z ); }
        float n3( vec3 p ) { vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); vec2 e = vec2( 0.0, 1.0 ); return mix( mix( mix( h3( i ), h3( i + e.yxx ), f.x ), mix( h3( i + e.xyx ), h3( i + e.yyx ), f.x ), f.y ), mix( mix( h3( i + e.xxy ), h3( i + e.yxy ), f.x ), mix( h3( i + e.xyy ), h3( i + e.yyy ), f.x ), f.y ), f.z ); }`), '#include <map_fragment>', `#include <map_fragment>
        float lum = dot( diffuseColor.rgb, vec3( 0.35, 0.5, 0.15 ) ), white = smoothstep( 0.22, 0.5, min( diffuseColor.r, diffuseColor.b * 1.3 ) ), dapple = smoothstep( 0.2, 0.85, 0.7 * n3( vRest * 19.0 + 7.3 ) + 0.3 * n3( vRest * 43.0 ) ) * smoothstep( 0.6, 1.0, vRest.y );
        vec3 coat = mix( diffuseColor.rgb * mix( vec3( 1.0 ), tone_, 1.0 - white ), mix( tone_ * ( 0.35 + 3.2 * lum ) * ( 0.8 + 0.45 * dapple ), diffuseColor.rgb, white * 0.8 ), grey ); if ( vRest.y < 0.98 && vRest.y > 0.6 && abs( vRest.x ) < 0.11 && vRest.z < -0.05 && vRest.z > -0.6 && lum < 0.03 ) coat = tone_ * 0.12; diffuseColor.rgb = coat;`); };
    const mane = new THREE.MeshStandardMaterial({ color: tone.hair, roughness: 0.55, side: THREE.DoubleSide, alphaTest: 0.3, alphaToCoverage: true }); mane.userData.maps = [kit.strands]; mane.onBeforeCompile = s => { Object.assign(s.uniforms, shared, { strands: { value: kit.strands } });
      s.vertexShader = swap(swap(s.vertexShader, '#include <common>', '#include <common>\nattribute vec2 tone; uniform float time; varying vec2 vTone, vStrand; varying float vLow;'), '#include <begin_vertex>', '#include <begin_vertex>\nvTone = tone * 2.0; vLow = position.y; vStrand = uv; transformed += tone.y * 2.0 * vec3( 0.05 * sin( time * 1.7 + position.y * 5.0 + position.z * 4.0 ), 0.0, 0.03 * sin( time * 2.3 + position.y * 7.0 ) );');
      s.fragmentShader = swap(swap(s.fragmentShader, '#include <common>', '#include <common>\nuniform sampler2D strands; varying vec2 vTone, vStrand; varying float vLow;'), '#include <map_fragment>', `float hair = texture2D( strands, vStrand ).r; diffuseColor.a = smoothstep( 0.05, 0.55, hair ); // the long hair of the lower legs is pale, as the legs are
        diffuseColor.rgb = mix( mix( diffuseColor.rgb, vec3( 0.62, 0.58, 0.51 ), smoothstep( 0.62, 0.5, vLow ) * step( vTone.y, 0.32 ) ), diffuseColor.rgb + vec3( 0.030, 0.021, 0.014 ), smoothstep( 0.5, 0.62, vLow ) * hair ) * vTone.x * ( 0.45 + 0.75 * hair );`); };
    const leather = new THREE.MeshStandardMaterial({ roughness: 0.5, side: THREE.DoubleSide }); leather.onBeforeCompile = s => { s.uniforms.cloth = { value: new THREE.Color(tone.cloth) }; s.vertexShader = swap(swap(s.vertexShader, '#include <common>', '#include <common>\nattribute vec4 paint; varying vec3 vPaint, vRest;'), '#include <begin_vertex>', '#include <begin_vertex>\nvPaint = paint.rgb; vRest = position;');
      s.fragmentShader = swap(swap(swap(s.fragmentShader, '#include <common>', '#include <common>\nuniform vec3 cloth; varying vec3 vPaint, vRest; bool woven, steel;'), '#include <map_fragment>', 'woven = vPaint.r > 0.9 && vPaint.g < 0.1; steel = vPaint.b > 0.5; diffuseColor.rgb = woven ? cloth * ( 0.8 + 0.25 * sin( vRest.z * 900.0 ) * sin( vRest.y * 900.0 ) ) : vPaint * ( 0.85 + 0.3 * fract( sin( dot( floor( vRest * 160.0 ), vec3( 12.9, 78.2, 37.7 ) ) ) * 43758.5 ) );'), '#include <roughnessmap_fragment>', 'float roughnessFactor = woven ? 0.95 : steel ? 0.3 : 0.5;'); s.fragmentShader = swap(s.fragmentShader, '#include <metalnessmap_fragment>', 'float metalnessFactor = steel ? 0.9 : 0.0;'); };
    this.hide = skinned(kit.body, hide, 'horse-coat'); this.mane = skinned(kit.hair, mane, 'horse-hair'); if (this.ridden) this.tack = skinned(kit.tack, leather, 'horse-tack');
    const eye = new THREE.MeshPhysicalMaterial({ color: '#0d0705', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.04 }), { r, at } = kit.d.eye; for (const s of [1, -1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), eye); e.position.set((at[0] - r * 0.55) * s, at[1], at[2]).sub(this.rest.head); this.bones.head.add(e); }
    this.bit = new V3(...kit.d.bit); this.stirrup = new V3(...kit.d.stirrup);
    if (this.ridden) { const n = 11, g = new THREE.BufferGeometry(), index = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 2 * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage)); for (let s = 0; s < 2; s++) for (let i = 0; i < n - 1; i++) for (let k = 0; k < 4; k++) { const a = (s * n + i) * 4 + k, b = (s * n + i) * 4 + (k + 1) % 4; index.push(a, b, b + 4, a, b + 4, a + 4); } g.setIndex(index); this.reins = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#241009', roughness: 0.55, side: THREE.DoubleSide })); this.reins.frustumCulled = false; this.reins.castShadow = true; this.root.add(this.reins); }
  }
  // The room it takes up, as two circles: shoulders and haunches.
  get spots() { const s = Math.sin(this.turn), c = Math.cos(this.turn); return [0.62, -0.5].map(k => ({ x: this.x + s * k, z: this.z + c * k, r: 0.5 })); }
  place(x, z, turn) { Object.assign(this, { x, z, turn, pace: 0, want: 0, toward: null }); this.y = this.ground(x, z); }

  frame(dir, pole) { const y = dir.clone().normalize().negate(), z = pole.clone().addScaledVector(y, -pole.dot(y)).normalize(), x = new V3().crossVectors(y, z); return new Q4().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); }
  put(n, q) { const b = this.bones[n], u = this.w[this.above[n]], w = this.w[n]; b.quaternion.copy(q); if (u) { w.p.copy(b.position).applyQuaternion(u.q).add(u.p); w.q.copy(u.q).multiply(q); } else { w.p.copy(b.position); w.q.copy(q); } return w; }
  putWorld(n, q) { return this.put(n, this.w[this.above[n]].q.clone().invert().multiply(q)); }
  // A point of its body, given where it is at rest, in the world. For the saddle, the stirrups and the bit.
  carry(bone, rest, out = new V3()) { const w = this.w[bone]; return this.root.localToWorld(out.copy(rest).sub(this.rest[bone]).applyQuaternion(w.q).add(w.p)); }

  update(dt) {
    dt = clamp(dt, 0, 0.1); this.time += dt; const T = this.time, S = this.s, B = this.bones, R = this.rest;
    // ---- where it goes ----
    this.pace += clamp(this.want - this.pace, -dt * 5.5, dt * (this.pace < 2 ? 2.4 : 3.2)); if (Math.abs(this.pace) < 0.02 && !this.want) this.pace = 0;
    let wish = 0; if (this.toward !== null) { const off = near(this.toward - this.turn), most = lerp(1.7, 1.15, clamp(this.pace / 7, 0, 1)); wish = clamp(off * 3, -most, most); if (Math.abs(off) < 0.02 && this.pace < 0.1) this.toward = null; } this.rate += (wish - this.rate) * Math.min(1, dt * 7); this.turn += this.rate * dt;
    const step = this.pace * dt; this.x += Math.sin(this.turn) * step; this.z += Math.cos(this.turn) * step;
    const s = Math.sin(this.turn), c = Math.cos(this.turn), under = z => this.ground(this.x + s * z, this.z + c * z), a = under(0.72), b = under(-0.66), ease = dt > 0.05 ? 1 : 1 - Math.exp(-dt * 12);
    this.y += ((a + b) / 2 - this.y) * ease; this.tip += (Math.atan2(a - b, 1.38) - this.tip) * ease;
    const walks = Math.abs(this.pace) > 0.05 || Math.abs(this.rate) > 0.12, G = gaitAt(Math.max(Math.abs(this.pace), Math.abs(this.rate) * 0.7)), go = smooth(0.1, 1.2, this.pace), fast = smooth(4.2, 5.6, this.pace), trot = smooth(2, 3, this.pace) * (1 - fast); if (walks) this.stride = (this.stride + dt * G.beat) % 1;
    const ph = this.stride * TAU, rise = G.rise * (fast ? Math.sin(ph + 2.4) : Math.sin(ph * 2 + 1.0)), rock = G.rock * Math.sin(ph + (fast ? 0.9 : 0));
    this.root.position.set(this.x, this.y, this.z); this.root.rotation.set(-this.tip, this.turn, 0, 'YXZ'); this.root.updateMatrixWorld();

    // ---- trunk ----
    const roll = S.roll.to(clamp(-this.rate * this.pace * 2.2, -8, 8), 4, 1, dt), low = 0.012 + 0.03 * go + 0.02 * fast; this.shared.time.value = T; this.shared.breath.value = 0.006 * Math.sin(T * lerp(1.3, 4.5, clamp(this.pace / 7, 0, 1)));
    B.root.position.set(R.root.x, R.root.y + rise - low, R.root.z); this.put('root', about(X, -rock + S.graze.x * 5).multiply(about(Z, roll + Math.sin(ph) * go * (1 - fast) * 1.1)));
    const bend = S.bend.to(clamp(this.rate * 14, -16, 16), 5, 1, dt); for (const n of ['back1', 'back2', 'back3', 'croup']) this.put(n, about(Y, -bend * 0.22 + Math.sin(ph) * go * (1 - fast) * 0.9).multiply(about(X, fast * 1.5 * Math.sin(ph + 0.4))));

    // ---- legs: while a hoof is down it goes back as fast as the ground does ----
    const inv = this.root.quaternion.clone().invert(), at = new V3();
    for (const [k, l] of Object.entries(this.legs)) {
      const u = ((this.stride - G.at[k]) % 1 + 1) % 1, air = 1 - G.down, vx = this.rate * l.home.z, vz = this.pace - this.rate * l.home.x, hold = G.down / G.beat, reach = clamp(vz * hold, -1.02, 1.02), side = clamp(vx * hold, -0.4, 0.4), active = walks ? 1 : 0; this.offs[k] ??= { x: 0, z: 0, lift: 0, curl: 0 };
      const t = u < air ? u / air : 1 - (u - air) / G.down, e = u < air ? t * t * (3 - 2 * t) : t, size = clamp(Math.hypot(reach, side) / 0.35, 0, 1), o = this.offs[k], f = dt > 0.05 ? 1 : 1 - Math.exp(-dt * (active ? 40 : 7));
      o.x += ((e - 0.5) * side * active - o.x) * f; o.z += (((e - (l.front ? 0.46 : 0.54)) * reach) * active - o.z) * f; o.lift += ((u < air ? Math.sin(Math.PI * t ** 0.8) * G.lift * size : 0) * active - o.lift) * f; o.curl += ((u < air ? Math.sin(Math.PI * Math.min(1, t * 1.3)) * (t < 0.77 ? 1 : 0) * size : 0) * active - o.curl) * f;
      // The hoof stands on the ground under it, also on a slope.
      at.set(l.home.x + o.x, 0, l.home.z + o.z).applyQuaternion(this.root.quaternion).add(this.root.position); at.y = this.ground(at.x, at.z) + o.lift; at.sub(this.root.position).applyQuaternion(inv);
      const back = clamp(o.z / 0.5, -1.2, 1.2), tip = new V3(at.x, at.y + l.high, at.z);
      if (l.front) {
        // The shoulder blade swings with the leg, and the pastern gives.
        const swing = back * 0.15; this.bones[`blade${l.up.slice(-1)}`].position.copy(R[`blade${l.up.slice(-1)}`]).sub(R.root).add(at.set(0, Math.abs(back) * 0.015 - o.lift * 0.1, swing)); this.put(`blade${l.up.slice(-1)}`, about(X, -back * 6)); const w = this.w[l.up]; w.p.copy(B[l.up].position).applyQuaternion(this.w[this.above[l.up]].q).add(this.w[this.above[l.up]].p);
        const lean = u >= air || !active ? back * 16 : back * 10 + o.curl * 58, ankle = new V3(0, l.high, 0).applyQuaternion(about(X, lean)).add(tip).sub(new V3(0, l.high, 0)); this.bendLeg(l, w.p, ankle, 1); this.putWorld(l.shank, about(X, lean + (o.curl > 0.02 ? o.curl * 14 : 0)));
      } else {
        const w = this.w[l.up]; w.p.copy(B[l.up].position).applyQuaternion(this.w.croup.q).add(this.w.croup.p); const tilt = -back * 24 + o.curl * 34, cannon = about(X, tilt), hock = l.cannon.clone().applyQuaternion(cannon).add(tip); this.bendLeg(l, w.p, hock, 1); this.putWorld(l.shank, cannon); this.putWorld(l.tip, about(X, u >= air || !active ? Math.max(0, -back) * 14 : o.curl * 52));
      }
    }

    // ---- neck, head and tail ----
    const g = S.graze.to(this.grazing && !walks ? 1 : 0, 1.6, 1, dt), idle = 1 - go, chew = g * Math.sin(T * 7) * 1.5, stare = this.look, calmly = (n, q) => wander(T * q, n + this.seed * 7) * idle * (1 - g); let yaw = calmly(3, 0.13) * 16 + bend * 0.9, pitch = calmly(5, 0.17) * 4;
    if (stare && g < 0.3) { const v = this.root.worldToLocal(at.set(stare.x, stare.y ?? 1.5, stare.z)); yaw = lerp(yaw, clamp(Math.atan2(v.x, v.z - 1) / RAD, -50, 50), 0.7 * idle); }
    S.yaw.to(yaw, 2.5, 1, dt); S.pitch.to(pitch, 2.5, 1, dt); const nod = go * (fast ? 4.5 * Math.sin(ph + 0.2) : (1 - trot * 0.75) * 3.6 * Math.sin(ph * 2 + 0.4)), down = g * 84 + (-6 + 6 * trot + 14 * fast) * go * 0.7, level = rock - this.tip / RAD * 0.5;
    for (const [i, n] of ['neck1', 'neck2', 'neck3', 'neck4', 'neck5'].entries()) this.put(n, about(Y, S.yaw.x * 0.14).multiply(about(X, down * [0.56, 0.30, 0.10, 0.02, -0.06][i] + (nod + S.pitch.x + level) * 0.18)));
    this.put('head', about(Y, S.yaw.x * 0.3).multiply(about(X, -down * 0.12 - g * 34 - nod * 0.6 + (this.hold ? 7 : 0) + S.pitch.x * 0.5 + g * 6)).multiply(about(Z, calmly(9, 0.2) * 3))); this.put('jaw', about(X, -15.5 + Math.abs(chew) * 3));
    for (const [n, q, k] of [['earL', 0.31, 1], ['earR', 0.27, -1]]) { const flick = Math.max(0, wander(T * 0.9, k * 5 + this.seed) - 0.86) * 160; this.put(n, about(Y, k * (8 + wander(T * q, 30 + k + this.seed) * 26 * (1 - 0.6 * go) + flick)).multiply(about(X, -fast * 22 + (n === 'earL' ? S.earL : S.earR).to(0, 8, 0.5, dt)))); }
    const swish = Math.max(0, wander(T * 0.35, 40 + this.seed) - 0.45) * 26 * idle; for (let i = 1; i <= 6; i++) this.put(`tail${i}`, about(X, (i === 1 ? 10 * trot + 26 * fast : i < 4 ? 3 * trot + 6 * fast : -4 * fast) + go * 2 * Math.sin(ph * 2 - i * 0.7)).multiply(about(Z, Math.sin(T * 3.1 - i * 0.6) * swish * 0.4 + Math.sin(ph - i * 0.5) * go * 2.5 + wander(T * 0.4, i + this.seed) * 0.8)));
    if (this.reins) this.drawReins();
  }
  bendLeg(l, H, A, pole) {
    const n = A.clone().sub(H), d = clamp(n.length(), Math.abs(l.U - l.L) + 0.01, (l.U + l.L) * 0.9992); n.normalize(); const p = new V3(0, 0, pole); p.addScaledVector(n, -p.dot(n)).normalize(); const c = clamp((l.U ** 2 + d * d - l.L ** 2) / (2 * l.U * d), -1, 1), knee = H.clone().addScaledVector(n, l.U * c).addScaledVector(p, l.U * Math.sqrt(1 - c * c)), end = H.clone().addScaledVector(n, d);
    this.putWorld(l.up, this.frame(knee.clone().sub(H), p).multiply(l.up0.clone().invert())); this.putWorld(l.low, this.frame(end.sub(knee), p).multiply(l.low0.clone().invert()));
  }
  // From each side of the bit to the rider's hand, or resting on its neck. hands: { left, right } in the world.
  drawReins() {
    const g = this.reins.geometry, a = g.attributes.position, n = 11, p = new V3(), from = new V3(), to = new V3(), mid = new V3(); let i = 0;
    for (const s of [1, -1]) {
      const h = this.w.head; from.copy(this.bit).setX(this.bit.x * s).sub(this.rest.head).applyQuaternion(h.q).add(h.p); const hand = this.hold?.[s > 0 ? 'left' : 'right']; if (hand) this.root.worldToLocal(to.copy(hand)); else to.set(0.05 * s, 1.61, 0.52); mid.lerpVectors(from, to, 0.5); mid.x = lerp(mid.x, s * 0.17, 0.8); mid.y -= hand ? 0.06 : 0.02;
      for (let k = 0; k < n; k++) { const t = k / (n - 1); p.set(0, 0, 0).addScaledVector(from, (1 - t) ** 2).addScaledVector(mid, 2 * t * (1 - t)).addScaledVector(to, t * t); for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) a.setXYZ(i++, p.x + u * 0.0025, p.y + v * 0.008, p.z); }
    }
    a.needsUpdate = true; g.computeVertexNormals();
  }
}

// ---- riding ----
const chain = (...q) => q.reduce((a, b) => a.multiply(b), new Q4()), rot = (axis, deg) => about(axis, deg), SEAT = new V3(0, 1.515, 0.13); // where the top of the rider's legs meets, on the horse at rest
const own = new WeakMap();
// Seats a person on a horse. k: 0 standing beside it to 1 in the saddle. from: { x, y, z, turn } of where they stood, turn in degrees.
export function seat(body, horse, k, from, dt) {
  const st = own.get(body) ?? own.set(body, { left: new Spring(1), right: new Spring(1), post: 0, lean: new Spring(), pace: horse.pace }).get(body), B = body.bones, was = {}, names = ['Hips', 'Spine', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand', ...Object.keys(body.fingers)];
  for (const n of names) was[n] = B[n].quaternion.clone(); const stood = B.Hips.position.clone(), root = body.root, ph = horse.stride * TAU, trot = smooth(2.2, 3.2, horse.pace) * (1 - smooth(4.2, 5.4, horse.pace)), fast = smooth(4.4, 5.8, horse.pace);
  // In the saddle, upright over the horse's back, rising to the trot and leaning into a canter.
  const back = horse.w.back2.q, post = trot * 0.055 * Math.max(0, Math.sin(ph * 1 + 0.5)), spot = horse.carry('back2', SEAT); spot.y += post; const Q = horse.root.quaternion.clone().slerp(new Q4().setFromAxisAngle(Y, horse.turn), 0.55).multiply(new Q4().slerp(back, 0.35));
  // The seat follows the horse's back: rolling from side to side at a walk, rocking at a canter, and carried a little behind when it speeds up or slows down.
  const walk = smooth(0.3, 1.2, horse.pace) * (1 - trot) * (1 - fast), push = dt > 0 ? clamp((horse.pace - st.pace) / dt, -4, 4) : 0, late = st.lean.to(-push * 1.6, 5, 0.7, dt); st.pace = horse.pace;
  const rock = fast * 5 * Math.sin(ph + 0.8), roll = walk * 3.5 * Math.sin(ph), sway = walk * 4 * Math.sin(ph + 0.6), into = clamp(-horse.rate * 6, -7, 7);
  B.Hips.position.copy(body.rest.Hips.local); body.set('Hips', chain(rot(Y, sway), rot(Z, roll), rot(X, -4 + trot * 9 + fast * 9 + rock + late))); body.shift('LeftUpLeg', new Q4()); body.shift('RightUpLeg', new Q4());
  root.position.set(0, 0, 0); root.quaternion.identity(); root.updateMatrixWorld(true);
  { const up = B.Hips.getWorldQuaternion(new Q4()), R = chain(rot(Y, -sway * 1.2), rot(Z, -roll * 1.3 + into), rot(X, 6 + trot * 2 - rock * 1.1 - late * 0.5 + walk * 1.6 * Math.sin(ph * 2))); B.Spine.quaternion.premultiply(up.clone().invert().multiply(R).multiply(up)); root.updateMatrixWorld(true); } // and the back above it stays easy and upright
  body.dSpine = body.delta('Spine');
  const hips = body.pos('Hips');
  // Everything the horse gives them to hold on to, brought into their own space.
  const toMine = p => p.sub(spot).applyQuaternion(Q.clone().invert()).add(hips);
  for (const side of ['left', 'right']) {
    const l = body.leg[side], S = l.S, foot = toMine(horse.carry('back2', new V3(horse.stirrup.x * l.s * 0.94, horse.stirrup.y + body.ankle * 0.98, horse.stirrup.z - 0.04 + fast * 0.05 * Math.sin(ph) + walk * 0.012 * Math.sin(ph + l.s))));
    body.set(`${S}UpLeg`, chain(body.dSpine.clone().invert(), rot(Z, l.s * 26), rot(X, -54), l.up)); body.set(`${S}Leg`, chain(l.up.clone().invert(), rot(X, 78), l.low)); root.updateMatrixWorld(true);
    const shin = body.bendTo(side, foot); body.set(`${S}Foot`, chain(shin.clone().invert(), rot(Y, l.s * 16), rot(X, -15 - post * 90))); body.set(`${S}ToeBase`, new Q4());
  }
  root.updateMatrixWorld(true); body.dChest = body.delta('Spine2'); body.dShoulder = { left: body.delta('LeftShoulder'), right: body.delta('RightShoulder') };
  for (const side of ['left', 'right']) {
    const a = body.arm[side], S = a.S, used = body.busy || Object.keys(body.touch[side]).some(n => n !== 'none') || Object.keys(body.base).some(j => j.startsWith(`${side}Arm.`) && Math.abs(body.base[j] - body.calm?.[j]) > 6), w = st[side].to(used && k > 0.9 ? 0 : 1, 6, 1, dt); if (!body.calm) body.calm = { ...body.base };
    const nod = horse.w.head.p.z - horse.rest.head.z, point = toMine(horse.carry('back1', new V3(0.055 * a.s, 1.80, 0.50 + clamp(nod, -0.1, 0.1) * 0.5))), r = body.reach(side, point, 0.75), dUp = r.q.clone().multiply(a.up), foreQ = chain(r.q, rot(X, -r.elbow), rot(Y, -a.s * 62)), dFore = foreQ.clone().multiply(a.fore);
    const goal = { Arm: dUp, ForeArm: dUp.clone().invert().multiply(dFore), Hand: chain(dFore.clone().invert(), foreQ, rot(X, 8), a.hand) }; for (const n in goal) { body.set(S + n, goal[n]); B[S + n].quaternion.slerp(was[S + n], 1 - w); }
    for (const [n, f] of Object.entries(body.fingers)) if (f.joint.startsWith(side)) { body.set(n, new Q4().setFromAxisAngle(f.axis, f.max * RAD * (f.joint.endsWith('thumb') ? 0.45 : 0.72))); B[n].quaternion.slerp(was[n], 1 - w); }
  }
  // On the way up or down: from standing at its left side, over in an arc.
  const e = k * k * (3 - 2 * k), at = spot.clone().sub(hips.clone().applyQuaternion(Q)), turn = Q.clone();
  if (k < 1) { for (const n of names) B[n].quaternion.slerp(was[n], 1 - smooth(0.25, 0.95, k)); const T = new Q4().setFromAxisAngle(Y, from.turn * RAD), stand = new V3(from.x, from.y, from.z); B.Hips.position.lerp(stood.clone().sub(new V3(...flat(body)).applyQuaternion(body.parentInv).divideScalar(body.parentScale)), 1 - e); at.lerpVectors(stand, at, e); at.y += Math.sin(Math.PI * e) * 0.32; turn.slerpQuaternions(T, Q, e); }
  root.position.copy(at); root.quaternion.copy(turn); root.updateMatrixWorld(true); body.raised = true; body.level = k < 1 ? from.y + (horse.y - from.y) * e : horse.y; body.high = body.level + 0.85 * e; // what the camera and her eyes go by
  if (horse.reins && w1(st) > 0.3 && k > 0.6) { horse.hold = { left: B.LeftHandMiddle1.getWorldPosition(new V3()), right: B.RightHandMiddle1.getWorldPosition(new V3()) }; for (const s of ['left', 'right']) if (st[s].x < 0.5) horse.hold[s] = horse.hold[s === 'left' ? 'right' : 'left']; } else horse.hold = null;
}
const w1 = st => Math.max(st.left.x, st.right.x), flat = body => [body.v['body.x'], 0, body.v['body.z']];
export function unseat(body) { own.delete(body); body.calm = null; body.feet = null; }
