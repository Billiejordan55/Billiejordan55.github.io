import { Vector3 as V3, Quaternion as Q4, Matrix4, MathUtils } from 'three';
import { JOINTS, HANDS, EXPRESSIONS, GAZE, LIBRARY, rest } from '../moves.js';
import { Spring, glide, through, wander, smooth, turnBy } from './motion.js';
import { Hair } from './hair.js';

// All rotations here are in the character's rest axes: X is her left, Y is up, Z is the way she faces.
// For a bone, local = parentRest⁻¹ · d · boneRest, so `d` can be written in those axes whatever the rig's own axes are.
const X = new V3(1, 0, 0), Y = new V3(0, 1, 0), Z = new V3(0, 0, 1), DOWN = new V3(0, -1, 0);
const rot = (axis, deg) => new Q4().setFromAxisAngle(axis, deg * Math.PI / 180);
const chain = (...qs) => qs.reduce((a, b) => a.multiply(b), new Q4());
const SPINE = ['Spine', 'Spine1', 'Spine2'];
const HAND = 0.184; // wrist to fingertip, in metres
const FINGERS = { thumb: 'Thumb', index: 'Index', middle: 'Middle', ring: 'Ring', pinky: 'Pinky' };
const ease = t => t * t * t * (10 - 15 * t + 6 * t * t);
const SIDES = ['left', 'right'];
// Loose parts trail the parts that carry them and settle a moment later: [speed, settling].
const TRAIL = { 'head.turn': [30, 0.85], 'head.nod': [34, 0.8], 'head.tilt': [22, 0.85] };
for (const s of SIDES) { Object.assign(TRAIL, { [`${s}Arm.wrist`]: [24, 0.6], [`${s}Arm.wave`]: [30, 0.6], [`${s}Arm.palm`]: [26, 0.8] });
  ['thumb', 'index', 'middle', 'ring', 'pinky'].forEach((f, i) => { TRAIL[`${s}Hand.${f}`] = [30 - i * 3, 0.85]; }); }
const deg = MathUtils.radToDeg, clamp = MathUtils.clamp;

// A rotation whose down is `down` and whose front is as near as possible to `front`.
function frameOf(down, front) { const y = down.clone().negate(), x = new V3().crossVectors(y, front).normalize(), z = new V3().crossVectors(x, y); return new Q4().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z)); }

export class Body {
  constructor(root) {
    this.root = root; this.time = 0;
    root.updateMatrixWorld(true);
    this.bones = {}; this.meshes = [];
    root.traverse(o => { if (o.isBone) this.bones[o.name] = o; if (o.morphTargetDictionary) this.meshes.push(o); });
    this.rest = {};
    for (const [n, b] of Object.entries(this.bones)) {
      const pos = new V3(), q = new Q4(), s = new V3(), pq = new Q4();
      b.matrixWorld.decompose(pos, q, s); b.parent.matrixWorld.decompose(new V3(), pq, new V3());
      this.rest[n] = { pos, q, parentInv: pq.invert(), local: b.position.clone() };
    }
    this.setup();
    // `base` is where the moves put each part, `carry` the momentum left over from an interrupted move, `v` the two together.
    this.v = {}; this.base = {}; this.speed = {}; this.carry = {}; this.trail = {};
    for (const j in JOINTS) { this.v[j] = this.base[j] = rest(j); this.speed[j] = 0; if (!j.startsWith('face.')) this.carry[j] = new Spring(); if (TRAIL[j]) this.trail[j] = new Spring(rest(j)); }
    const sp = n => Object.fromEntries(n.map(k => [k, new Spring()]));
    this.s = sp(['calm', 'soft', 'shift', 'sink', 'armSwing', 'turnRate', 'lookYaw', 'lookPitch', 'glanceYaw', 'glancePitch', 'talk', 'beatNod', 'beatTilt', 'beatTwist', 'leftBeat', 'rightBeat', 'leftStroke', 'rightStroke']);
    this.s.calm.x = 1; this.frozen = false; this.effort = 0; this.breathAt = 0;
    this.stance = 0.7; this.stanceAt = 4; this.glance = [0, 0]; this.glanceAt = 3; this.beatAt = 0; this.beatGoal = { left: 0, right: 0 }; this.strokeGoal = 0; this.beatEnd = 0;
    this.feet = null; this.plant = 0; this.hair = Hair.of(root);
    this.touch = { left: {}, right: {} };
    this.expr = { neutral: 1 }; this.exprTarget = 'neutral'; this.gaze = [0, 0]; this.eyesClosed = 0; this.gazeName = 'viewer';
    this.queue = []; this.active = null; this.mood = 'neutral';
    this.blinkAt = 2; this.blink = 0; this.saccade = [0, 0]; this.saccadeAt = 1; this.mouth = []; this.viseme = {}; this.gait = 0; this.gaitPhase = 0;
    this.last = { x: 0, z: 0, turn: 0 };
  }

  setup() {
    const p = n => this.rest[n].pos, dir = (a, b) => p(b).clone().sub(p(a)).normalize();
    this.arm = {}; this.leg = {}; this.fingers = {};
    for (const [side, S, s] of [['left', 'Left', 1], ['right', 'Right', -1]]) {
      const toDown = d => new Q4().setFromUnitVectors(d, DOWN);
      const up = toDown(dir(`${S}Arm`, `${S}ForeArm`)), fore = toDown(dir(`${S}ForeArm`, `${S}Hand`));
      // Roll the hand so a hanging arm has its palm facing the body.
      const across = p(`${S}HandIndex1`).clone().sub(p(`${S}HandPinky1`)).applyQuaternion(fore); across.y = 0; across.normalize();
      fore.premultiply(new Q4().setFromUnitVectors(across, Z));
      const hand = toDown(dir(`${S}Hand`, `${S}HandMiddle1`).applyQuaternion(fore)).multiply(fore);
      this.arm[side] = { S, s, up, fore, hand, U: p(`${S}Arm`).distanceTo(p(`${S}ForeArm`)), L: p(`${S}ForeArm`).distanceTo(p(`${S}Hand`)) };
      this.leg[side] = { S, s, up: toDown(dir(`${S}UpLeg`, `${S}Leg`)), low: toDown(dir(`${S}Leg`, `${S}Foot`)) };
      const mid = dir(`${S}Hand`, `${S}HandMiddle1`), wide = p(`${S}HandIndex1`).clone().sub(p(`${S}HandPinky1`));
      const palm = new V3().crossVectors(mid, wide).normalize().multiplyScalar(s); // out of the palm
      for (const [f, F] of Object.entries(FINGERS)) for (const i of [1, 2, 3]) {
        const n = `${S}Hand${F}${i}`, d = dir(`${S}Hand${F}${Math.min(i, 2)}`, `${S}Hand${F}${Math.min(i, 2) + 1}`);
        const toward = f === 'thumb' ? p(`${S}HandPinky1`).clone().sub(p(n)).normalize().addScaledVector(palm, 0.6).normalize() : palm;
        this.fingers[n] = { joint: `${side}Hand.${f}`, axis: new V3().crossVectors(d, toward).normalize(), max: f === 'thumb' ? [22, 38, 55][i - 1] : [78, 95, 62][i - 1] };
      }
    }
    const h = p('Head');
    this.headLocal = (x, y, z) => new V3(x, y, z).sub(h);
    this.hipHeight = p('Hips').y; this.ankle = p('LeftFoot').y;
    for (const side of SIDES) {
      const l = this.leg[side], S = l.S, hip = p(`${S}UpLeg`), knee = p(`${S}Leg`), foot = p(`${S}Foot`);
      l.U = hip.distanceTo(knee); l.L = knee.distanceTo(foot); l.hipX = hip.x; l.ball = Math.max(0.05, p(`${S}ToeBase`).z - foot.z);
      l.thighRest = frameOf(dir(`${S}UpLeg`, `${S}Leg`), Z).invert(); l.shinRest = frameOf(dir(`${S}Leg`, `${S}Foot`), Z).invert();
    }
  }

