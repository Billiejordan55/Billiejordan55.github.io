import * as THREE from 'three';
import { Spring, wander, smooth } from './motion.js';
import { route, isFree, keepOut, groundAt } from './floor.js';

// Ruby, the dog. Her shape comes from dog/convert.py; everything she does is worked out here.
// In her own space x is her left, y is up and z is the way she faces. Every bone's rest rotation is zero, so turns can be written in those axes.
const { clamp, lerp } = THREE.MathUtils, V3 = THREE.Vector3, Q4 = THREE.Quaternion;
const X = new V3(1, 0, 0), Y = new V3(0, 1, 0), Z = new V3(0, 0, 1), RAD = Math.PI / 180;
const about = (axis, deg) => new Q4().setFromAxisAngle(axis, deg * RAD);
const near = a => Math.atan2(Math.sin(a), Math.cos(a)); // the short way round
export const WIDE = 0.3;                                 // the room she needs, in metres
const LEGS = {
  LF: { up: 'upper_arm_L', low: 'lower_arm_L', shank: 'hand_L', tip: 'finger_L', blade: 'scapula_L', front: true, s: 1 }, RF: { up: 'upper_arm_R', low: 'lower_arm_R', shank: 'hand_R', tip: 'finger_R', blade: 'scapula_R', front: true, s: -1 },
  LH: { up: 'upper_leg_L', low: 'lower_leg_L', shank: 'foot_L', tip: 'toe_L', s: 1 }, RH: { up: 'upper_leg_R', low: 'lower_leg_R', shank: 'foot_R', tip: 'toe_R', s: -1 },
};
// When each foot leaves the ground, as a share of the stride, and how much of the stride it spends on the ground.
const WALK = { at: { LH: 0, LF: 0.25, RH: 0.5, RF: 0.75 }, down: 0.65 }, TROT = { at: { LH: 0, RF: 0, RH: 0.5, LF: 0.5 }, down: 0.52 };
const LUMBAR = ['L_1', 'L_2', 'L_3', 'L_4', 'L_5', 'L_6', 'L_7'], NECK = ['C_7', 'C_6', 'C_5', 'C_4', 'C_3', 'C_2', 'C_1'], TAIL = Array.from({ length: 21 }, (_, i) => `Ca_${i + 1}`);

// Ways of holding herself. y, z: how far her chest moves, in metres. pitch, roll: degrees, nose down and left side up being positive. curl: how much her back rounds.
// front, hind: where the feet go from where they stand [out, up, forward], and how far the wrist or hock lies down. neck: lowers the head. tail: lifts it. eyes: 1 is shut.
const POSES = {
  stand: { y: 0, z: 0, pitch: 0, roll: 0, curl: 0, neck: 0, tail: 0, eyes: 0, fo: 0, fu: 0, ff: 0, fs: 0, ho: 0, hu: 0, hf: 0, hs: 0, skew: 0 },
  sit: { y: -0.062, z: -0.03, pitch: -33, curl: 34, neck: -6, tail: 0, fo: 0.005, ff: -0.02, ho: 0.085, hu: 0.004, hf: 0.40, hs: 76 },
  lie: { y: -0.262, z: 0, pitch: -3, curl: 24, neck: -14, tail: 0, fo: 0.0, fu: 0.004, ff: 0.21, fs: 74, ho: 0.10, hu: 0.004, hf: 0.40, hs: 80 },
  sleep: { y: -0.262, z: 0, pitch: 0, roll: 3, curl: 26, neck: 80, tail: 0, eyes: 1, fo: 0.02, fu: 0.004, ff: 0.21, fs: 74, ho: 0.10, hu: 0.004, hf: 0.40, hs: 82, skew: 12 },
  bow: { y: -0.13, z: -0.05, pitch: 25, curl: -14, neck: -40, tail: 40, ff: 0.19, fs: 66 },
};
for (const k in POSES) POSES[k] = { ...POSES.stand, ...POSES[k] };

const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
const fine = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') ?? {};

