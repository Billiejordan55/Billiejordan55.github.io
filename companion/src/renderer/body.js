import { Vector3 as V3, Quaternion as Q4, Matrix4, MathUtils } from 'three';
import { JOINTS, HANDS, EXPRESSIONS, GAZE, LIBRARY, rest } from '../moves.js';

// All rotations here are in the character's rest axes: X is her left, Y is up, Z is the way she faces.
// For a bone, local = parentRest⁻¹ · d · boneRest, so `d` can be written in those axes whatever the rig's own axes are.
const X = new V3(1, 0, 0), Y = new V3(0, 1, 0), Z = new V3(0, 0, 1), DOWN = new V3(0, -1, 0);
const rot = (axis, deg) => new Q4().setFromAxisAngle(axis, deg * Math.PI / 180);
const chain = (...qs) => qs.reduce((a, b) => a.multiply(b), new Q4());
const SPINE = ['Spine', 'Spine1', 'Spine2'];
const HAND = 0.184; // wrist to fingertip, in metres
const FINGERS = { thumb: 'Thumb', index: 'Index', middle: 'Middle', ring: 'Ring', pinky: 'Pinky' };
const ease = t => t * t * (3 - 2 * t);
const deg = MathUtils.radToDeg, clamp = MathUtils.clamp;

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
    this.v = {}; for (const j in JOINTS) this.v[j] = rest(j);
    this.touch = { left: {}, right: {} };
    this.expr = { neutral: 1 }; this.exprTarget = 'neutral'; this.gaze = [0, 0]; this.eyesClosed = 0; this.gazeName = 'viewer';
    this.queue = []; this.active = null; this.mood = 'neutral';
    this.blinkAt = 2; this.blink = 0; this.saccade = [0, 0]; this.saccadeAt = 1; this.mouth = []; this.viseme = {}; this.gait = 0; this.gaitPhase = 0;
    this.last = { x: 0, z: 0 };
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
  }

  // ---- playing moves ----
  play(move, { queue = false } = {}) {
    if (typeof move === 'string') move = LIBRARY[move];
    if (!move) return;
    if (!queue) { this.queue = []; this.active = null; }
    const used = new Set(), slots = new Set();
    move.steps.forEach(s => { s.joints.forEach(j => used.add(j.joint)); s.poses.forEach(q => slots.add(q.slot)); });
    // A new move that doesn't mention an arm still releases that hand if it now drives the arm's joints.
    for (let r = 0; r < move.repeat; r++) for (const s of move.steps) this.queue.push(s);
    if (move.after === 'rest') this.queue.push({ seconds: 0.7, hold: 0, back: { used, slots }, joints: [], poses: [] });
  }
  stop() { this.queue = []; this.active = null; }
  relax(seconds = 0.8) {
    this.stop(); this.v['body.turn'] = ((this.v['body.turn'] + 180) % 360 + 360) % 360 - 180;
    this.queue.push({ seconds, hold: 0, joints: Object.keys(JOINTS).map(joint => ({ joint, value: rest(joint) })),
      poses: [{ slot: 'leftTouch', value: 'none' }, { slot: 'rightTouch', value: 'none' }, { slot: 'expression', value: 'neutral' }, { slot: 'gaze', value: 'viewer' }] });
  }
  get busy() { return !!(this.active || this.queue.length); }

  begin(step) {
    const to = {}, touch = {};
    let { joints, poses } = step;
    if (step.back) {
      joints = [...step.back.used].map(joint => ({ joint, value: rest(joint) }));
      poses = [...step.back.slots].map(slot => ({ slot, value: slot === 'expression' ? 'neutral' : slot === 'gaze' ? 'viewer' : slot.endsWith('Hand') ? 'relaxed' : 'none' }));
      if (step.back.used.has('body.turn')) this.v['body.turn'] = ((this.v['body.turn'] + 180) % 360 + 360) % 360 - 180;
    }
    for (const { slot, value } of poses) {
      if (slot.endsWith('Touch')) touch[slot.slice(0, -5)] = value;
      else if (slot.endsWith('Hand')) Object.keys(FINGERS).forEach((f, i) => { to[`${slot}.${f}`] = HANDS[value][i]; });
      else if (slot === 'expression') this.exprTarget = value;
      else if (slot === 'gaze') this.gazeName = value;
    }
    for (const { joint, value } of joints) to[joint] = value;
    for (const side of ['left', 'right']) if (!(side in touch) && !step.back && ['forward', 'out', 'elbow'].some(k => `${side}Arm.${k}` in to)) touch[side] = 'none';
    let seconds = step.seconds;
    const walk = Math.hypot((to['body.x'] ?? this.v['body.x']) - this.v['body.x'], (to['body.z'] ?? this.v['body.z']) - this.v['body.z']);
    if (walk > 0.05) seconds = Math.max(seconds, walk / 0.75);
    this.active = { t: 0, seconds, hold: step.hold, to, touch, from: { ...this.v }, touchFrom: { left: { ...this.touch.left }, right: { ...this.touch.right } } };
  }

  advance(dt) {
    if (!this.active) { if (!this.queue.length) return; this.begin(this.queue.shift()); }
    const a = this.active; a.t += dt;
    const k = ease(clamp(a.t / a.seconds, 0, 1));
    for (const j in a.to) this.v[j] = a.from[j] + (a.to[j] - a.from[j]) * k;
    for (const side in a.touch) {
      const w = {}, goal = a.touch[side];
      for (const n of new Set([...Object.keys(a.touchFrom[side]), goal])) {
        const f = a.touchFrom[side][n] ?? 0, v = f + ((n === goal ? 1 : 0) - f) * k;
        if (n !== 'none' && v > 1e-3) w[n] = v;
      }
      this.touch[side] = w;
    }
    if (a.t >= a.seconds + a.hold) { this.active = null; if (this.queue.length) this.begin(this.queue.shift()); }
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
      case 'forehead': return [head(0.02, 1.652, 0.082), 0.65]; case 'top_of_head': return [head(0.025, 1.745, -0.03), 0.6];
      case 'back_of_head': return [head(0.06, 1.62, -0.155), 0.6]; case 'neck': return [head(0.06, 1.475, -0.02), 0.8];
      case 'heart': return [chest(-0.05, 1.29, 0.115), 0.55]; case 'stomach': return [chest(-0.01, 1.09, 0.12), 0.55];
      case 'hip': return [hips(0.185, 0.97, 0.03), 0.35]; case 'other_shoulder': return [chest(-0.16, 1.37, 0.05), 0.7];
      case 'other_elbow': return [chest(-0.1, s > 0 ? 1.19 : 1.14, s > 0 ? 0.17 : 0.13), 0.6];
      case 'other_hand': return [hips(0.0, 0.96, 0.165), 0.45]; case 'behind_back': return [hips(-0.02, 0.98, -0.19), 0.3];
      case 'knee': return [this.pos(`${S}Leg`).add(new V3(0, 0.05, 0.05).applyQuaternion(this.dHips)), 0.45];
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

  update(dt) {
    dt = Math.max(0, Math.min(dt, 0.1)); this.time += dt; const T = this.time;
    this.advance(dt);
    const v = this.v, B = this.bones;
    // Walking: the legs and arms swing whenever her spot on the floor is changing.
    const dx = v['body.x'] - this.last.x, dz = v['body.z'] - this.last.z, speed = Math.hypot(dx, dz) / Math.max(dt, 1e-4);
    this.last = { x: v['body.x'], z: v['body.z'] };
    this.gait += (clamp(speed / 0.7, 0, 1) - this.gait) * Math.min(1, dt * 8);
    this.gaitPhase += dt * 6.2 * (dz < 0 ? -1 : 1); if (this.gait < 0.01) this.gaitPhase = 0;
    const g = this.gait, ph = Math.sin(this.gaitPhase);
    const breath = Math.sin(T * 1.5), sway = Math.sin(T * 0.45);

    B.Hips.position.copy(this.rest.Hips.local);
    const dHips = chain(rot(Y, v['body.turn']), rot(X, v['body.pitch']));
    this.set('Hips', chain(dHips, rot(Z, sway * 0.5)));
    const share = 1 / SPINE.length;
    const torso = chain(rot(Y, (v['torso.twist'] + sway * 0.8) * share), rot(X, (v['torso.bend'] + breath * 0.5) * share), rot(Z, -(v['torso.lean'] + sway * 0.4) * share));
    for (const n of SPINE) this.set(n, torso);
    const hq = chain(rot(Y, (v['head.turn'] + this.saccade[0] * 0.15 - sway * 0.8) / 2), rot(X, (v['head.nod'] - breath * 0.4) / 2), rot(Z, -v['head.tilt'] / 2));
    this.set('Neck', hq); this.set('Head', hq);
    const lift = v['shoulders.shrug'] * 17 + breath * 0.5;
    // A raised arm lifts its shoulder too, which also keeps the sleeve from tearing.
    const swing = {}, raise = {};
    for (const side of ['left', 'right']) {
      const a = this.arm[side], k = `${side}Arm.`;
      swing[side] = chain(rot(X, -(v[k + 'forward'] - g * (side === 'left' ? ph : -ph) * 16)), rot(Z, a.s * v[k + 'out']), rot(Y, a.s * v[k + 'twist']));
      const up = deg(Math.acos(clamp(-DOWN.clone().applyQuaternion(swing[side]).y, -1, 1)));
      raise[side] = rot(Z, a.s * clamp((up - 45) * 0.33, 0, 38) * (1 - Object.values(this.touch[side]).reduce((x, y) => x + y, 0)));
      this.set(`${a.S}Shoulder`, chain(rot(Z, a.s * lift), raise[side]));
    }

    const support = [];
    for (const side of ['left', 'right']) {
      const l = this.leg[side], k = `${side}Leg.`, w = side === 'left' ? ph : -ph;
      const f = v[k + 'forward'] + g * w * 22, knee = v[k + 'knee'] + g * Math.max(0, Math.cos(this.gaitPhase) * (side === 'left' ? 1 : -1)) * 42;
      const q = chain(rot(X, -f), rot(Z, l.s * v[k + 'out']));
      const dUp = q.clone().multiply(l.up), dLow = chain(q, rot(X, knee), l.low);
      this.set(`${l.S}UpLeg`, dUp); this.set(`${l.S}Leg`, dUp.clone().invert().multiply(dLow));
      // Feet stay level with the floor when standing; the lying pose lets them follow the leg.
      const level = Math.abs(v['body.pitch']) > 45 ? chain(q, rot(X, knee)) : new Q4();
      this.set(`${l.S}Foot`, chain(dLow.clone().invert(), level, rot(X, v[k + 'foot'])));
      this.set(`${l.S}ToeBase`, rot(X, -Math.max(0, v[k + 'foot']) * 0.7));
    }
    this.root.updateMatrixWorld(true);
    this.dHips = this.delta('Hips'); this.dChest = this.delta('Spine2'); this.dHead = this.delta('Head');
    this.dShoulder = { left: this.delta('LeftShoulder'), right: this.delta('RightShoulder') };

    for (const side of ['left', 'right']) {
      const a = this.arm[side], k = `${side}Arm.`, S = a.S;
      const q = raise[side].clone().invert().multiply(swing[side]);
      let elbow = v[k + 'elbow'] + g * 10, palm = v[k + 'palm'];
      for (const [name, w] of Object.entries(this.touch[side])) {
        const t = this.target(side, name); if (!t) continue;
        const r = this.reach(side, t[0], t[1]);
        q.slerp(r.q, w); elbow += (r.elbow - elbow) * w;
        const roll = name === 'other_hand' || name === 'knee' ? 70 : name === 'hip' ? 40 : 0; palm += (roll - palm) * w;
      }
      const dUp = q.clone().multiply(a.up), foreQ = chain(q, rot(X, -elbow), rot(Y, -a.s * palm)), dFore = foreQ.clone().multiply(a.fore);
      this.set(`${S}Arm`, dUp); this.set(`${S}ForeArm`, dUp.clone().invert().multiply(dFore));
      this.set(`${S}Hand`, chain(dFore.clone().invert(), foreQ, rot(X, v[k + 'wave']), rot(Z, -a.s * v[k + 'wrist']), a.hand));
    }
    for (const [n, f] of Object.entries(this.fingers)) this.set(n, new Q4().setFromAxisAngle(f.axis, v[f.joint] * f.max * Math.PI / 180));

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
    if (Math.abs(v['body.pitch']) < 45 && sw > 1e-3) { off.x -= sx / sw * (1 - g); off.z -= (sz / sw - this.rest.LeftFoot.pos.z) * (1 - g); }
    off.applyQuaternion(this.parentInv ??= B.Hips.parent.getWorldQuaternion(new Q4()).invert());
    h.add(off.divideScalar(B.Hips.parent.getWorldScale(new V3()).x));
    this.face(dt);
  }

  face(dt) {
    const T = this.time, out = {};
    const goal = this.exprTarget === 'neutral' ? this.mood : this.exprTarget;
    for (const n of new Set([...Object.keys(this.expr), goal])) {
      const to = n === goal ? 1 : 0, w = (this.expr[n] ?? 0) + (to - (this.expr[n] ?? 0)) * Math.min(1, dt * 7);
      if (w < 0.004 && !to) delete this.expr[n]; else this.expr[n] = w;
    }
    for (const [n, w] of Object.entries(this.expr)) for (const [m, x] of Object.entries(EXPRESSIONS[n])) out[m] = (out[m] ?? 0) + x * w;
    for (const j in this.v) if (j.startsWith('face.')) { const m = j.slice(5); out[m] = Math.max(out[m] ?? 0, this.v[j]); }

    if (T > this.blinkAt) { this.blink = 1; this.blinkAt = T + 2 + Math.random() * 3.5; }
    this.blink = Math.max(0, this.blink - dt / 0.2);
    const lid = Math.sin(this.blink * Math.PI);
    this.eyesClosed += ((this.gazeName === 'closed' ? 1 : 0) - this.eyesClosed) * Math.min(1, dt * 10);
    for (const s of ['Left', 'Right']) out[`eyeBlink${s}`] = clamp(Math.max(out[`eyeBlink${s}`] ?? 0, 0.1 + lid * 0.9, this.eyesClosed), 0, 1);
    if (T > this.saccadeAt) { this.saccade = [(Math.random() - 0.5) * 7, (Math.random() - 0.5) * 4]; this.saccadeAt = T + 0.8 + Math.random() * 2.2; }

    // Looking at the viewer: turn the eyes back by however far the head has turned from the camera.
    let [yaw, pitch] = GAZE[this.gazeName];
    if (this.gazeName === 'viewer' && this.viewer) {
      const d = this.viewer.clone().sub(this.pos('Head').add(new V3(0, 0.09, 0))).applyQuaternion(this.dHead.clone().invert());
      yaw = clamp(deg(Math.atan2(d.x, Math.max(d.z, 0.05))), -34, 34); pitch = clamp(deg(Math.atan2(d.y, Math.hypot(d.x, d.z))), -26, 26);
    }
    const f = Math.min(1, dt * 16);
    this.gaze[0] += (yaw + this.saccade[0] * 0.5 - this.gaze[0]) * f; this.gaze[1] += (pitch + this.saccade[1] * 0.5 - this.gaze[1]) * f;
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