  // ---- playing moves ----
  play(move, { queue = false } = {}) {
    if (typeof move === 'string') move = LIBRARY[move];
    if (!move) return;
    if (!queue) this.interrupt();
    this.frozen = false;
    const used = new Set(), slots = new Set();
    move.steps.forEach(s => { s.joints.forEach(j => used.add(j.joint)); s.poses.forEach(q => slots.add(q.slot)); });
    for (const side of SIDES) if ([...used].some(j => j.startsWith(`${side}Reach.`))) slots.add(`${side}Touch`);
    for (let r = 0; r < move.repeat; r++) for (const s of move.steps) this.queue.push(s);
    if (move.after === 'rest') this.queue.push({ seconds: 0.8, hold: 0, back: { used, slots }, joints: [], poses: [] });
  }
  // Drops the current move. Whatever was moving keeps its momentum for a moment, so nothing jerks.
  interrupt() {
    for (const j in this.carry) { this.carry[j].v += this.speed[j]; this.speed[j] = 0; }
    this.queue = []; this.active = null;
  }
  stop() { this.interrupt(); this.frozen = true; }
  relax(seconds = 0.9) {
    this.interrupt(); this.frozen = false; this.unwind();
    const place = ['body.x', 'body.z', 'body.turn'], down = this.base['leftLeg.knee'] > 60 || this.base['rightLeg.knee'] > 60 || Math.abs(this.base['body.pitch']) > 30;
    // Gets up first, then walks back.
    if (down) this.queue.push({ seconds: 1.2, hold: 0, joints: Object.keys(JOINTS).filter(j => /^(body\.pitch|torso|head|(left|right)(Leg|Arm))/.test(j) && !place.includes(j)).map(joint => ({ joint, value: rest(joint) })), poses: [{ slot: 'leftTouch', value: 'none' }, { slot: 'rightTouch', value: 'none' }] });
    this.queue.push({ seconds, hold: 0, joints: Object.keys(JOINTS).filter(j => !/Reach\./.test(j)).map(joint => ({ joint, value: rest(joint) })),
      poses: [{ slot: 'leftTouch', value: 'none' }, { slot: 'rightTouch', value: 'none' }, { slot: 'expression', value: 'neutral' }, { slot: 'gaze', value: 'viewer' }] });
  }
  get busy() { return !!(this.active || this.queue.length); }
  unwind() { const a = this.base['body.turn'], b = turnBy(a); this.base['body.turn'] = b; this.last.turn += b - a; }

  // Her present position in the words the command reader uses, so "higher" or "the other hand" can be understood.
  describe() {
    const parts = [];
    for (const j in this.base) { if (j.startsWith('face.') || /Reach\./.test(j) && !this.touch[j.startsWith('left') ? 'left' : 'right'].reach) continue; const x = this.base[j]; if (Math.abs(x - rest(j)) > (JOINTS[j][1] <= 1.5 ? 0.06 : 2)) parts.push(`${j} ${+x.toFixed(JOINTS[j][1] <= 1.5 ? 2 : 0)}`); }
    for (const side of SIDES) for (const n in this.touch[side]) if (n !== 'reach' && this.touch[side][n] > 0.5) parts.push(`${side}Touch ${n}`);
    return parts.length ? parts.join(', ') : 'standing normally, arms hanging';
  }

  // Where a step sends each joint. Named hand shapes become finger positions.
  goals(step) {
    if (step.goals) return step.goals;
    const to = {};
    if (step.back) { for (const j of step.back.used) if (!/Reach\./.test(j)) to[j] = rest(j); for (const slot of step.back.slots) if (slot.endsWith('Hand')) Object.keys(FINGERS).forEach((f, i) => { to[`${slot}.${f}`] = HANDS.relaxed[i]; }); }
    for (const { slot, value } of step.poses) if (slot.endsWith('Hand')) Object.keys(FINGERS).forEach((f, i) => { to[`${slot}.${f}`] = HANDS[value][i]; });
    for (const { joint, value } of step.joints) to[joint] = value;
    return step.goals = to;
  }
  // The time a step really takes: walking and turning need long enough for her feet to keep up.
  length(step, from) {
    const to = this.goals(step), gap = j => Math.abs((to[j] ?? from[j]) - from[j]);
    const walk = Math.hypot(gap('body.x'), gap('body.z')), turn = gap('body.turn');
    return Math.max(step.seconds, walk > 0.05 ? 0.35 + walk / 0.7 : 0, turn > 20 ? 0.4 + turn / 170 : 0);
  }