// ---- how she looks ----
const FURS = 12, FUR = 0.0065; // layers of fur, and the longest hair in metres
function makeShape(d) {
  const g = new THREE.BufferGeometry(), q = new Uint16Array(bytes(d.position)), p = new Float32Array(q.length); for (let i = 0; i < q.length; i++) p[i] = d.lo[i % 3] + q[i] / 65535 * d.size[i % 3];
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(bytes(d.uv)), 2, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(bytes(d.joint)), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(bytes(d.weight)), 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(d.index)), 1));
  const four = (name, three, last) => { const a = new Int8Array(bytes(d[name])), b = new THREE.InterleavedBuffer(a, 4); g.setAttribute(three, new THREE.InterleavedBufferAttribute(b, 3, 0, true)); if (last) g.setAttribute(last[0], new THREE.InterleavedBufferAttribute(b, 1, 3, last[1])); };
  four('normal', 'normal', ['kind', false]); four('lie', 'lie', ['fur', true]); four('lid', 'lid'); return g;
}
const swap = (s, from, to) => { if (!s.includes(from)) throw new Error(`dog shader: ${from}`); return s.replace(from, to); };
// Her ribs move as she breathes, and her eyelids slide over her eyes.
const SHAPE = 'attribute vec3 lid, lie; attribute float fur, kind; uniform float blink, breath, lidSize; varying float vKind;';
const MOVE = '#include <begin_vertex>\n transformed += lid * lidSize * blink; { float ribs = smoothstep( -0.24, -0.02, position.z ) * smoothstep( 0.24, 0.10, position.z ) * smoothstep( 0.22, 0.32, position.y ); transformed += normal * ribs * breath; } vKind = kind;';
function coatMaterial(map, shared) {
  const m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.62, sheen: 0.35, sheenRoughness: 0.45, sheenColor: new THREE.Color('#8a6a4c'), envMapIntensity: 1.5 }); m.name = 'coat';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared); s.vertexShader = swap(swap(s.vertexShader, '#include <common>', `#include <common>\n${SHAPE}`), '#include <begin_vertex>', MOVE);
    s.fragmentShader = swap(swap(swap(s.fragmentShader, '#include <common>', '#include <common>\n varying float vKind;'), '#include <map_fragment>', `#include <map_fragment>
      float inner = smoothstep( 1.2, 1.8, vKind ), tongue = smoothstep( 2.3, 2.8, vKind ), nose = smoothstep( 0.4, 0.9, vKind ) * ( 1.0 - inner );
      diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( 0.035, 0.012, 0.012 ), vec3( 0.30, 0.075, 0.075 ), tongue ), inner );
      if ( nose > 0.0 ) { vec2 c = fract( vMapUv * 900.0 ) - 0.5; diffuseColor.rgb *= 0.75 + 0.5 * smoothstep( 0.5, 0.2, length( c ) ); }`),
    '#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix( roughnessFactor, 0.30, max( nose, inner ) );');
  };
  return m;
}
// Short fur: the same shape drawn several times, each a little further out and with fewer hairs left, leaning the way the coat lies.
function furMaterial(map, shared) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.6, envMapIntensity: 1.9 }); m.name = 'fur';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared); s.vertexShader = swap(swap(s.vertexShader, '#include <common>', `#include <common>\n${SHAPE} varying float vHigh, vFur;`), '#include <begin_vertex>',
      `${MOVE}\n vHigh = ( float( gl_InstanceID ) + 1.0 ) / ${FURS.toFixed(1)}; vFur = fur; transformed += ( normal * vHigh * 0.55 + lie * vHigh * vHigh * 0.85 ) * fur * ${FUR.toFixed(5)};`);
    s.fragmentShader = swap(swap(s.fragmentShader, '#include <common>', `#include <common>\n varying float vKind, vHigh, vFur;
      vec2 strand( vec2 p ) { vec3 q = fract( p.xyx * vec3( 0.1031, 0.1030, 0.0973 ) ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.xx + q.yz ) * q.zy ); }`), '#include <map_fragment>', `#include <map_fragment>
      if ( vFur < 0.04 ) discard; vec2 g = vMapUv * 1500.0, id = floor( g ), h = strand( id ); float soft = max( length( dFdx( g ) ), length( dFdy( g ) ) );
      float hair = length( fract( g ) - 0.5 - ( h - 0.5 ) * 0.5 ) , len = 0.45 + 0.55 * h.x, thick = 0.62 * ( 1.0 - vHigh / len );
      if ( vHigh > len || hair > thick + 0.12 || soft > 2.2 + 2.0 * h.y ) discard;
      diffuseColor.rgb *= ( 0.55 + 0.75 * vHigh ) * mix( 0.8 + 0.4 * h.y, 1.0, smoothstep( 0.1, 0.4, diffuseColor.b ) );`);
  };
  return m;
}
// Amber-brown eyes: a dark ring, a wide pupil in this dim room, and a wet surface.
const eyeMaterial = () => { const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 2.2 }); m.name = 'dog-eye';
  m.onBeforeCompile = s => { s.vertexShader = swap(swap(s.vertexShader, '#include <common>', '#include <common>\n varying vec3 vEye;'), '#include <begin_vertex>', '#include <begin_vertex>\n vEye = normalize( position );');
    s.fragmentShader = swap(swap(s.fragmentShader, '#include <common>', '#include <common>\n varying vec3 vEye;'), '#include <map_fragment>', `float a = acos( clamp( vEye.z, -1.0, 1.0 ) ), t = atan( vEye.y, vEye.x ); float rays = 0.8 + 0.2 * sin( t * 37.0 + 3.0 * sin( t * 11.0 ) );
      vec3 iris = mix( vec3( 0.21, 0.080, 0.020 ), vec3( 0.09, 0.032, 0.010 ), smoothstep( 0.35, 0.72, a ) ) * rays; diffuseColor.rgb = mix( vec3( 0.002 ), iris, smoothstep( 0.36, 0.42, a ) ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.012, 0.007, 0.005 ), smoothstep( 0.70, 0.80, a ) ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.055, 0.035, 0.028 ), smoothstep( 0.95, 1.1, a ) );`); };
  return m; };