  begin(step) {
    const touch = {};
    if (step.back?.used.has('body.turn')) this.unwind();
    const to = { ...this.goals(step) };
    const poses = step.back ? [...step.back.slots].map(slot => ({ slot, value: slot === 'expression' ? 'neutral' : slot === 'gaze' ? 'viewer' : 'none' })) : step.poses;
    for (const { slot, value } of poses) {
      if (slot.endsWith('Touch')) touch[slot.slice(0, -5)] = value;
      else if (slot === 'expression') this.exprTarget = value;
      else if (slot === 'gaze') this.gazeName = value;
    }
    for (const side of SIDES) if (!(side in touch) && !step.back) {
      if (`${side}Reach.out` in to || `${side}Reach.up` in to || `${side}Reach.front` in to) touch[side] = 'reach';
      // A move that drives the arm's joints takes that hand off whatever it was touching.
      else if (['forward', 'out', 'elbow'].some(k => `${side}Arm.${k}` in to)) touch[side] = 'none';
    }
    // A hand that starts reaching from rest goes straight to the spot instead of travelling by way of the last one.
    for (const side of SIDES) if (touch[side] === 'reach' && !this.touch[side].reach) for (const k of ['out', 'up', 'front']) { const j = `${side}Reach.${k}`; this.base[j] = to[j] ?? rest(j); this.speed[j] = 0; this.carry[j].x = this.carry[j].v = 0; }
    const seconds = this.length(step, this.base), from = {}, v0 = {}, v1 = {};
    // Look one step ahead, so she flows through a pose that she isn't asked to hold.
    const next = !step.hold && this.queue[0], then = next && this.goals(next), nextSeconds = next && this.length(next, { ...this.base, ...to });
    for (const j in to) {
      from[j] = this.base[j]; v0[j] = this.speed[j];
      v1[j] = then && j in then && !j.startsWith('face.') && !(next.back && j === 'body.turn') ? through((to[j] - from[j]) / seconds, (then[j] - to[j]) / nextSeconds) : 0;
    }
    this.active = { t: 0, seconds, hold: step.hold, to, touch, from, v0, v1, touchFrom: { left: { ...this.touch.left }, right: { ...this.touch.right } } };
  }

  advance(dt) {
    for (let left = dt, n = 0; n < 8; n++) {
      if (!this.active) { if (!this.queue.length) break; this.begin(this.queue.shift()); }
      const a = this.active, step = Math.min(left, Math.max(0, a.seconds + a.hold - a.t)); a.t += step; left -= step;
      for (const j in a.to) [this.base[j], this.speed[j]] = glide(a.from[j], a.v0[j], a.to[j], a.v1[j], a.seconds, a.t);
      const k = ease(clamp(a.t / a.seconds, 0, 1));
      for (const side in a.touch) {
        const w = {}, goal = a.touch[side];
        for (const n of new Set([...Object.keys(a.touchFrom[side]), goal])) {
          const f = a.touchFrom[side][n] ?? 0, v = f + ((n === goal ? 1 : 0) - f) * k;
          if (n !== 'none' && v > 1e-3) w[n] = v;
        }
        this.touch[side] = w;
      }
      if (a.t < a.seconds + a.hold - 1e-6) break;
      this.active = null; // whatever is left of this frame goes to the next step
    }
    for (const j in this.base) {
      const c = this.carry[j]; let x = this.base[j];
      if (c && (c.v || c.x)) { x += c.to(0, 13, 1, dt); if (Math.abs(c.x) + Math.abs(c.v) < 1e-4) c.x = c.v = 0; }
      const t = this.trail[j]; if (t) x = t.to(x, ...TRAIL[j], dt);
      this.v[j] = /elbow|knee/.test(j) ? Math.max(0, x) : x;
    }
  }

  // Shapes the mouth along with text as it appears.
  say(text) { for (const c of text.toLowerCase()) if (this.mouth.length < 600) this.mouth.push(c); }

  // ---- posing ----
  set(name, d) { const r = this.rest[name]; this.bones[name].quaternion.copy(r.parentInv).multiply(d).multiply(r.q); }
  pos(name) { return new V3().setFromMatrixPosition(this.bones[name].matrixWorld); }
  // Character-space rotation of a bone relative to rest.
  delta(name) { const q = new Q4(); this.bones[name].matrixWorld.decompose(new V3(), q, new V3()); return q.multiply(this.rest[name].q.clone().invert()); }

  target(side, name) {
    const s = this.arm[side].s, S = this.arm[side].S, O = s > 0 ? 'Right' : 'Left';
    const head = (x, y, z) => this.headLocal(x * s, y, z).applyQuaternion(this.dHead).add(this.pos('Head'));
    const chest = (x, y, z) => new V3(x * s, y, z).sub(this.rest.Spine2.pos).applyQuaternion(this.dChest).add(this.pos('Spine2'));
    const hips = (x, y, z) => new V3(x * s, y, z).sub(this.rest.Hips.pos).applyQuaternion(this.dHips).add(this.pos('Hips'));
    switch (name) { // [point, how much of the hand's length lies before it]
      case 'nose': return [head(-0.004, 1.578, 0.086), 1]; case 'mouth': return [head(0, 1.543, 0.074), 0.95];
      case 'chin': return [head(0.02, 1.503, 0.056), 0.7]; case 'cheek': return [head(0.06, 1.558, 0.045), 0.85];
      case 'ear': return [head(0.086, 1.59, -0.03), 0.9]; case 'eye': return [head(0.03, 1.613, 0.062), 1];
      case 'temple': return [head(0.078, 1.632, 0.06), 1];
      case 'forehead': return [head(0.02, 1.652, 0.082), 0.65]; case 'top_of_head': return [head(0.025, 1.745, -0.03), 0.6];
      case 'back_of_head': return [head(0.06, 1.62, -0.155), 0.6]; case 'neck': return [head(0.06, 1.475, -0.02), 0.8];
      case 'heart': return [chest(-0.05, 1.29, 0.115), 0.55]; case 'stomach': return [chest(-0.01, 1.09, 0.12), 0.55];
      case 'hip': return [hips(0.185, 0.97, 0.03), 0.35]; case 'other_shoulder': return [chest(-0.16, 1.37, 0.05), 0.7];
      case 'other_elbow': return [chest(-0.1, s > 0 ? 1.19 : 1.14, s > 0 ? 0.17 : 0.13), 0.6];
      case 'other_hand': return [hips(0.0, 0.96, 0.165), 0.45]; case 'behind_back': return [hips(-0.02, 0.98, -0.19), 0.3];
      case 'knee': return [this.pos(`${S}Leg`).add(new V3(0, 0.05, 0.05).applyQuaternion(this.dHips)), 0.45];
      case 'reach': return [chest((v => 0.02 + v[`${side}Reach.out`])(this.v), 1.38 + this.v[`${side}Reach.up`], 0.02 + this.v[`${side}Reach.front`]), 0.5];
      case 'toes': return [this.pos(`${S}ToeBase`).add(new V3(0, 0.05, 0.03)), 0.95];
      default: return null;
    }
  }

  // Upper-arm swing and elbow angle that put the hand on a point, with the elbow kept low and out.
  reach(side, point, handPart) {
    const { U, L, s, S } = this.arm[side], F = L + HAND * handPart;
    const t = point.sub(this.pos(`${S}Arm`)).applyQuaternion(this.dShoulder[side].clone().invert());
    const d = clamp(t.length(), Math.abs(U - F) + 0.02, U + F - 0.002); t.normalize();
    const elbow = 180 - deg(Math.acos(clamp((U * U + F * F - d * d) / (2 * U * F), -1, 1)));
    const v = DOWN.clone().multiplyScalar(U).add(DOWN.clone().applyQuaternion(rot(X, -elbow)).multiplyScalar(F)).normalize();
    const q = new Q4().setFromUnitVectors(v, t);
    const flat = u => u.addScaledVector(t, -u.dot(t)).normalize();
    const now = flat(DOWN.clone().applyQuaternion(q)), want = flat(new V3(0.75 * s, -0.8, -0.35));
    const swing = Math.atan2(new V3().crossVectors(now, want).dot(t), now.dot(want));
    return { q: new Q4().setFromAxisAngle(t, swing).multiply(q), elbow };
  }

  // ---- the small things she does without being told ----
  idle(dt) {
    const T = this.time, S = this.s, talking = !!this.mouthShape || this.mouth.length > 0;
    S.calm.to(this.frozen ? 0.12 : this.busy ? 0.55 : 1, 4, 1, dt);
    // Breathing quickens after effort.
    let work = 0; for (const k of ['leftLeg.knee', 'rightLeg.knee', 'leftArm.forward', 'rightArm.forward', 'leftArm.out', 'rightArm.out']) work += Math.abs(this.speed[k]);
    this.effort += (clamp(work / 900, 0, 1) - this.effort) * Math.min(1, dt * (work / 900 > this.effort ? 0.5 : 0.12));
    this.breathAt += dt * (1.45 + this.effort * 2.2);
    // Weight moves from one hip to the other every so often.
    if (T > this.stanceAt && !this.frozen) { const r = Math.random(); this.stance = r < 0.15 ? 0 : -Math.sign(this.stance || r - 0.5) * (0.55 + Math.random() * 0.45); this.stanceAt = T + 6 + Math.random() * 9; }
    // Her eyes leave yours now and then, more while she's talking, and her head follows part of the way.
    if (T > this.glanceAt) {
      const away = !this.glance[0] && !this.glance[1] && !this.frozen;
      this.glance = away ? [(Math.random() < 0.5 ? -1 : 1) * (7 + Math.random() * 14), -9 + Math.random() * 15] : [0, 0];
      this.glanceAt = T + (away ? 0.5 + Math.random() * 1.1 : talking ? 1.8 + Math.random() * 3 : 3.5 + Math.random() * 5);
      if (away && Math.random() < 0.5) this.blinkAt = Math.min(this.blinkAt, T);
    }
    // While she talks, her head and hands keep time with what she says.
    S.talk.to(talking ? 1 : 0, 5, 1, dt);
    if (talking && T > this.beatAt) {
      this.beatAt = T + 0.32 + Math.random() * 0.6; S.beatNod.v += 20 + Math.random() * 45; S.beatTilt.v += (Math.random() - 0.5) * 60; S.beatTwist.v += (Math.random() - 0.5) * 40;
      this.brow = Math.random() < 0.3 ? 1 : 0;
      if (T > this.beatEnd) { // start a new gesture, or let the hands rest a while
        const r = Math.random(), rested = !this.beatGoal.left && !this.beatGoal.right;
        this.beatGoal = !rested && r < 0.6 ? { left: 0, right: 0 } : r < 0.35 ? { left: 0, right: 0.6 + r } : r < 0.6 ? { left: 0.4 + r, right: 0 } : r < 0.85 ? { left: 0.8, right: 0.75 } : { left: 0, right: 0 };
        this.beatEnd = T + 1.2 + Math.random() * 1.8;
      }
      this.strokeGoal = Math.random() < 0.5 ? 1 : -0.4;
    }
    if (!talking) { this.beatGoal = { left: 0, right: 0 }; this.brow = 0; }
    S.beatNod.to(0, 11, 0.7, dt); S.beatTilt.to(0, 5, 0.9, dt); S.beatTwist.to(0, 5, 0.9, dt);
    for (const side of SIDES) {
      const k = `${side}Arm.`, free = !this.frozen && !Object.keys(this.touch[side]).length && ['forward', 'out', 'twist', 'elbow'].every(n => Math.abs(this.base[k + n] - rest(k + n)) < 6);
      S[`${side}Beat`].to(free && !this.busy ? this.beatGoal[side] : 0, 6.5, 0.9, dt); S[`${side}Stroke`].to(this.strokeGoal, side === 'left' ? 11 : 12.5, 0.65, dt);
    }
  }