// ---- what people say to her ----
const TRICKS = [
  ['here', /\b(come|here|c'?mere)\b/], ['sleep', /\b(sleep|nap|bed(time)?|night)\b/], ['paw', /\b(paw|shake hands?|high five|give me five)\b/], ['bow', /\b(play ?bow|bow|stretch|play)\b/], ['shake', /\bshake\b/], ['spin', /\b(spin|twirl|turn around|chase your tail)\b/],
  ['lie', /\b(lie|lay|down|settle)\b/], ['sit', /\bsit\b/], ['stay', /\b(stay|wait)\b/], ['free', /\b(go on|off you go|free|up you get|get up|stand|up|walk|explore)\b/],
];
const CALLED = /\b(ruby|rubes|doggy|doggie|pup(py)?|the dog|here girl|come here girl)\b/i, PETS = /\b(pet|pat|stroke|cuddle|scratch|hug|fuss)\b/;
// What a message asks of the dog, if it is an instruction to her or to Mira about her. Conversation about her is left to Mira.
export function askOfDog(text) {
  const t = text.toLowerCase().replace(/[’]/g, "'").replace(/[^a-z' ]+/g, ' ').replace(/\s+/g, ' ').trim(); if (!CALLED.test(t) || t.split(' ').length > 9 || /^(what|who|why|how|when|where|is|was|does|did|do you|are|has|have)\b|\b(yesterday|used to|she's|she is|he|my friend|don'?t|not)\b/.test(t)) return null;
  const rest = t.replace(/\b(can|could|will|would) you\b|\bplease\b|\bfor me\b/g, ' ');
  if (PETS.test(rest)) return /\b(i|let me)\b/.test(rest) ? 'here' : 'pet';
  if (/\bgood girl\b/.test(rest) && rest.replace(/\b(good girl|ruby|who's a|such a)\b/g, '').trim() === '') return 'praise';
  if (/\b(call|get|bring)\b/.test(rest) && /\b(over|here|her|ruby)\b/.test(rest)) return 'here';
  for (const [k, re] of TRICKS) if (re.test(rest.replace(CALLED, m => /here/.test(m) ? 'here' : ' '))) return k;
  return rest.replace(CALLED, '').trim() === '' ? 'look' : null;
}
export const DOG_ACTS = ['here', 'mira', 'sit', 'lie', 'sleep', 'paw', 'bow', 'shake', 'spin', 'pet', 'praise', 'free'];

export class Dog {
  constructor(d, coat, rand = Math.random) {
    this.rand = rand; this.root = new THREE.Group(); this.root.name = 'ruby'; this.time = 0; this.rest = {}; this.bones = {}; this.above = {}; this.order = [];
    for (const b of d.bones) { const o = new THREE.Bone(), at = new V3(...b.at), up = d.bones[b.parent]; o.name = `dog_${b.name}`; this.bones[b.name] = o; this.rest[b.name] = at; this.order.push(b.name); if (up) { this.above[b.name] = up.name; this.bones[up.name].add(o); o.position.copy(at).sub(this.rest[up.name]); } else { this.root.add(o); o.position.copy(at); } }
    this.shared = { blink: { value: 0 }, breath: { value: 0 }, lidSize: { value: d.lidSize } };
    if (coat) this.dress(d, coat);
    this.setup(d);
    this.x = 0.82; this.z = 0.2; this.turn = 0; this.pace = 0; this.want = 0; this.stride = 0; this.path = []; this.others = [];
    this.pose = 'sit'; this.p = Object.fromEntries(Object.keys(POSES.stand).map(k => [k, new Spring(POSES.sit[k])])); this.quick = 4.5;
    this.s = Object.fromEntries(['lookYaw', 'lookPitch', 'cock', 'jaw', 'wag', 'tailUp', 'earL', 'earR', 'earOut', 'bend', 'turnRate', 'pant', 'paw', 'lean', 'sniff', 'low'].map(k => [k, new Spring()]));
    this.feet = Object.fromEntries(Object.keys(LEGS).map(k => [k, { ...this.homeOf(k), lift: 0, going: null }]));
    this.wagAt = 0; this.happy = 0; this.plan = []; this.until = 14; this.facing = null; this.blinkAt = 2; this.shut = 0; this.look = null; this.lookAt = null; this.glanceAt = 0; this.act = null; this.breathAt = 0; this.tired = 0; this.shakeT = 9; this.petted = 0; this.stay = false;
    this.pets = null; this.update(0.001, {});
  }
  dress(d, coat) {
    const g = makeShape(d), order = this.order.map(n => this.bones[n]); this.root.updateMatrixWorld(true); const skeleton = new THREE.Skeleton(order);
    const skinned = (shape, m, name) => { const o = new THREE.SkinnedMesh(shape, m); o.name = name; o.frustumCulled = false; this.root.add(o); o.bind(skeleton, new THREE.Matrix4()); return o; };
    this.coat = skinned(g, coatMaterial(coat, this.shared), 'ruby-coat'); this.coat.castShadow = this.coat.receiveShadow = true;
    const f = new THREE.InstancedBufferGeometry(); f.index = g.index; for (const k in g.attributes) f.setAttribute(k, g.attributes[k]); f.instanceCount = FURS; this.fur = skinned(f, furMaterial(coat, this.shared), 'ruby-fur'); this.fur.receiveShadow = true;
    const c = new THREE.BufferGeometry(); c.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bytes(d.collar.position)), 3)); c.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(bytes(d.collar.joint)), 4)); c.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(bytes(d.collar.weight)), 4, true)); c.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(d.collar.index)), 1)); c.computeVertexNormals();
    this.collar = skinned(c, new THREE.MeshStandardMaterial({ color: '#0d0b0a', roughness: 0.42, envMapIntensity: 1.3 }), 'ruby-collar'); this.collar.castShadow = true;
    // A steel ring and a round tag hang from the front of it.
    const steel = new THREE.MeshStandardMaterial({ color: '#8b8d90', metalness: 1, roughness: 0.42, envMapIntensity: 0.6 }), hold = new THREE.Group(), front = new V3(...d.collar.front), on = this.bones.C_5; hold.position.copy(front).sub(this.rest.C_5); on.add(hold);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0018, 8, 24), steel), tag = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.0016, 28).rotateX(Math.PI / 2), steel); ring.position.y = -0.014; tag.position.set(0, -0.036, 0.002); hold.add(ring, tag); this.tag = hold;
    this.eyes = [1, -1].map(s => { const e = new THREE.Mesh(new THREE.SphereGeometry(d.eye.r, 32, 24), eyeMaterial()); e.position.set(d.eye.at[0] * s, d.eye.at[1], d.eye.at[2]).sub(this.rest.skull); e.name = 'ruby-eye'; e.userData = { s, face: new V3(d.eye.face[0] * s * 0.62, d.eye.face[1] - 0.05, d.eye.face[2]).normalize() }; this.bones.skull.add(e); return e; });
  }
  setup() {
    const r = this.rest; this.legs = {}; this.w = {}; for (const n of this.order) this.w[n] = { p: r[n].clone(), q: new Q4() };
    for (const [k, l] of Object.entries(LEGS)) {
      const H = r[l.up], K = r[l.low], A = r[l.shank], T = r[l.tip], leg = this.legs[k] = { ...l, U: H.distanceTo(K), L: K.distanceTo(A), shankAt: A.clone().sub(T), pole: new V3(0, 0, l.front ? -1 : 1) };
      const { knee } = this.bendLeg(leg, H, A, leg.pole); leg.up0 = this.frame(knee.clone().sub(H), leg.pole); leg.low0 = this.frame(A.clone().sub(knee), leg.pole);
      leg.home = new V3(T.x, 0, T.z); leg.high = T.y;
    }
    this.hinge = new V3(0, 0.0565, -0.0486); this.bodyMid = (this.legs.LF.home.z + this.legs.LH.home.z) / 2;
  }
  // Where a knee goes so that a leg of two lengths joins two points, bending toward `pole`.
  bendLeg(leg, H, A, pole) {
    const n = A.clone().sub(H), d = clamp(n.length(), Math.abs(leg.U - leg.L) + 0.01, (leg.U + leg.L) * 0.9995); n.normalize();
    const p = pole.clone().addScaledVector(n, -pole.dot(n)).normalize(), c = clamp((leg.U ** 2 + d * d - leg.L ** 2) / (2 * leg.U * d), -1, 1);
    return { knee: H.clone().addScaledVector(n, leg.U * c).addScaledVector(p, leg.U * Math.sqrt(1 - c * c)), end: H.clone().addScaledVector(n, d) };
  }
  frame(dir, pole) { const y = dir.clone().normalize(), x = new V3().crossVectors(y, pole).normalize(), z = new V3().crossVectors(x, y); return new Q4().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); }

  // ---- bones: `w` holds each one's place and turn in her own space ----
  put(n, q) { const up = this.above[n], w = this.w[n]; if (!up) { w.q.copy(q); w.p.copy(this.bones[n].position); this.bones[n].quaternion.copy(q); return w; } const u = this.w[up]; w.q.copy(u.q).multiply(q); w.p.copy(this.bones[n].position).applyQuaternion(u.q).add(u.p); this.bones[n].quaternion.copy(q); return w; }
  putWorld(n, q) { return this.put(n, this.w[this.above[n]].q.clone().invert().multiply(q)); }
  toRoom(v) { const c = Math.cos(this.turn), s = Math.sin(this.turn); return new V3(this.x + v.x * c + v.z * s, v.y, this.z - v.x * s + v.z * c); }
  toHer(v) { const c = Math.cos(this.turn), s = Math.sin(this.turn), x = v.x - this.x, z = v.z - this.z; return new V3(x * c - z * s, v.y ?? 0, x * s + z * c); }
  homeOf(k, ahead = 0, side = 0) { const l = this.legs[k], p = this.p, f = l.front, v = new V3(l.home.x + l.s * (f ? p.fo.x : p.ho.x), 0, l.home.z - this.bodyMid + (f ? p.ff.x : p.hf.x) + ahead); if (!f) { const a = p.skew.x * RAD; v.x += Math.sin(a) * 0.32 * (p.skew.x ? 1 : 0); } v.x += side; const r = this.toRoom(v); return { x: r.x, z: r.z, turn: this.turn }; }
  get r() { return WIDE - 0.04; }
  get spot() { return { x: this.x, z: this.z, r: WIDE }; }
  headAt() { this.root.updateMatrixWorld(true); return new V3(0, 0.055, -0.02).applyMatrix4(this.bones.skull.matrixWorld); }

  // ---- being told things ----
  do(what) {
    this.stay = false; this.path = []; this.act = null; this.lookAt = 'caller'; this.glanceAt = this.time + 3;
    if (what === 'look') { this.happy = Math.max(this.happy, 0.6); this.until = Math.max(this.until, this.time + 2); return; }
    if (what === 'praise') { this.happy = 1; if (this.pose === 'sleep') this.pose = 'lie'; return; }
    if (what === 'free') { this.pose = 'stand'; this.until = this.time + 1; this.plan = []; this.happy = 0.6; return; }
    if (what === 'stay') { this.stay = true; this.path = []; this.plan = []; this.until = this.time + 60; return; }
    const go = { here: ['come:caller', 'sit', 'wait:14'], mira: ['come:mira', 'sit', 'wait:12'], sit: ['sit', 'wait:25'], lie: ['lie', 'wait:40'], sleep: ['lie', 'wait:2.5', 'sleep', 'wait:70'], paw: ['near:caller', 'sit', 'wait:0.6', 'paw', 'wait:8'], treat: ['come:mira', 'sit', 'wait:0.4', 'eat', 'wait:6'], bow: ['stand', 'bow', 'wait:2.6', 'stand', 'wait:2'], shake: ['stand', 'wait:0.4', 'shake', 'wait:2'], spin: ['stand', 'spin', 'wait:2'] }[what]; if (!go) return;
    this.plan = [...go]; this.until = 0; this.happy = Math.max(this.happy, what === 'sleep' ? 0.1 : 0.8);
  }
  // Puts her beside Mira, for when they arrive somewhere new.
  arrive() { const p = this.beside('mira', 0.9); this.path = []; this.plan = ['sit', 'wait:8']; this.act = null; this.until = 0; if (p) { [this.x, this.z] = p; for (const k in this.feet) Object.assign(this.feet[k], this.homeOf(k), { going: null }); } }
  // Single hairs are too fine to see from across the room, so they aren't drawn there.
  seenFrom(eye) { if (this.fur) this.fur.visible = Math.hypot(eye.x - this.x, eye.y - 0.4, eye.z - this.z) < 3.6; }
  // What Mira is told about her.
  describe() {
    const at = this.pets === 'on' ? 'being petted by you' : this.pace > 0.15 ? (this.want > 1 ? 'trotting over' : 'wandering round the room') : { stand: 'standing', sit: 'sitting', lie: 'lying down', sleep: 'asleep on the floor', bow: 'stretching' }[this.pose];
    const m = this.world?.mira, far = m ? Math.hypot(m.x - this.x, m.z - this.z) : 9; return `${at}${far < 1.1 ? ', right beside you' : far < 2.2 ? ', near you' : ''}`;
  }

  // ---- deciding what to do ----
  // A clear spot in front of someone, facing them.
  beside(who, far = 0.95) {
    const w = this.world[who] ?? this.world.caller; if (!w) return null; if (w.spot) return keepOut(...w.spot, WIDE, this.others); const others = this.others, tries = [];
    const base = w.turn !== undefined ? w.turn : Math.atan2(this.x - w.x, this.z - w.z);
    for (const off of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, 3.1]) { const a = base + off, p = [w.x + Math.sin(a) * far, w.z + Math.cos(a) * far]; if (isFree(...p, WIDE) && !others.some(o => Math.hypot(o.x - p[0], o.z - p[1]) < o.r + WIDE - 0.06)) tries.push([p, Math.abs(off) + 0.35 * Math.hypot(p[0] - this.x, p[1] - this.z)]); }
    return tries.length ? tries.reduce((a, b) => a[1] < b[1] ? a : b)[0] : keepOut(w.x + Math.sin(base) * far, w.z + Math.cos(base) * far, WIDE, others);
  }
  free(x, z) { return keepOut(x, z, WIDE + 0.05, this.others ?? []); }
  walkTo(p, pace) { this.path = route([this.x, this.z], p, WIDE); this.want = pace; if (this.path.length) this.pose = 'stand'; }
  decide() {
    const T = this.time; if (this.path.length || this.pets === 'on' || this.act) return;
    if (!isFree(this.x, this.z, WIDE - 0.12)) { this.walkTo(keepOut(this.x, this.z, WIDE + 0.05, this.others), 0.9); return; } // something now stands where she was
    if (T < this.until) return;
    const step = this.plan.shift();
    if (step) {
      const [what, arg] = step.split(':');
      if (what === 'wait') this.until = T + +arg;
      else if (what === 'come' || what === 'near') { const w = this.world[arg] ?? this.world.caller, p = w && this.beside(arg), far = p && Math.hypot(p[0] - this.x, p[1] - this.z); if (p && far > (what === 'near' ? 0.6 : 0.15)) this.walkTo(p, far > 1.4 ? 1.65 : 0.85); this.facing = arg; this.lookAt = arg; }
      else if (what === 'paw') { this.act = { name: 'paw', t: 0, long: 2.8 }; this.happy = 1; }
      else if (what === 'eat') { this.act = { name: 'eat', t: 0, long: 3 }; this.happy = 1; }
      else if (what === 'shake') { this.act = { name: 'shake', t: 0, long: 1.5 }; }
      else if (what === 'spin') { this.act = { name: 'spin', t: 0, long: 2.6, from: this.turn, dir: this.rand() < 0.5 ? 1 : -1 }; }
      else if (what === 'sniff') { this.act = { name: 'sniff', t: 0, long: 2.5 + this.rand() * 2.5 }; }
      else if (what === 'home') this.pose = 'stand';
      else { const up = this.pose === 'sleep' || this.pose === 'lie'; this.pose = what; this.until = T + (up && what === 'stand' ? 1.3 : 0.9); }
      return;
    }
    // Left to herself: she potters about, visits people, and gets sleepier the longer nothing happens.
    if (this.stay) { this.until = T + 20; return; }
    const r = this.rand(), sleepy = this.tired, out = this.world.home === false;
    if (r < 0.16 + sleepy * 0.4) this.plan = [...this.roam(0.75), 'lie', `wait:${5 + this.rand() * 6}`, 'sleep', `wait:${35 + this.rand() * 50}`, 'lie', 'wait:3', 'stand', 'bow', 'wait:2', 'stand', 'wait:0.6', 'shake'], this.tired = 0;
    else if (r < 0.42) this.plan = [`come:${this.rand() < 0.6 ? 'mira' : 'caller'}`, 'sit', `wait:${9 + this.rand() * 12}`], this.happy = Math.max(this.happy, 0.5);
    else if (r < 0.72) this.plan = [...this.roam(0.7), 'sniff', ...this.roam(0.7), 'sniff', 'stand', `wait:${1.5 + this.rand() * 3}`];
    else if (r < 0.86) this.plan = ['lie', `wait:${14 + this.rand() * 18}`];
    else this.plan = ['sit', `wait:${8 + this.rand() * 12}`];
    this.tired = Math.min(0.8, this.tired + (out ? 0.05 : 0.12)); this.lookAt = null;
  }
  roam() { return ['roam']; }
  wanderOff() { for (let n = 0; n < 30; n++) { const a = this.rand() * 6.283, d = 1 + this.rand() * 3, p = [this.x + Math.sin(a) * d, this.z + Math.cos(a) * d]; if (isFree(...p, WIDE + 0.08) && !this.others.some(o => Math.hypot(o.x - p[0], o.z - p[1]) < o.r + 0.6)) return p; } return null; }

  // ---- each frame ----
  // world: { mira, you, caller: { x, z, turn?, y? (their eyes) }, home, hand (where a petting hand is) }
  update(dt, world) {
    dt = clamp(dt || 0, 0, 0.05); this.time += dt; this.world = world; const T = this.time;
    this.others = ['mira', 'you'].filter(k => world[k]).map(k => ({ x: world[k].x, z: world[k].z, r: 0.27 }));
    if (this.plan[0] === 'roam' && !this.path.length && T >= this.until && !this.act) { this.plan.shift(); const p = this.wanderOff(); if (p) this.walkTo(p, 0.7); }
    else this.decide();
    this.move(dt); this.feel(dt); this.stand(dt); this.root.position.set(this.x, groundAt(this.x, this.z), this.z); this.root.rotation.y = this.turn;
  }
  move(dt) {
    const T = this.time, before = this.turn; let goal = 0, toward = null;
    const upright = this.p.y.x > -0.05 && Math.abs(this.p.pitch.x) < 9 && this.p.hf.x < 0.09; // she gets up before she walks
    if (this.path.length) {
      const [px, pz] = this.path[0], d = Math.hypot(px - this.x, pz - this.z), last = this.path.length === 1; this.stuck = (this.stuck ?? 0) + dt;
      if (d < (last ? 0.07 : 0.22) || this.stuck > 14 || (last && d < 0.4 && this.others.some(o => Math.hypot(o.x - this.x, o.z - this.z) < o.r + WIDE + 0.03))) { this.path.shift(); this.stuck = 0; if (!this.path.length) this.until = T + 0.35; }
      else if (upright) { toward = Math.atan2(px - this.x, pz - this.z); const off = Math.abs(near(toward - this.turn)); goal = this.want * smooth(1.5, 0.35, off) * (last ? clamp(d * 1.9 + 0.12, 0, 1) : 1); if (off > 1.5) goal = 0; }
    } else if (this.facing && upright && !this.act) { const w = this.world[this.facing] ?? this.world.caller; if (w) { toward = Math.atan2(w.x - this.x, w.z - this.z); if (Math.abs(near(toward - this.turn)) < 0.14) { toward = null; this.facing = null; } else this.until = Math.max(this.until, T + 0.1); } else this.facing = null; }
    this.pace += (goal - this.pace) * Math.min(1, dt * (goal < this.pace ? 5 : 2.6));
    if (this.pace < 0.01) this.pace = 0;
    let rate = 0;
    if (this.act?.name === 'spin') { const k = clamp(this.act.t / 2.1, 0, 1); rate = this.act.dir * 6.283 / 2.1 * 1.0 * Math.sin(Math.PI * k) * 1.571; this.pace = Math.max(this.pace, k < 1 ? 0.32 : 0); }
    else if (toward !== null) rate = clamp(near(toward - this.turn) * 3.2, -2.1, 2.1);
    const r = this.s.turnRate.to(rate, 9, 1, dt); this.turn += r * dt;
    this.x += Math.sin(this.turn) * this.pace * dt; this.z += Math.cos(this.turn) * this.pace * dt;
    if (this.pace > 0.02 || this.others.some(o => Math.hypot(o.x - this.x, o.z - this.z) < o.r + WIDE - 0.08) && this.pose === 'stand') { const [x, z] = keepOut(this.x, this.z, WIDE - 0.02, this.others.map(o => ({ ...o, r: o.r - 0.05 }))); this.x += (x - this.x) * Math.min(1, dt * 9); this.z += (z - this.z) * Math.min(1, dt * 9); }
    this.vx = Math.sin(this.turn) * this.pace; this.vz = Math.cos(this.turn) * this.pace;
  }
  feel(dt) {
    const T = this.time, S = this.s, W = this.world;
    if (this.act) { this.act.t += dt; if (this.act.t > this.act.long) { this.act = null; } }
    this.happy = Math.max(0, this.happy - dt * 0.045); if (this.pets === 'on') { this.happy = 1; this.petted += dt; }
    for (const k in this.p) this.p[k].to(POSES[this.pose][k], k === 'eyes' ? 3 : k === 'neck' ? 3.4 : this.quick, 1, dt);
    // Something to look at: whoever called her, Mira while she's near or talking, the person watching, or nothing in particular.
    if (T > this.glanceAt) { const r = this.rand(); this.lookAt = this.facing ?? (r < 0.34 ? 'mira' : r < 0.66 ? 'caller' : r < 0.8 ? 'you' : null); this.aside = [(this.rand() - 0.5) * 90, (this.rand() - 0.4) * 24]; this.glanceAt = T + 2 + this.rand() * 5; }
    let yaw = 0, pitch = 0, asleep = this.pose === 'sleep', sniffing = this.act?.name === 'sniff'; const who = this.lookAt && W[this.lookAt], walking = this.pace > 0.25;
    if (who && !asleep) { const v = this.toHer(new V3(who.x, 0, who.z)), h = this.w.skull.p; v.z += 0; yaw = Math.atan2(v.x, v.z - h.z) / RAD; pitch = Math.atan2(h.y - (who.y === undefined ? 1.55 : who.y - this.root.position.y), Math.hypot(v.x, v.z - h.z)) / RAD; if (Math.abs(yaw) > 125) { yaw = 0; pitch = 0; } }
    else if (!asleep && this.aside && !walking) [yaw, pitch] = this.aside;
    if (walking) { yaw = clamp(yaw, -28, 28) + this.s.turnRate.x * 14; pitch = clamp(pitch, -8, 10); }
    if (sniffing) { yaw = Math.sin(T * 0.9) * 26; pitch = 0; } if (asleep) yaw = pitch = 0; if (this.pets === 'on') pitch = 4;
    S.lookYaw.to(clamp(yaw, -78, 78), walking ? 4 : 5.5, 0.95, dt); S.lookPitch.to(clamp(pitch, -44, 34), 5, 0.95, dt); S.sniff.to(sniffing ? 1 : 0, 3.2, 1, dt);
    if (who && !walking && !asleep && this.cockAt < T) { this.cocked = this.rand() < 0.4 ? (this.rand() - 0.5) * 34 : 0; this.cockAt = T + 2.5 + this.rand() * 5; } this.cockAt ??= 3; S.cock.to(asleep || walking ? 0 : this.cocked ?? 0, 5, 0.8, dt);
    // Tail: faster and wider the happier she is.
    const joy = asleep ? 0 : clamp(this.happy + (walking ? 0.12 : 0.03), 0, 1); S.wag.to(joy * (this.pose === 'stand' || this.pose === 'bow' ? 30 : 24), 3, 1, dt); this.wagAt += dt * (5.5 + joy * 9.5); S.tailUp.to(asleep ? 0 : 14 + joy * 34 + (walking ? 10 : 0), 3, 1, dt);
    // Mouth: she pants when she's happy or has been running, and closes it to sniff or sleep.
    const pant = !asleep && !sniffing && this.act?.name !== 'shake' && (this.happy > 0.45 || this.want > 1 && walking) ? 1 : 0; S.pant.to(pant, 2, 1, dt);
    this.breathAt += dt * lerp(asleep ? 1.5 : 2.3, 15, S.pant.x); const b = Math.sin(this.breathAt); this.shared.breath.value = (asleep ? 0.0075 : lerp(0.0045, 0.0030, S.pant.x)) * b; S.jaw.to(this.act?.name === 'eat' ? 6 + 6 * Math.sin(T * 17) : S.pant.x * (12.5 + b * 1.6), 22, 1, dt);
    if (T > this.blinkAt) { this.shut = 0.17; this.blinkAt = T + 2 + this.rand() * 4.5; } this.shut = Math.max(0, this.shut - dt); const lid = this.shut > 0 ? Math.sin(Math.PI * this.shut / 0.17) : 0;
    this.shared.blink.value = clamp(Math.max(lid, this.p.eyes.x, this.act?.name === 'shake' ? 0.9 : 0, this.pets === 'on' ? 0.42 : 0.12), 0, 1);
    this.shakeT = this.act?.name === 'shake' ? this.act.t : 9;
  }
  stand(dt) {
    const p = this.p, S = this.s, T = this.time, B = this.bones, r = this.rest, calm = fine.matches ? 0.3 : 1;
    // ---- feet: each stays where it is put, and is lifted in turn as she moves or when it is left behind ----
    const trot = smooth(1.05, 1.4, this.pace), gait = trot > 0.5 ? TROT : WALK, moving = this.pace > 0.03 || Math.abs(S.turnRate.x) > 0.12, low = this.pose !== 'stand' || p.y.x < -0.04 || p.hf.x > 0.06;
    const beat = this.pace > 0.03 ? lerp(0.95 + this.pace * 0.75, 1.9, trot) : 1.25; let off = false; for (const k in LEGS) { const h = this.homeOf(k), f = this.feet[k]; if (f.going || Math.hypot(h.x - f.x, h.z - f.z) > 0.045 || Math.abs(near(h.turn - f.turn)) > 0.25) off = true; }
    if ((moving || off) && !low) this.stride = (this.stride + dt * beat) % 1;
    let bob = 0;
    for (const k in LEGS) {
      const f = this.feet[k], h = this.homeOf(k), u = (this.stride - gait.at[k] + 1) % 1, air = 1 - gait.down; f.curl = 0;
      if (low) { const e = Math.min(1, dt * 9), d = Math.hypot(h.x - f.x, h.z - f.z); f.x += (h.x - f.x) * e; f.z += (h.z - f.z) * e; f.turn += near(h.turn - f.turn) * e; f.lift += (Math.min(0.02, d * 0.2) - f.lift) * e; f.going = null; continue; }
      if (!f.going && (moving || off) && u < air * 0.5 && (this.pace > 0.03 || Math.hypot(h.x - f.x, h.z - f.z) > 0.03 || Math.abs(near(h.turn - f.turn)) > 0.12)) f.going = { x: f.x, z: f.z, turn: f.turn, u: u, t: 0, T: (air - u) / beat };
      if (f.going) {
        const g = f.going; g.t += dt; const k1 = clamp(g.t / g.T, 0, 1), left = Math.max(0, g.T - g.t), lead = left + gait.down / beat * 0.5 * (this.pace > 0.03 ? 1 : 0), turn = S.turnRate.x * lead * 0.8, e = k1 * k1 * (3 - 2 * k1);
        const was = this.turn; this.turn += turn; const to = this.homeOf(k); this.turn = was; to.x += this.vx * lead; to.z += this.vz * lead;
        f.x = lerp(g.x, to.x, e); f.z = lerp(g.z, to.z, e); f.turn = g.turn + near(to.turn - g.turn) * e; const high = (0.045 + 0.045 * trot + 0.02 * this.pace) * clamp(Math.hypot(to.x - g.x, to.z - g.z) / 0.16, 0.35, 1);
        f.lift = high * Math.sin(Math.PI * Math.pow(k1, 0.85)); f.curl = Math.sin(Math.PI * Math.min(1, k1 * 1.35)) * (k1 < 0.74 ? 1 : 0); if (k1 >= 1) { f.going = null; f.lift = 0; }
      } else f.lift += -f.lift * Math.min(1, dt * 14);
    }
    const go = clamp(this.pace / 0.5, 0, 1), ph = this.stride * Math.PI * 2; bob = go * (Math.sin(ph * 2 + 0.6) * lerp(0.005, 0.014, trot)); const sway = go * (1 - trot * 0.6) * Math.sin(ph) * 2.6;
    // Weight shifts a little while she stands.
    const w = (n, s) => wander(T * s, n) * calm * (1 - go), shiver = this.shakeT < 1.5 ? Math.sin(this.shakeT * 44) * smooth(0, 0.18, this.shakeT) * smooth(1.45, 0.9, this.shakeT) : 0;
    const torso = B.torso; torso.position.set(r.torso.x + w(3, 0.2) * 0.008, r.torso.y + p.y.x + bob + S.sniff.x * -0.018 - trot * 0.012, r.torso.z - this.bodyMid + p.z.x);
    const bend = S.bend.to(clamp(S.turnRate.x * 15, -26, 26), 5, 1, dt), pet = this.pets === 'on' ? Math.sin(T * 1.7) * 2 : 0;
    this.put('torso', about(Y, bend * 0.25).multiply(about(X, p.pitch.x + S.sniff.x * 5 + Math.sin(ph * 2) * go * 0.9)).multiply(about(Z, p.roll.x + sway * 0.6 + shiver * 13 + w(5, 0.15) * 1.2 + pet)));
    for (const n of LUMBAR) this.put(n, about(Y, (-bend * 0.95 + sway * 0.9) / 7).multiply(about(X, -p.curl.x / 7)).multiply(about(Z, (-shiver * 9 - sway * 0.7 + p.skew.x * 1.6) / 7)));
    this.put('pelvis', about(Y, sway * 0.4));
    // ---- legs ----
    const paw = this.act?.name === 'paw' ? smooth(0, 0.5, this.act.t) * smooth(2.8, 2.2, this.act.t) : 0;
    for (const [k, l] of Object.entries(this.legs)) {
      const f = this.feet[k], t = this.toHer(new V3(f.x, 0, f.z)), lying = l.front ? p.fs.x : p.hs.x, up = l.front ? p.fu.x : p.hu.x; let tip = new V3(t.x, l.high + f.lift + up, t.z), yaw = near(f.turn - this.turn), tilt = lying;
      const back = clamp((tip.z - (l.home.z - this.bodyMid)) / 0.2, -1.3, 1.3); // where the foot is in its stride
      if (l.front) tilt = -lying; else tilt = -lying; tilt += (l.front ? -back * 7 : -back * 16) * (1 - smooth(0, 30, lying)) + f.curl * (l.front ? 62 : 34) * (0.5 + 0.5 * go);
      if (k === 'LF' && paw) { const wave = Math.sin(this.act.t * 5) * 0.012; tip.lerp(new V3(l.home.x * 0.7, 0.40 + wave, l.home.z - this.bodyMid + 0.24), paw); tilt = lerp(tilt, -42, paw); }
      if (l.blade) this.put(l.blade, about(X, clamp(-(tip.z - (l.home.z - this.bodyMid)) * 62, -20, 18) + p.fs.x * 0.05));
      else this.w[l.up].p.copy(B[l.up].position).applyQuaternion(this.w.pelvis.q).add(this.w.pelvis.p);
      if (l.blade) this.w[l.up].p.copy(B[l.up].position).applyQuaternion(this.w[l.blade].q).add(this.w[l.blade].p);
      const shank = about(Y, yaw / RAD).multiply(about(X, tilt)), ankle = l.shankAt.clone().applyQuaternion(shank).add(tip), H = this.w[l.up].p, pole = l.pole.clone(); pole.x = l.s * (l.front ? 0.12 + p.fs.x * 0.006 : 0.10 + p.hs.x * 0.0035); if (!l.front) pole.y = p.hs.x * 0.0022;
      pole.normalize(); const goal = ankle.clone();
      for (let n = 0; n < 3; n++) { // her bones don't lie quite in one plane, so aim off by what the last try missed
        const { knee, end } = this.bendLeg(l, H, ankle, pole); this.putWorld(l.up, this.frame(knee.clone().sub(H), pole).multiply(l.up0.clone().invert())); this.putWorld(l.low, this.frame(end.clone().sub(knee), pole).multiply(l.low0.clone().invert()));
        const got = B[l.shank].position.clone().applyQuaternion(this.w[l.low].q).add(this.w[l.low].p); ankle.add(goal.clone().sub(got).clampLength(0, 0.05));
      }
      this.putWorld(l.shank, shank); this.putWorld(l.tip, about(Y, yaw / RAD).multiply(about(X, k === 'LF' && paw ? 10 * paw : f.curl * 38 * (0.4 + 0.6 * go) + (l.front ? 0 : clamp(-back * 8, 0, 12)))));
    }
    // ---- neck and head ----
    // She holds her head level whatever her chest is doing, then turns it to what interests her.
    const level = -(p.pitch.x + S.sniff.x * 5) * (1 - p.eyes.x * 0.6), down = p.neck.x + S.sniff.x * 66 + go * 9 + trot * 4 + Math.sin(ph * 2 + 1.2) * go * 2.2, yaw = S.lookYaw.x + w(8, 0.3) * 2, pit = S.lookPitch.x;
    const neckDown = level * 0.75 + down, headBack = level * 0.25 - down * lerp(lerp(0.62, 0.9, p.eyes.x), 0.42, S.sniff.x) + pit * 0.62;
    for (const [i, n] of NECK.entries()) this.put(n, about(Y, yaw * 0.62 / 7).multiply(about(X, (neckDown + pit * 0.38) * (i < 4 ? 0.16 : 0.12))).multiply(about(Z, shiver * 3.5)));
    const skull = this.put('skull', about(Y, yaw * 0.38).multiply(about(X, headBack + w(9, 0.35) * 1.5)).multiply(about(Z, S.cock.x + shiver * 12 + pet * 2)));
    const jaw = about(X, S.jaw.x), jb = B.jaw; if (!this.jaw0) this.jaw0 = jb.position.clone(); jb.position.copy(this.jaw0).add(this.hinge).sub(this.hinge.clone().applyQuaternion(jaw)); this.put('jaw', jaw);
    // Ears hang straight down and swing when her head moves.
    const f = Z.clone().applyQuaternion(skull.q), l = X.clone().applyQuaternion(skull.q), nod = Math.asin(clamp(-f.y, -1, 1)) / RAD, tip = Math.asin(clamp(l.y, -1, 1)) / RAD, perk = (this.lookAt && this.happy > 0.3 ? 9 : 0) * (1 - p.eyes.x) - trot * 6 * Math.sin(ph * 2);
    const fore = S.earL.to(clamp(-nod * 0.8, -48, 48), 13, 0.42, dt), out = S.earR.to(clamp(-tip * 0.8, -40, 40) - shiver * 26, 15, 0.40, dt), wide = S.earOut.to(perk, 9, 0.5, dt);
    for (const [s, c] of [['L', 1], ['R', -1]]) { const o = clamp(out * c, -7, 46) + wide; this.put(`ear_${s}`, about(X, fore * 0.55).multiply(about(Z, o * 0.6 * c))); this.put(`ear_tip_${s}`, about(X, fore * 0.45).multiply(about(Z, o * 0.55 * c))); }
    if (this.tag) this.tag.rotation.x = -(p.pitch.x + neckDown) * RAD * 0.6;
    // ---- tail: wags from the root, trails behind itself, and lies along the floor when it reaches it ----
    const lift = p.tail.x + S.tailUp.x; let heading = 0;
    for (const [i, n] of TAIL.entries()) {
      const u = i / 20, q = this.w[this.above[n]].q, amp = S.wag.x * (0.35 + 0.65 * u), side = Math.sin(this.wagAt - u * 1.5) * amp * 0.17 + w(12, 0.4) * 0.6; heading += side;
      const seat = Math.max(0, -this.pelvisPitch()), pitch = (i < 6 ? (lift * 0.8 + seat * 0.95) / 6 : lift * 0.2 / 15 + (i > 12 ? 0.6 : 0)), next = TAIL[i + 1], b = this.put(n, about(Y, side).multiply(about(X, pitch)));
      if (next) { const reach = B[next].position, end = reach.clone().applyQuaternion(b.q).add(b.p), floor = 0.022 + 0.022 * (1 - u); if (end.y < floor) { const want = clamp((floor - b.p.y) / reach.length(), -1, 1), now = clamp((end.y - b.p.y) / reach.length(), -1, 1); this.put(n, about(Y, side).multiply(about(X, pitch + (Math.asin(want) - Math.asin(now)) / RAD))); } }
    }
    if (this.eyes) for (const e of this.eyes) { const q = new Q4().setFromUnitVectors(Z, e.userData.face); e.quaternion.copy(q).premultiply(about(Y, clamp((this.lookYawGoal ?? 0) - yaw, -12, 12) + w(20, 0.5) * 3)); }
  }
  pelvisPitch() { const f = Z.clone().applyQuaternion(this.w.pelvis.q); return Math.asin(clamp(-f.y, -1, 1)) / RAD; }
}