  // ---- feet ----
  // Where a foot belongs when she stands at (x, z) facing `yaw`.
  home(side, x, z, yaw) {
    const l = this.leg[side], out = this.v[`${side}Leg.out`] * Math.PI / 180, lx = l.hipX + l.s * Math.sin(out) * (l.U + l.L), lz = this.rest[`${l.S}Foot`].pos.z, c = Math.cos(yaw * Math.PI / 180), s = Math.sin(yaw * Math.PI / 180);
    return { x: x + lx * c + lz * s, z: z - lx * s + lz * c, yaw: yaw + l.s * (6 + clamp(this.v[`${side}Leg.out`] - 1, 0, 20) * 0.7) };
  }
  // Each foot stays where it is put, and steps only when her body has moved on without it.
  step(dt, vx, vz, rate) {
    const v = this.v, speed = Math.hypot(vx, vz), F = this.feet, x = v['body.x'], z = v['body.z'], yaw = v['body.turn'];
    const off = side => { const h = this.home(side, x, z, yaw), f = F[side]; return Math.max(Math.hypot(h.x - f.x, h.z - f.z) / 0.05, Math.abs(turnBy(h.yaw - f.yaw)) / 20); };
    if (!F.left.go && !F.right.go) {
      const a = off('left'), b = off('right'), side = a > 1 || b > 1 ? (Math.abs(a - b) < 0.35 ? (F.lastStep === 'left' ? 'right' : 'left') : a > b ? 'left' : 'right') : null;
      if (side) { const f = F[side]; F.lastStep = side; f.go = { t: 0, T: clamp(0.46 - 0.12 * speed - Math.abs(rate) / 1500, 0.24, 0.46), x: f.x, z: f.z, yaw: f.yaw }; }
    }
    for (const side of SIDES) {
      const f = F[side], g = f.go; f.lift = f.tip = 0; if (!g) continue;
      g.t += dt; const s = clamp(g.t / g.T, 0, 1), left = g.T - g.t, ahead = Math.max(0, left) + Math.min(0.24, speed * 0.3) * (speed > 0.15 ? 1 : 0), h = this.home(side, x + vx * ahead, z + vz * ahead, yaw + rate * Math.max(0, left) * 0.9), k = ease(s);
      f.x = g.x + (h.x - g.x) * k; f.z = g.z + (h.z - g.z) * k; f.yaw = g.yaw + turnBy(h.yaw - g.yaw) * k;
      const far = clamp(Math.hypot(h.x - g.x, h.z - g.z) / 0.4, 0.35, 1), c = Math.cos(yaw * Math.PI / 180), sn = Math.sin(yaw * Math.PI / 180), along = clamp((vx * sn + vz * c) / 0.6, -1, 1);
      f.lift = 16 * s * s * (1 - s) * (1 - s) * 0.08 * far; f.tip = along * (Math.sin(Math.PI * Math.min(1, s * 1.7)) * 24 * (s < 0.59 ? 1 : 0) - Math.sin(Math.PI * clamp((s - 0.5) * 2, 0, 1)) * 13);
      if (s >= 1) f.go = null;
    }
  }
  // Bends a leg so that its foot lands on a spot, with the knee pointing the way she faces.
  legTo(side, ankle, forward) {
    const l = this.leg[side], hip = this.pos(`${l.S}UpLeg`), n = ankle.clone().sub(hip), d = clamp(n.length(), 0.2, (l.U + l.L) * 0.9995); n.normalize();
    const pole = forward.clone().addScaledVector(n, -forward.dot(n)).normalize(), cos = clamp((l.U * l.U + d * d - l.L * l.L) / (2 * l.U * d), -1, 1);
    const thigh = n.clone().multiplyScalar(cos).addScaledVector(pole, Math.sqrt(1 - cos * cos)), shin = n.clone().multiplyScalar(d).addScaledVector(thigh, -l.U).normalize();
    const dThigh = frameOf(thigh, forward).multiply(l.thighRest), dShin = frameOf(shin, forward).multiply(l.shinRest);
    this.set(`${l.S}UpLeg`, this.dHips.clone().invert().multiply(dThigh)); this.set(`${l.S}Leg`, dThigh.clone().invert().multiply(dShin));
    return dShin;
  }