// Mira petting her: Ruby comes over, Mira turns to her and crouches (or stays on the sofa), strokes her head, and gets up again.
const step = (seconds, joints, poses = {}, hold = 0) => ({ seconds, hold, joints: Object.entries(joints).map(([joint, value]) => ({ joint, value })), poses: Object.entries(poses).map(([slot, value]) => ({ slot, value })) });
export class Petting {
  constructor(dog, body) { this.dog = dog; this.body = body; this.phase = null; this.t = 0; }
  get on() { return !!this.phase; }
  start() { this.dog.do('praise'); this.dog.plan = ['come:mira']; this.dog.until = 0; this.go('call'); }
  go(phase) { this.phase = phase; this.t = 0; }
  // Lets go without moving Mira, for when she has been asked to do something else.
  stop() { if (!this.phase) return; this.phase = null; this.dog.pets = null; this.dog.plan = ['sit', 'wait:9']; this.dog.until = this.dog.time + 0.8; }
  // Where her hand belongs, in the terms her body uses for reaching.
  reach() {
    const b = this.body, d = this.dog, slide = 0.5 - 0.5 * Math.cos(this.t * 2.1); d.root.updateMatrixWorld(true);
    const p = new V3(0, 0.086 - 0.02 * slide, 0.015 - 0.12 * slide).applyMatrix4(d.bones.skull.matrixWorld).sub(b.pos('Spine2')).applyQuaternion(b.dChest.clone().invert()).add(b.rest.Spine2.pos);
    return { 'rightReach.out': clamp(-p.x - 0.02, -0.4, 0.75), 'rightReach.up': clamp(p.y - 1.38, -0.75, 0.65), 'rightReach.front': clamp(p.z - 0.02, -0.3, 0.6) };
  }
  update(dt) {
    if (!this.phase) return; const { dog, body } = this; this.t += dt;
    if (this.phase === 'call') {
      if (this.t > 16) return this.stop();
      if (dog.path.length || dog.plan.length || dog.facing || dog.pace > 0.02 || this.t < 0.3) return;
      dog.pets = 'on'; dog.lookAt = 'mira'; dog.glanceAt = Infinity; const steps = [];
      if (body.acting?.posture !== 'sit') { const now = body.base['body.turn'], want = Math.atan2(dog.x - body.base['body.x'], dog.z - body.base['body.z']) / RAD; steps.push(step(0.6, { 'body.turn': now + near((want - now) * RAD) / RAD }), { clip: 'crouch', pace: 1, seconds: 0.4, hold: 0, joints: [], poses: [] }); }
      steps.push(step(0.3, {}, { expression: 'warm' })); body.play({ steps, repeat: 1, after: 'hold' }); this.go('down');
    } else if (this.phase === 'down') {
      if (body.busy && this.t < 9) return;
      body.play({ steps: [step(0.9, { ...this.reach(), 'rightArm.wrist': 14, 'torso.bend': body.acting?.posture === 'sit' ? 26 : 12 }, { rightHand: 'open', expression: 'warm' }, 8)], repeat: 1, after: 'hold' }); this.go('stroke');
    } else if (this.phase === 'stroke') {
      const a = body.active; if (a && 'rightReach.out' in a.to) Object.assign(a.to, this.reach());
      if (this.t > 7.5 || !a && this.t > 0.5) { this.stop(); dog.glanceAt = 0; body.relax(); }
    }
  }
}

export async function loadDog(scene, renderer, base = 'dog/') {
  const loader = new THREE.TextureLoader(), [d, coat] = await Promise.all([fetch(`${base}dog.json`).then(r => { if (!r.ok) throw new Error(`dog.json: ${r.status}`); return r.json(); }), loader.loadAsync(`${base}coat.webp`)]);
  coat.colorSpace = THREE.SRGBColorSpace; coat.flipY = false; coat.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); const dog = new Dog(d, coat); scene.add(dog.root); return dog;
}