  update(dt) {
    dt = clamp(dt || 0, 0, 0.1); this.time += dt; const T = this.time, S = this.s;
    this.advance(dt); this.idle(dt);
    const v = this.v, B = this.bones, calm = S.calm.x, still = 1 / Math.max(dt, 1e-4);
    const vx = (v['body.x'] - this.last.x) * still, vz = (v['body.z'] - this.last.z) * still, turning = (v['body.turn'] - this.last.turn) * still, speed = Math.hypot(vx, vz);
    this.last = { x: v['body.x'], z: v['body.z'], turn: v['body.turn'] };
    const rate = S.turnRate.to(clamp(turning, -500, 500), 14, 1, dt);

    // Her feet are planted while she stands, walks or turns. Poses that use the legs take over from that.
    let bent = 0; for (const s of SIDES) bent = Math.max(bent, Math.abs(v[`${s}Leg.forward`]), v[`${s}Leg.knee`], Math.abs(v[`${s}Leg.foot`]));
    const plant = this.plant = (1 - smooth(2, 28, bent)) * (1 - smooth(3, 15, Math.abs(v['body.pitch']))) * (1 - smooth(0.002, 0.03, v['body.jump']));
    // Walking with bent legs, where the feet aren't planted, falls back to a simple swing.
    this.gait += (clamp(speed / 0.7, 0, 1) * (1 - plant) - this.gait) * Math.min(1, dt * 8);
    this.gaitPhase += dt * 6.2 * (vz < 0 ? -1 : 1); if (this.gait < 0.01) this.gaitPhase = 0;
    const g = this.gait, ph = Math.sin(this.gaitPhase);

    const p = this.breathAt, breath = Math.sin(p + 0.4 * Math.sin(p)) * (0.75 + this.effort * 1.4) * (this.frozen ? 0.5 : 1), w = (seed, pace) => wander(T * pace, seed) * calm, talk = S.talk.x;
    const F = this.feet, stepping = F && (F.left.go ? 'right' : F.right.go ? 'left' : null);
    const shift = S.shift.to(plant * (stepping ? (stepping === 'left' ? 0.55 : -0.55) : this.stance * calm + w(1, 0.23) * 0.12), stepping ? 8 : 2.4, 1, dt);
    // Arms swing against the legs.
    let stride = 0; if (F) { const a = v['body.turn'] * Math.PI / 180; stride = ((F.left.x - F.right.x) * Math.sin(a) + (F.left.z - F.right.z) * Math.cos(a)) * plant * clamp(speed * 3, 0, 1); }
    const arms = S.armSwing.to(clamp(stride, -0.5, 0.5), 11, 0.9, dt);

    // The rest of her answers a raised arm: the body leans and turns a little against it.
    const pull = k => clamp(v[`rightArm.${k}`], 0, 120) - clamp(v[`leftArm.${k}`], 0, 120), counterLean = pull('out') * 0.028, counterTwist = pull('forward') * 0.045;

    B.Hips.position.copy(this.rest.Hips.local);
    const roll = shift * 2.8, dHips = chain(rot(Y, v['body.turn']), rot(X, v['body.pitch']));
    this.set('Hips', chain(dHips, rot(Y, -arms * 14 + shift * 2.5), rot(Z, roll + w(2, 0.4) * 0.3)));
    const bend = v['torso.bend'] - w(3, 0.31) * 0.7 + talk * 1.2 + speed * 1.8, lean = v['torso.lean'] + counterLean + roll * 0.75 + w(4, 0.27) * 0.6, twist = v['torso.twist'] + counterTwist + arms * 24 - shift * 2 + w(5, 0.21) * 1.2 + S.beatTwist.x + clamp(rate * 0.05, -12, 12);
    SPINE.forEach((n, i) => this.set(n, chain(rot(Y, twist / 3), rot(X, bend / 3 + [0.25, -0.15, -0.9][i] * breath), rot(Z, -(lean + roll * 0.55) / 3))));

    // Eyes go first, the head follows. Looking at you turns the head part of the way too.
    let lookYaw = 0, lookPitch = 0;
    if (this.gazeName === 'viewer' && this.viewer && this.dChest && !this.frozen) {
      const d = this.viewer.clone().sub(this.pos('Head').add(new V3(0, 0.09, 0))).applyQuaternion(this.dChest.clone().invert());
      const yaw = deg(Math.atan2(d.x, d.z)), facing = 1 - smooth(70, 115, Math.abs(yaw)), free = (1 - smooth(4, 16, Math.abs(v['head.turn']) + Math.abs(v['head.nod']))) * facing;
      lookYaw = clamp(yaw * 0.55, -38, 38) * free; lookPitch = clamp(deg(Math.atan2(d.y, Math.hypot(d.x, d.z))) * 0.45, -16, 16) * free;
    }
    S.lookYaw.to(lookYaw + S.glanceYaw.to(this.gazeName === 'viewer' ? this.glance[0] * 0.4 : 0, 6, 1, dt), 7, 0.95, dt); S.lookPitch.to(lookPitch + S.glancePitch.to(this.gazeName === 'viewer' ? this.glance[1] * 0.35 : 0, 6, 1, dt), 7, 0.95, dt);
    const upright = clamp(v['torso.bend'], -10, 10) * 0.5;
    const turn = v['head.turn'] + S.lookYaw.x + w(6, 0.5) * 1.6 + clamp(rate * 0.11, -28, 28) - (counterTwist + arms * 12) * 0.8 - S.beatTwist.x * 0.6;
    const nod = v['head.nod'] - S.lookPitch.x + breath * 0.55 + w(7, 0.43) * 1.1 + S.beatNod.x - upright - talk * 0.6, tilt = v['head.tilt'] - shift * 1.6 - counterLean * 0.6 + w(8, 0.33) * 1.5 + S.beatTilt.x;
    this.set('Neck', chain(rot(Y, turn * 0.42), rot(X, nod * 0.4), rot(Z, -tilt * 0.5))); this.set('Head', chain(rot(Y, turn * 0.58), rot(X, nod * 0.6), rot(Z, -tilt * 0.5)));

    const lift = v['shoulders.shrug'] * 17 + breath * 0.8;
    // A raised arm lifts its shoulder too, which also keeps the sleeve from tearing.
    const swing = {}, raise = {};
    for (const side of SIDES) {
      const a = this.arm[side], k = `${side}Arm.`, o = a.s, beat = S[`${side}Beat`].x, stroke = S[`${side}Stroke`].x * beat, n = o > 0 ? 10 : 20;
      swing[side] = chain(rot(X, -(v[k + 'forward'] + beat * 13 + stroke * 4 - o * arms * 62 - g * o * ph * 16 + w(n, 0.37) * 1.1)), rot(Z, o * (v[k + 'out'] + beat * 3 + clamp(Math.abs(rate) * 0.035, 0, 11) + w(n + 1, 0.29) * 0.9)), rot(Y, o * (v[k + 'twist'] + beat * 6 + stroke * 5 + w(n + 2, 0.33) * 2)));
      const up = deg(Math.acos(clamp(-DOWN.clone().applyQuaternion(swing[side]).y, -1, 1)));
      raise[side] = rot(Z, o * clamp((up - 45) * 0.33, 0, 38) * (1 - Object.values(this.touch[side]).reduce((x, y) => x + y, 0)));
      this.set(`${a.S}Shoulder`, chain(rot(Z, o * (lift + beat * 1.5) - roll * 0.5), raise[side]));
    }

    const support = [];
    for (const side of SIDES) {
      const l = this.leg[side], k = `${side}Leg.`, x = side === 'left' ? ph : -ph;
      const f = v[k + 'forward'] + g * x * 22, knee = v[k + 'knee'] + g * Math.max(0, Math.cos(this.gaitPhase) * (side === 'left' ? 1 : -1)) * 42;
      const q = chain(rot(X, -f), rot(Z, l.s * v[k + 'out']));
      const dUp = q.clone().multiply(l.up), dLow = chain(q, rot(X, knee), l.low);
      this.set(`${l.S}UpLeg`, dUp); this.set(`${l.S}Leg`, dUp.clone().invert().multiply(dLow));
      // Feet stay level with the floor when standing; lying down or kneeling lets them follow the leg.
      const level = new Q4().slerp(chain(q, rot(X, knee)), Math.max(smooth(30, 60, Math.abs(v['body.pitch'])), smooth(45, 85, knee - f)));
      this.set(`${l.S}Foot`, chain(dLow.clone().invert(), level, rot(X, v[k + 'foot'])));
      this.set(`${l.S}ToeBase`, rot(X, -Math.max(0, v[k + 'foot']) * 0.7));
    }
    this.root.updateMatrixWorld(true);
    this.dHips = this.delta('Hips'); this.dChest = this.delta('Spine2'); this.dHead = this.delta('Head');
    this.dShoulder = { left: this.delta('LeftShoulder'), right: this.delta('RightShoulder') };

    for (const side of SIDES) {
      const a = this.arm[side], k = `${side}Arm.`, s = a.S, beat = S[`${side}Beat`].x, stroke = S[`${side}Stroke`].x * beat, n = a.s > 0 ? 30 : 40;
      const q = raise[side].clone().invert().multiply(swing[side]);
      let elbow = v[k + 'elbow'] + g * 10 + Math.abs(arms) * 30 + beat * 62 + stroke * 11 + w(n, 0.41) * 1.8, palm = v[k + 'palm'] - beat * 62 + w(n + 1, 0.27) * 3;
      for (const [name, x] of Object.entries(this.touch[side])) {
        const t = this.target(side, name); if (!t) continue;
        const r = this.reach(side, t[0], t[1]);
        q.slerp(r.q, x); elbow += (r.elbow - elbow) * x;
        const roll = name === 'other_hand' || name === 'knee' ? 70 : name === 'hip' ? 40 : name === 'reach' ? v[k + 'palm'] : 0; palm += (roll - palm) * x;
      }
      const dUp = q.clone().multiply(a.up), foreQ = chain(q, rot(X, -elbow), rot(Y, -a.s * palm)), dFore = foreQ.clone().multiply(a.fore);
      this.set(`${s}Arm`, dUp); this.set(`${s}ForeArm`, dUp.clone().invert().multiply(dFore));
      this.set(`${s}Hand`, chain(dFore.clone().invert(), foreQ, rot(X, v[k + 'wave'] + w(n + 2, 0.36) * 2), rot(Z, -a.s * (v[k + 'wrist'] - stroke * 8 + w(n + 3, 0.31) * 3)), a.hand));
    }
    for (const [n, f] of Object.entries(this.fingers)) {
      const side = f.joint.startsWith('left') ? 'left' : 'right', loose = Math.abs(v[f.joint] - rest(f.joint)) < 0.05 ? 1 : 0.2, i = f.seed ??= 50 + 3 * Object.keys(FINGERS).findIndex(x => f.joint.endsWith(x)) + (side === 'left' ? 20 : 0);
      this.set(n, new Q4().setFromAxisAngle(f.axis, Math.max(0, v[f.joint] * (1 - S[`${side}Beat`].x * 0.5) + w(i, 0.38) * 0.05 * loose) * f.max * Math.PI / 180));
    }

    // Rest the lowest part of the body on the floor, and keep the weight over the supporting feet.
    this.root.updateMatrixWorld(true);
    let low = Infinity;
    const probe = (n, r) => { const p = this.pos(n); low = Math.min(low, p.y - r); return p; };
    for (const S of ['Left', 'Right']) {
      const p = probe(`${S}Foot`, this.ankle); probe(`${S}ToeBase`, 0.008); probe(`${S}Leg`, 0.055); support.push(p);
      probe(`${S}Arm`, 0.07); probe(`${S}Hand`, 0.03);
    }
    probe('Hips', 0.11); probe('Head', 0.1); probe('Spine2', 0.12);
    let sx = 0, sz = 0, sw = 0;
    for (const p of support) { const w = Math.exp(-(p.y - this.ankle - low) / 0.05); sx += p.x * w; sz += p.z * w; sw += w; }
    const h = B.Hips.position, off = new V3(v['body.x'], -low + v['body.jump'], v['body.z']);
    if (Math.abs(v['body.pitch']) < 45 && sw > 1e-3) { off.x -= sx / sw * (1 - g) * (1 - plant); off.z -= (sz / sw - this.rest.LeftFoot.pos.z) * (1 - g) * (1 - plant); }
    if (plant > 0) { // hips slide over the standing leg, and go back as she bends forward
      const slide = new V3(shift * 0.034 - v['torso.lean'] / 40 * 0.05, 0, -v['torso.bend'] / 90 * 0.17 + w(9, 0.3) * 0.004).applyQuaternion(rot(Y, v['body.turn'])).multiplyScalar(plant); off.add(slide);
    }
    this.parentInv ??= B.Hips.parent.getWorldQuaternion(new Q4()).invert(); this.parentScale ??= B.Hips.parent.getWorldScale(new V3()).x;
    h.add(off.clone().applyQuaternion(this.parentInv).divideScalar(this.parentScale));
    this.stand(dt, plant, vx, vz, turning, off);
    this.face(dt);
    if (this.hair) { this.root.updateMatrixWorld(true); this.hair.update(dt, this.pos('Head'), this.dHead, this.rest.Head.pos); }
  }

  // Puts the feet on their planted spots and lowers the hips as far as the legs need.
  stand(dt, plant, vx, vz, rate, off) {
    const B = this.bones; B.Hips.updateMatrixWorld(true);
    const now = side => { const p = this.pos(`${this.leg[side].S}Foot`); return { x: p.x, z: p.z, y: p.y }; };
    if (!this.feet || plant < 0.02) { this.feet = { lastStep: 'right' }; for (const side of SIDES) this.feet[side] = { ...now(side), yaw: this.v['body.turn'], lift: 0, tip: 0, go: null }; if (plant <= 0) { this.s.sink.x = this.s.sink.v = 0; return; } }
    this.step(dt, vx, vz, rate);
    // Knees keep a slight bend while she moves, so they never snap straight.
    const soft = this.s.soft.to(this.feet.left.go || this.feet.right.go || Math.hypot(vx, vz) > 0.03 || Math.abs(rate) > 8 ? 1 : 0, 12, 1, dt), goal = {}; let need = 0;
    for (const side of SIDES) {
      const l = this.leg[side], f = this.feet[side], hip = this.pos(`${l.S}UpLeg`), turn = rot(Y, f.yaw), fk = now(side);
      // A foot left behind comes up onto its ball before it steps.
      const c = Math.cos(f.yaw * Math.PI / 180), s = Math.sin(f.yaw * Math.PI / 180), behind = (hip.x - f.x) * s + (hip.z - f.z) * c;
      const s1 = f.go ? clamp(f.go.t / f.go.T, 0, 1) : 0, tip = f.tip + clamp((behind - 0.12) * 130, 0, 34) * (1 - smooth(0, 0.55, s1)); f.pitch = f.pitch === undefined ? tip : f.pitch + (tip - f.pitch) * Math.min(1, dt * 22);
      const ball = new V3(0, -this.ankle * 0.75, l.ball), a = ball.clone().sub(ball.clone().applyQuaternion(rot(X, f.pitch)));
      if (f.pitch < 0) a.set(0, -f.pitch * 0.0009, 0); // heel first: turns about the ankle
      a.applyQuaternion(turn).add(new V3(f.x, this.ankle + f.lift, f.z)); a.lerp(new V3(fk.x, fk.y, fk.z), 1 - plant);
      goal[side] = { a, turn }; const far = Math.hypot(hip.x - a.x, hip.z - a.z), R = (l.U + l.L) * (0.9985 - 0.0105 * clamp(soft, 0, 1));
      need = Math.max(need, hip.y - a.y - Math.sqrt(Math.max(0.01, R * R - far * far)));
    }
    const sink = this.s.sink.to(need * plant, 22, 1, dt); B.Hips.position.add(new V3(0, -sink, 0).applyQuaternion(this.parentInv).divideScalar(this.parentScale));
    B.Hips.updateMatrixWorld(true);
    for (const side of SIDES) {
      const l = this.leg[side], f = this.feet[side], yaw = this.v['body.turn'] + turnBy(f.yaw - this.v['body.turn']) * 0.5 + l.s * 4 * plant;
      const dShin = this.legTo(side, goal[side].a, Z.clone().applyQuaternion(rot(Y, yaw)));
      const flat = rot(Y, this.v['body.turn']).multiply(rot(X, this.v[`${side}Leg.foot`])), foot = chain(rot(Y, f.yaw), rot(X, f.pitch)); foot.slerp(flat, 1 - plant);
      this.set(`${l.S}Foot`, dShin.clone().invert().multiply(foot)); this.set(`${l.S}ToeBase`, rot(X, -Math.max(0, f.pitch * plant + this.v[`${side}Leg.foot`] * 0.7 * (1 - plant))));
    }
  }

  face(dt) {
    const T = this.time, out = {};
    const goal = this.exprTarget === 'neutral' ? this.mood : this.exprTarget;
    for (const n of new Set([...Object.keys(this.expr), goal])) {
      const to = n === goal ? 1 : 0, w = (this.expr[n] ?? 0) + (to - (this.expr[n] ?? 0)) * Math.min(1, dt * 7);
      if (w < 0.004 && !to) delete this.expr[n]; else this.expr[n] = w;
    }
    for (const [n, w] of Object.entries(this.expr)) for (const [m, x] of Object.entries(EXPRESSIONS[n])) out[m] = (out[m] ?? 0) + x * w;
    out.browInnerUp = (out.browInnerUp ?? 0) + (this.browNow = (this.browNow ?? 0) + ((this.brow ? 0.28 : 0) - (this.browNow ?? 0)) * Math.min(1, dt * 9));
    for (const j in this.v) if (j.startsWith('face.')) { const m = j.slice(5); out[m] = Math.max(out[m] ?? 0, this.v[j]); }

    if (T > this.blinkAt) { this.blink = 1; this.blinkAt = T + 2 + Math.random() * 3.5; }
    this.blink = Math.max(0, this.blink - dt / 0.2);
    const lid = Math.sin(this.blink * Math.PI);
    this.eyesClosed += ((this.gazeName === 'closed' ? 1 : 0) - this.eyesClosed) * Math.min(1, dt * 10);
    for (const s of ['Left', 'Right']) out[`eyeBlink${s}`] = clamp(Math.max(out[`eyeBlink${s}`] ?? 0, 0.1 + lid * 0.9, this.eyesClosed), 0, 1);
    if (T > this.saccadeAt) { this.saccade = [(Math.random() - 0.5) * 5, (Math.random() - 0.5) * 3]; this.saccadeAt = T + 0.8 + Math.random() * 2.2; }

    // Looking at the viewer: turn the eyes back by however far the head has turned from the camera.
    let [yaw, pitch] = GAZE[this.gazeName];
    if (this.gazeName === 'viewer' && this.viewer) {
      const d = this.viewer.clone().sub(this.pos('Head').add(new V3(0, 0.09, 0))).applyQuaternion(this.dHead.clone().invert());
      const side = deg(Math.atan2(d.x, d.z)), seen = 1 - smooth(65, 110, Math.abs(side)); // gives up when you're behind her
      yaw = clamp(side, -34, 34) * seen; pitch = clamp(deg(Math.atan2(d.y, Math.hypot(d.x, d.z))), -26, 26) * seen;
    }
    const f = Math.min(1, dt * 24);
    const [gx, gy] = this.gazeName === 'viewer' ? this.glance : [0, 0];
    this.gaze[0] += (clamp(yaw + gx, -34, 34) + this.saccade[0] * 0.5 - this.gaze[0]) * f; this.gaze[1] += (clamp(pitch + gy, -26, 26) + this.saccade[1] * 0.5 - this.gaze[1]) * f;
    const l = clamp(this.gaze[0] / 34, -1, 1), u = clamp(this.gaze[1] / 28, -1, 1);
    Object.assign(out, { eyeLookOutLeft: Math.max(0, l), eyeLookInRight: Math.max(0, l), eyeLookInLeft: Math.max(0, -l), eyeLookOutRight: Math.max(0, -l),
      eyeLookUpLeft: Math.max(0, u), eyeLookUpRight: Math.max(0, u), eyeLookDownLeft: Math.max(0, -u), eyeLookDownRight: Math.max(0, -u) });

    // The eyeballs turn in their sockets; the shapes above move the lids with them.
    for (const S of ['LeftEye', 'RightEye']) if (this.bones[S]) this.set(S, chain(rot(Y, this.gaze[0]), rot(X, -this.gaze[1] * 0.8)));

    this.mouthT = (this.mouthT ?? 0) + dt; let shape = this.shape ?? null;
    // While she speaks, `mouthShape` holds weights by mouth shape, set every frame by voice.js; otherwise the text itself drives the mouth.
    const lips = this.mouthShape; if (lips) { this.mouth.length = 0; shape = this.shape = null; }
    this.speaking = (this.speaking ?? 0) + ((lips ? 1 : 0) - (this.speaking ?? 0)) * Math.min(1, dt * 10);
    if (this.speaking > 0.01) for (const m in out) if (/^(mouth|jaw)/.test(m)) out[m] *= 1 - this.speaking * (/Smile|Frown/.test(m) ? 0.45 : 0.8);
    if (!lips && this.mouthT > 0.058) { this.mouthT = 0; shape = this.shape = this.mouth.length ? visemeOf(this.mouth.shift()) : null; }
    for (const n of VISEMES) { if (lips) { const w = this.viseme[n] ?? 0; out[`viseme_${n}`] = this.viseme[n] = w + (clamp(lips[n] ?? 0, 0, 1) - w) * Math.min(1, dt * 30); continue; } const w = this.viseme[n] ?? 0; this.viseme[n] = w + ((n === shape ? 0.6 : 0) - w) * Math.min(1, dt * 15); out[`viseme_${n}`] = this.viseme[n]; }

    const open = Math.max(out.jawOpen ?? 0, ...VISEMES.map(n => this.viseme[n]), out.mouthPucker ?? 0);
    out.mouthClose = Math.max(out.mouthClose ?? 0, 0.16 * (1 - clamp(open * 5, 0, 1)));
    out.mouthClose = Math.max(out.mouthClose, this.viseme.PP * 0.28); // m, b and p meet
    for (const m of this.meshes) for (const [n, i] of Object.entries(m.morphTargetDictionary)) m.morphTargetInfluences[i] = clamp(out[n] ?? 0, 0, 1) * gain(n);
  }
}
// This face's shapes are gentle, so some are pushed past their usual limit, and her lips rest just closed.
const GAIN = { mouthSmile: 1.9, mouthFrown: 1.2, cheekSquint: 1.4, browDown: 1.3, browOuterUp: 1.2, noseSneer: 1.2, mouthPucker: 1.6 };
const gain = n => GAIN[n.replace(/(Left|Right)$/, '')] ?? 1;
const VISEMES = ['aa', 'E', 'I', 'O', 'U', 'PP', 'FF', 'TH', 'DD', 'kk', 'CH', 'SS', 'nn', 'RR'];
const LETTER = { a: 'aa', e: 'E', i: 'I', y: 'I', o: 'O', u: 'U', w: 'U', p: 'PP', b: 'PP', m: 'PP', f: 'FF', v: 'FF', t: 'DD', d: 'DD', k: 'kk', g: 'kk', c: 'kk', q: 'kk', x: 'kk', j: 'CH', s: 'SS', z: 'SS', n: 'nn', l: 'nn', r: 'RR' };
const visemeOf = c => LETTER[c] ?? null;
