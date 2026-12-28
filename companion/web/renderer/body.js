import { Vector3 as V3, Quaternion as Q4, Matrix4, MathUtils } from 'three';
import { JOINTS, HANDS, EXPRESSIONS, GAZE, LIBRARY, rest, isRecorded, recorded, unrecorded } from '../moves.js';
import { SCENES, TONE, STILL_HANDS } from '../scenes.js';
import { Clips, plain } from './clips.js';
import { runUp, route, clearFor } from './floor.js';
import { Acting } from './acting.js';
import { keepTime } from './rhythm.js';
import { Spring, glide, through, wander, smooth, turnBy } from './motion.js';
import { Hair } from './hair.js';
import { Lips } from './lips.js';
import { Reader } from '../lipsync.js';

// All rotations here are in the character's rest axes: X is her left, Y is up, Z is the way she faces.
// For a bone, local = parentRest⁻¹ · d · boneRest, so `d` can be written in those axes whatever the rig's own axes are.
const X = new V3(1, 0, 0), Y = new V3(0, 1, 0), Z = new V3(0, 0, 1), DOWN = new V3(0, -1, 0);
const rot = (axis, deg) => new Q4().setFromAxisAngle(axis, deg * Math.PI / 180);
const chain = (...qs) => qs.reduce((a, b) => a.multiply(b), new Q4());
const SPINE = ['Spine', 'Spine1', 'Spine2'];
const WRIST = 0.036; // a wrist's height above a flat palm
// What can touch the floor, and how thick it is there.
const LEGS_AND_TRUNK = [['LeftFoot'], ['RightFoot'], ['LeftToeBase', 0.008], ['RightToeBase', 0.008], ['LeftLeg', 0.055], ['RightLeg', 0.055], ['Hips', 0.11], ['Head', 0.1], ['Spine2', 0.12]];
const CONTACTS = [...LEGS_AND_TRUNK, ['LeftHand', WRIST], ['RightHand', WRIST], ['LeftForeArm', 0.045], ['RightForeArm', 0.045], ['LeftArm', 0.07], ['RightArm', 0.07]];
const HAND = 0.184; // wrist to fingertip, in metres
const FINGERS = { thumb: 'Thumb', index: 'Index', middle: 'Middle', ring: 'Ring', pinky: 'Pinky' };
const ease = t => t * t * t * (10 - 15 * t + 6 * t * t);
const SIDES = ['left', 'right'], ONE = new Q4(), CAP = { left: 'Left', right: 'Right' };
const part = (q, k) => new Q4().slerp(q, k), inv = q => q.clone().invert(); // `part` is a share of a rotation
const SOFA = { x: 0, z: -1.75, turn: 0, high: 0.44 }, CHAIR = 0.5; // where she stands to sit down, the way she faces and how high it is, and how high the recorded chair was
// Loose parts trail the parts that carry them and settle a moment later: [speed, settling].
const TRAIL = { 'head.turn': [30, 0.85], 'head.nod': [34, 0.8], 'head.tilt': [22, 0.85] };
for (const s of SIDES) { Object.assign(TRAIL, { [`${s}Arm.wrist`]: [24, 0.6], [`${s}Arm.wave`]: [30, 0.6], [`${s}Arm.palm`]: [26, 0.8] });
  ['thumb', 'index', 'middle', 'ring', 'pinky'].forEach((f, i) => { TRAIL[`${s}Hand.${f}`] = [30 - i * 3, 0.85]; }); }
const deg = MathUtils.radToDeg, clamp = MathUtils.clamp;

const clip = (name, pace = 1.2) => ({ clip: name, pace, seconds: 0.4, hold: 0, joints: [], poses: [] });

// The floor a move takes once she is down on it, [to her right, to her left, behind, ahead] in metres from where she begins, or null when she stays on her feet. Measured from the moves in LIBRARY.
export function sprawl(poses) {
  const box = [-0.45, 0.45, -0.35, 0.35], grow = (i, m) => { box[i] = i % 2 ? Math.max(box[i], m) : Math.min(box[i], m); }; let low = false;
  for (const v of poses) {
    const p = v['body.pitch'], r = v['body.roll'], a = v['leftLeg.forward'], b = v['rightLeg.forward'], down = () => { low = true; };
    if (Math.abs(p) > 40) { down(); if (Math.abs(p) > 130) { grow(2, -0.8); grow(3, 1); } else if (p > 0) grow(3, 1.5); else { grow(2, -1.55); grow(0, -0.6); grow(1, 0.6); } }
    if (Math.abs(r) > 40) { down(); if (r > 0) grow(1, 1.55); else grow(0, -1.55); }
    if (Math.min(a, b) > 100 && Math.max(v['leftLeg.knee'], v['rightLeg.knee']) < 75) { down(); grow(2, -0.9); } // sitting on the floor
    if (Math.max(a, b) > 60 && Math.min(a, b) < -20) { down(); grow(0, -0.7); grow(1, 0.7); grow(2, -1.05); grow(3, 1.05); } // splits, a lunge
    if (Math.min(v['leftLeg.out'], v['rightLeg.out']) > 50) { down(); grow(0, -1); grow(1, 1); }
    if (Math.min(v['leftLeg.knee'], v['rightLeg.knee']) > 75 && Math.max(a, b) < 30) { down(); grow(2, -0.6); } // kneeling
  }
  return low ? box : null;
}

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
    this.s = sp(['calm', 'soft', 'shift', 'sink', 'armSwing', 'turnRate', 'lookYaw', 'lookPitch', 'glanceYaw', 'glancePitch', 'talk', 'beatNod', 'beatTilt', 'beatTwist', 'leftBeat', 'rightBeat', 'leftStroke', 'rightStroke', 'clips', 'leftFree', 'rightFree', 'leftGrip', 'rightGrip', 'leftLift', 'rightLift', 'fingers', 'headYaw', 'headPitch']); this.s.leftFree.x = this.s.rightFree.x = 1;
    this.acting = null; this.seat = null; this.C = {}; this.listening = false; this.music = null; this.others = []; this.dancing = null; this.danceT = 0; this.beatPace = 1;
    this.s.calm.x = 1; this.frozen = false; this.effort = 0; this.breathAt = 0;
    this.stance = 0.7; this.stanceAt = 4; this.glance = [0, 0]; this.glanceAt = 3; this.beatAt = 0; this.beatGoal = { left: 0, right: 0 }; this.strokeGoal = 0; this.beatEnd = 0;
    this.feet = null; this.plant = 0; this.drift = { x: 0, z: 0 }; this.origin = null; this.contact = null; this.hair = Hair.of(root);
    this.touch = { left: {}, right: {} };
    this.expr = { neutral: 1 }; this.exprTarget = 'neutral'; this.gaze = [0, 0]; this.eyesClosed = 0; this.gazeName = 'viewer';
    this.queue = []; this.active = null; this.mood = 'neutral'; this.moodW = 1; this.moodEnds = 0; this.lookAge = 9; this.goal = 'neutral';
    this.natural = this.meshes.some(m => m.userData.natural); this.gain = this.natural ? () => 1 : gain; // a scanned or MetaHuman face: full-strength shapes, and a rest pose that needs nothing added
    this.blinkAt = 2; this.blink = 0; this.saccade = [0, 0]; this.saccadeAt = 1; this.reader = new Reader(); this.lips = new Lips(this.meshes, { gain: this.gain }); this.mouth = null; this.gait = 0; this.gaitPhase = 0;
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
      const p1 = palm.clone().addScaledVector(mid, -palm.dot(mid)).normalize(); Object.assign(this.arm[side], { mid, palm: p1, flat: new Q4().setFromRotationMatrix(new Matrix4().makeBasis(mid, p1.clone().negate(), new V3().crossVectors(mid, p1.clone().negate()))).invert() });
      for (const [f, F] of Object.entries(FINGERS)) for (const i of [1, 2, 3]) {
        const n = `${S}Hand${F}${i}`, d = dir(`${S}Hand${F}${Math.min(i, 2)}`, `${S}Hand${F}${Math.min(i, 2) + 1}`);
        const toward = f === 'thumb' ? p(`${S}HandPinky1`).clone().sub(p(n)).normalize().addScaledVector(palm, 0.6).normalize() : palm;
        this.fingers[n] = { joint: `${side}Hand.${f}`, axis: new V3().crossVectors(d, toward).normalize(), max: f === 'thumb' ? [22, 38, 55][i - 1] : [78, 95, 62][i - 1] };
      }
    }
    const h = p('Head');
    this.headLocal = (x, y, z) => new V3(x, y, z).sub(h);
    this.hipHeight = p('Hips').y; this.size = this.hipHeight / 0.923; this.ankle = p('LeftFoot').y;
    for (const side of SIDES) {
      const l = this.leg[side], S = l.S, hip = p(`${S}UpLeg`), knee = p(`${S}Leg`), foot = p(`${S}Foot`);
      l.U = hip.distanceTo(knee); l.L = knee.distanceTo(foot); l.hipX = hip.x; l.ball = Math.max(0.05, p(`${S}ToeBase`).z - foot.z);
    }
  }

  // Gives her the recordings of real people. Until then, and wherever a recording can't do what was asked, her movement is computed.
  learn(file) { this.acting = new Acting(new Clips(file)); for (const b of file.bones) this.C[b] = new Q4(); }

  // ---- playing moves ----
  play(move, { queue = false } = {}) {
    if (typeof move === 'string') move = this.acting && isRecorded(move) ? recorded(move) : LIBRARY[move];
    if (!move) return;
    if (!queue) this.interrupt();
    const missing = s => s.clip && LIBRARY[s.clip] && !this.acting?.can(s.clip); if (move.steps.some(missing)) move = { ...move, steps: move.steps.flatMap(s => missing(s) ? unrecorded(s) : [s]) };
    this.frozen = false;
    const used = new Set(), slots = new Set();
    move.steps.forEach(s => { s.joints.forEach(j => used.add(j.joint)); s.poses.forEach(q => slots.add(q.slot)); });
    for (const side of SIDES) if ([...used].some(j => j.startsWith(`${side}Reach.`))) slots.add(`${side}Touch`);
    for (let r = 0; r < move.repeat; r++) for (const s of move.steps) this.queue.push(s);
    if (move.after === 'rest') this.queue.push({ seconds: 0.8, hold: 0, back: { used, slots }, joints: [], poses: [] });
  }
  // Drops the current move. Whatever was moving keeps its momentum for a moment, so nothing jerks.
  interrupt(hold) {
    for (const j in this.carry) { this.carry[j].v += this.speed[j]; this.speed[j] = 0; }
    this.queue = []; this.active = null; this.dancing = null; if (!hold) this.acting?.drop();
  }
  stop() { this.interrupt(true); this.frozen = true; }
  // Dances until told to stop, or until the music does if there was any. A style is the name of a dance in LIBRARY; without one she picks to suit the music.
  danceTo(style) {
    if (!LIBRARY[style]?.dance) style = 'dance';
    this.play({ steps: [], repeat: 1, after: 'hold' }); this.dancing = { style, music: !!this.music }; this.danceOn();
  }
  danceOn() { const n = this.dancing.style; if (this.acting && isRecorded(n)) this.queue.push({ ...recorded(n).steps[0], forever: true }); else this.queue.push(...LIBRARY[n].steps); }
  stopDancing() { if (this.dancing) this.relax(); }
  relax(seconds = 0.9) {
    this.interrupt(); this.frozen = false; this.unwind();
    const place = ['body.x', 'body.z', 'body.turn'], down = this.base['leftLeg.knee'] > 60 || this.base['rightLeg.knee'] > 60 || this.tilt(this.base) > 30;
    // Out of a handstand her feet come down before the rest of her comes up.
    if (this.tilt(this.base) > 115 && Math.abs(this.base['body.roll']) < 40) { const s = Math.sign(this.base['body.pitch']); this.queue.push({ seconds: 0.7, hold: 0, joints: [['body.pitch', 138 * s], ...(s > 0 ? [['leftLeg.forward', 118], ['rightLeg.forward', 118], ['leftLeg.knee', 30], ['rightLeg.knee', 30], ['leftLeg.out', 1], ['rightLeg.out', 1]] : [])].map(([joint, value]) => ({ joint, value })), poses: [] }); }
    // Gets up first, then walks back.
    const up = { sit: 'sit_up', crouch: 'crouch_up' }[this.acting?.posture]; if (up) this.queue.push(clip(up));
    if (down) this.queue.push({ seconds: 1.2, hold: 0, joints: Object.keys(JOINTS).filter(j => /^(body\.pitch|body\.roll|torso|head|(left|right)(Leg|Arm))/.test(j) && !place.includes(j)).map(joint => ({ joint, value: rest(joint) })), poses: [{ slot: 'leftTouch', value: 'none' }, { slot: 'rightTouch', value: 'none' }] });
    this.queue.push({ seconds, hold: 0, joints: Object.keys(JOINTS).filter(j => !/Reach\./.test(j)).map(joint => ({ joint, value: rest(joint) })),
      poses: [{ slot: 'leftTouch', value: 'none' }, { slot: 'rightTouch', value: 'none' }, { slot: 'expression', value: 'neutral' }, { slot: 'gaze', value: 'viewer' }] });
  }
  get busy() { return !!(this.active || this.queue.length); }
  unwind() { for (const j of ['body.turn', 'body.pitch', 'body.roll']) { const a = this.base[j], b = turnBy(a); this.base[j] = b; if (j === 'body.turn') this.last.turn += b - a; } }
  // Whether she is turned over, or about to be.
  get tumbling() { const t = j => Math.abs(j ?? 0) > 20, to = s => s && (t(s['body.pitch']) || t(s['body.roll'])); return !!(this.drift.x || this.drift.z || this.tilt(this.base) > 20 || to(this.active?.to) || this.queue.some(s => !s.clip && to(this.goals(s)))); }
  // How far she is from upright, however many times she has turned over.
  tilt(v) { const r = Math.PI / 180; return deg(Math.acos(clamp(Math.cos(v['body.pitch'] * r) * Math.cos(v['body.roll'] * r), -1, 1))); }

  // Her present position in the words the command reader uses, so "higher" or "the other hand" can be understood.
  describe() {
    const parts = [];
    for (const j in this.base) { if (j.startsWith('face.') || /Reach\./.test(j) && !this.touch[j.startsWith('left') ? 'left' : 'right'].reach) continue; const x = this.base[j]; if (Math.abs(x - rest(j)) > (JOINTS[j][1] <= 1.5 ? 0.06 : 2)) parts.push(`${j} ${+x.toFixed(JOINTS[j][1] <= 1.5 ? 2 : 0)}`); }
    for (const side of SIDES) for (const n in this.touch[side]) if (n !== 'reach' && this.touch[side][n] > 0.5) parts.push(`${side}Touch ${n}`);
    const p = this.acting?.posture, how = this.dancing || SCENES[this.active?.scene]?.dance ? 'dancing' : p === 'sit' ? `sitting ${this.seat?.by ?? 'on the sofa'}` : p === 'crouch' ? 'crouching' : '';
    return parts.length ? (how ? `${how}, ` : '') + parts.join(', ') : how || 'standing normally, arms hanging';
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
    if (step.beat) return step.seconds; // a dance step takes as long as its beat
    const walk = Math.hypot(gap('body.x'), gap('body.z')), turn = gap('body.turn');
    return Math.max(step.seconds, walk > 0.05 ? 0.35 + walk / 0.7 : 0, turn > 20 ? 0.4 + turn / 170 : 0);
  }

  // Whether she is down on the floor, or on her way up from it, rather than on her feet or in a seat.
  get low() { return this.tilt(this.base) > 20 || !!sprawl([this.base]); }
  // Gets her back on her feet where she is.
  rise() { return { seconds: 1.2, hold: 0, rise: true, joints: Object.keys(JOINTS).filter(j => /^(body\.(pitch|roll)|torso|head|(left|right)(Leg|Arm))/.test(j)).map(joint => ({ joint, value: rest(joint) })), poses: [{ slot: 'leftTouch', value: 'none' }, { slot: 'rightTouch', value: 'none' }] }; }
  // Before she goes down on the floor: walks her to where there is room for it. Returns true when it has changed the queue.
  makeRoom(step) {
    if (step.placed || step.back || step.beat || step.rise || step.clip && SCENES[step.clip]?.whole) return false;
    const plan = [step]; for (const s of this.queue) { if (s.back || s.rise || s.placed || s.clip && SCENES[s.clip]?.whole) break; plan.push(s); }
    if (plan.some(s => s.joints.some(j => /^body\.[xz]$/.test(j.joint)))) return false;
    const v = { ...this.base }, poses = plan.map(s => ({ ...Object.assign(v, this.goals(s)) })), box = sprawl(poses); if (!box) return false;
    const low = this.low, b = this.base, at = { x: b['body.x'] + this.drift.x, z: b['body.z'] + this.drift.z, turn: b['body.turn'] };
    if (low) { // already down: a change of a limb stays where it is, turning over to lie another way starts from her feet
      const way = q => { const p = q['body.pitch'], r = q['body.roll']; return `${Math.abs(p) > 40 ? Math.sign(p) : 0},${Math.abs(r) > 40 ? Math.sign(r) : 0}`; }; if (poses.every(q => way(q) === way(b))) return false;
      this.queue.unshift(this.rise(), step); return true;
    }
    const to = clearFor(at, box, this.others) ?? at, turned = to.turn - at.turn, rest = plan.map(s => ({ ...s, placed: true, goals: null, joints: s.joints.map(j => j.joint === 'body.turn' ? { ...j, value: j.value + turned } : j) })), go = p => ({ seconds: 0.6, hold: 0, placed: true, joints: Object.entries(p).map(([k, value]) => ({ joint: `body.${k}`, value })), poses: [] });
    this.queue.splice(0, plan.length - 1); if (to === at || Math.hypot(to.x - at.x, to.z - at.z) < 0.02 && !turned) { this.queue.unshift(...rest); return true; }
    const way = route([at.x, at.z], [to.x, to.z]); this.queue.unshift(...(way.length ? way.map(([x, z], i) => go(i === way.length - 1 ? to : { x, z })) : [go(to)]), ...rest); return true;
  }

  // Walks over to the sofa, or to `seat` when it is set, turns round and sits.
  toSofa(step) {
    const to = this.seat ?? SOFA;
    this.unwind(); const b = this.base, dx = to.x - b['body.x'], dz = to.z - b['body.z'], go = (seconds, joints) => ({ seconds, hold: 0, joints: Object.entries(joints).map(([joint, value]) => ({ joint, value })), poses: [] }), out = [];
    let yaw = b['body.turn'];
    if (Math.hypot(dx, dz) > 0.35) { yaw += turnBy(deg(Math.atan2(dx, dz)) - yaw); out.push(go(0.5, { 'body.turn': yaw }), go(0.5, { 'body.x': to.x, 'body.z': to.z })); }
    else out.push(go(0.5, { 'body.x': to.x, 'body.z': to.z }));
    out.push(go(0.4, { 'body.turn': yaw + turnBy(to.turn - yaw) }), { ...step, clip: 'sit_down', pace: 1.3 * step.pace }); return out;
  }
  // Whether a step needs her on her feet.
  needsLegs(step) {
    if (step.beat) return true;
    if (step.clip) return SCENES[step.clip].whole && !step.clip.endsWith('_up');
    const to = this.goals(step); return !step.back && Object.keys(to).some(j => /Leg\.|^body\./.test(j) && Math.abs(to[j] - this.base[j]) > (JOINTS[j][1] <= 1.5 ? 0.05 : 4));
  }

  begin(step) {
    if (step.clip && SCENES[step.clip]?.whole && !step.clip.endsWith('_up') && this.low) { this.queue.unshift(this.rise(), step); return; } // up off the floor before walking, sitting or dancing
    const touch = {}, A = this.acting; let length = 0;
    if (A) {
      if (!step.under || A.scene?.name !== step.under) A.drop();
      if (step.clip === 'sit') { if (A.posture !== 'sit') { this.queue.unshift(...this.toSofa(step)); return; } step = { ...step, clip: null }; }
      else if (step.clip === 'crouch' && A.posture === 'crouch') step = { ...step, clip: null };
      if (A.posture !== 'stand' && this.needsLegs(step)) { this.queue.unshift(clip(A.posture === 'sit' ? 'sit_up' : 'crouch_up'), step); return; }
      if (this.makeRoom(step)) return;
      // Something that covers ground begins where there is room for it, and she walks back afterwards.
      const goes = SCENES[step.clip]?.goes; if (goes && !step.placed) {
        const b = this.base, at = { x: b['body.x'], z: b['body.z'], turn: b['body.turn'] }, to = runUp(at, goes, SCENES[step.clip].side, this.others), go = p => ({ seconds: 0.6, hold: 0, joints: Object.entries(p).map(([k, value]) => ({ joint: `body.${k}`, value })), poses: [] });
        // Round the furniture, turning on the first stretch.
        const walk = (a, b) => { const way = route([a.x, a.z], [b.x, b.z]); return way.length ? way.map(([x, z], i) => go(i === way.length - 1 ? b : { x, z, turn: b.turn })) : [go(b)]; };
        const yaw = to && to.turn * Math.PI / 180, end = to && { x: to.x + Math.cos(yaw) * goes[0] + Math.sin(yaw) * goes[1], z: to.z - Math.sin(yaw) * goes[0] + Math.cos(yaw) * goes[1] };
        this.queue.unshift(...(to ? [...walk(at, to), { ...step, placed: true }, ...walk(end, at)] : unrecorded(step))); return;
      }
      if (step.clip) length = A.perform(step.clip, step.pace, step.forever);
      else if (step.under && !A.scene) A.perform(step.under, 1, true);
      if (step.back && A.posture !== 'stand') step = { ...step, back: { slots: step.back.slots, used: new Set([...step.back.used].filter(j => !/^body\./.test(j))) }, goals: null };
    }
    if (step.first) this.unwind(); // each round of a dance starts from where the last one left her facing
    if (step.back && ['turn', 'pitch', 'roll'].some(k => step.back.used.has(`body.${k}`))) this.unwind();
    if ('body.x' in this.goals(step) || 'body.z' in this.goals(step)) this.origin = null;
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
    // A recording that has just taken her somewhere isn't counted in `base` yet.
    const g = this.path && new V3(this.path[0], 0, this.path[1]).applyQuaternion(rot(Y, this.v['body.turn'])), here = g ? { ...this.base, 'body.x': this.base['body.x'] + g.x, 'body.z': this.base['body.z'] + g.z } : this.base;
    const seconds = this.length(step, here), hold = Math.max(step.hold, 0) + Math.max(0, length - seconds), from = {}, v0 = {}, v1 = {};
    // Look one step ahead, so she flows through a pose that she isn't asked to hold.
    const next = !hold && this.queue[0], then = next && this.goals(next), nextSeconds = next && this.length(next, { ...this.base, ...to });
    for (const j in to) {
      from[j] = this.base[j]; v0[j] = this.speed[j];
      v1[j] = then && j in then && !j.startsWith('face.') && !(next.back && j === 'body.turn') ? through((to[j] - from[j]) / seconds, (then[j] - to[j]) / nextSeconds) : 0;
    }
    this.active = { t: 0, home: step.home, beat: step.beat, scene: step.clip ?? step.under, seconds, hold, to, touch, from, v0, v1, touchFrom: { left: { ...this.touch.left }, right: { ...this.touch.right } } };
  }

  advance(dt) {
    if (this.dancing?.music && !this.music) this.stopDancing();
    // Steps written to a beat run at the pace of the music: they are half a second to the beat.
    if (this.active?.beat) { const p = this.beatPace = this.music ? keepTime(this.music, this.danceT * 2, 0.5) : 1; dt *= p; this.danceT += dt; } else if (!this.queue[0]?.beat) this.danceT = 0;
    for (let left = dt, n = 0; n < 8; n++) {
      if (!this.active && !this.queue.length && this.dancing) this.danceOn();
      if (!this.active) { if (!this.queue.length) break; this.begin(this.queue.shift()); if (!this.active) continue; }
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

  // The mood the conversation puts her in. It shows on her face, gently, whenever nothing else decides her expression, colours how she talks, and fades by itself.
  feel(look, strength = 0.7, seconds = 25) { if (!Object.hasOwn(EXPRESSIONS, look)) return; this.mood = look; this.moodW = clamp(strength, 0, 1); this.moodEnds = this.time + seconds; }

  // Shapes the mouth along with text as it appears.
  say(text) { this.reader.add(text); }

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
      case 'floor': { const p = this.pos(`${S}Arm`); return [new V3(p.x, this.floorY + WRIST, p.z).add(new V3(0.03 * s, 0, 0).applyQuaternion(this.dChest).setY(0)), 0]; }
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
    const T = this.time, S = this.s, talking = !!this.mouthShape || this.reader.busy, made = 1 - S.clips.x; // `made`: how much of her is computed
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
      this.beatAt = T + 0.32 + Math.random() * 0.6; const b = 0.25 + 0.75 * made; S.beatNod.v += b * (20 + Math.random() * 45); S.beatTilt.v += b * (Math.random() - 0.5) * 60; S.beatTwist.v += b * (Math.random() - 0.5) * 40;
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
      S[`${side}Beat`].to(free && !this.busy ? this.beatGoal[side] * made : 0, 6.5, 0.9, dt); S[`${side}Stroke`].to(this.strokeGoal, side === 'left' ? 11 : 12.5, 0.65, dt);
    }
  }

  // ---- feet ----
  // Where a foot belongs when she stands at (x, z) facing `yaw`.
  home(side, x, z, yaw) {
    const l = this.leg[side], out = this.v[`${side}Leg.out`] * Math.PI / 180, r = this.spot?.[side], k = r ? this.s.clips.x : 0, mix = (a, b) => a + (b - a) * k, lx = mix(l.hipX + l.s * Math.sin(out) * (l.U + l.L), r?.x + l.s * Math.sin(out - 0.0175) * (l.U + l.L)), lz = mix(this.rest[`${l.S}Foot`].pos.z, r?.z), c = Math.cos(yaw * Math.PI / 180), s = Math.sin(yaw * Math.PI / 180);
    return { x: x + lx * c + lz * s, z: z - lx * s + lz * c, yaw: yaw + mix(l.s * 6, r?.yaw) + l.s * (clamp(this.v[`${side}Leg.out`] - 1, 0, 20) * 0.7) };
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
  // Bends a leg so that its foot lands on a spot, changing the pose it already has as little as possible. Returns how the shin ends up.
  bendTo(side, ankle, yaw = 0) {
    const l = this.leg[side], S = l.S, turn = rot(Y, yaw), hip = this.pos(`${S}UpLeg`), thigh = this.pos(`${S}Leg`).sub(hip).applyQuaternion(turn), shin = this.pos(`${S}Foot`).sub(this.pos(`${S}Leg`)).applyQuaternion(turn);
    const n = ankle.clone().sub(hip), d = clamp(n.length(), 0.2, (l.U + l.L) * 0.9995), was = thigh.clone().add(shin).normalize(); n.normalize();
    // The knee keeps pointing where it did. A straight leg bends the way her body faces.
    const pole = thigh.clone().addScaledVector(was, -thigh.dot(was)).addScaledVector(Z.clone().applyQuaternion(rot(Y, this.v['body.turn'] + yaw)), 0.012); pole.addScaledVector(n, -pole.dot(n)).normalize();
    const cos = clamp((l.U * l.U + d * d - l.L * l.L) / (2 * l.U * d), -1, 1), up = n.clone().multiplyScalar(cos).addScaledVector(pole, Math.sqrt(1 - cos * cos)), low = n.clone().multiplyScalar(d).addScaledVector(up, -l.U).normalize();
    const dThigh = chain(new Q4().setFromUnitVectors(thigh.normalize(), up), turn, this.delta(`${S}UpLeg`)), dShin = chain(new Q4().setFromUnitVectors(shin.normalize(), low), turn, this.delta(`${S}Leg`));
    this.set(`${S}UpLeg`, inv(this.dSpine).multiply(dThigh)); this.set(`${S}Leg`, inv(dThigh).multiply(dShin));
    return dShin;
  }

  // Puts her where she stands on the land: `up` metres above the flat floor her pose was worked out on.
  lift(up) { this.level = this.high = up; this.root.position.y = up; this.root.updateMatrixWorld(true); this.raised = true; }

  update(dt) {
    // A pose is worked out on a flat floor at 0. On hills and in the saddle horse.js moves the whole of her afterwards, which is undone here first.
    if (this.raised) { this.root.position.set(0, 0, 0); this.root.quaternion.identity(); this.bones.Hips.updateWorldMatrix(true, false); this.raised = false; }
    const eyes = this.viewer; if (this.high && eyes && eyes !== this.lowered) this.viewer = this.lowered = eyes.clone().setY(eyes.y - this.high); // where to look, also as on a flat floor
    dt = clamp(dt || 0, 0, 0.1); this.time += dt; const T = this.time, S = this.s; this.settle();
    this.advance(dt); this.idle(dt);
    const v = this.v, B = this.bones, calm = S.calm.x, still = 1 / Math.max(dt, 1e-4);
    const vx = (v['body.x'] - this.last.x) * still, vz = (v['body.z'] - this.last.z) * still, turning = (v['body.turn'] - this.last.turn) * still, speed = Math.hypot(vx, vz);
    this.last = { x: v['body.x'], z: v['body.z'], turn: v['body.turn'] };
    const rate = S.turnRate.to(clamp(turning, -500, 500), 14, 1, dt);

    // Her feet are planted while she stands, walks or turns. Poses that use the legs take over from that.
    let bent = 0; for (const s of SIDES) bent = Math.max(bent, Math.abs(v[`${s}Leg.forward`]), v[`${s}Leg.knee`], Math.abs(v[`${s}Leg.foot`]));
    const plant = this.plant = (1 - smooth(2, 28, bent)) * (1 - smooth(3, 10, this.tilt(v))) * (1 - smooth(0.002, 0.03, v['body.jump']));
    const W = this.watch(dt, plant, vx, vz), u = 1 - W, C = this.C; // W: how much of her body follows a recording
    // Walking with bent legs, where the feet aren't planted, falls back to a simple swing.
    this.gait += (clamp(speed / 0.7, 0, 1) * (1 - plant) - this.gait) * Math.min(1, dt * 8);
    this.gaitPhase += dt * 6.2 * (vz < 0 ? -1 : 1); if (this.gait < 0.01) this.gaitPhase = 0;
    const g = this.gait, ph = Math.sin(this.gaitPhase);

    const p = this.breathAt, breath = Math.sin(p + 0.4 * Math.sin(p)) * (0.75 + this.effort * 1.4) * (this.frozen ? 0.5 : 1) * (0.2 + 0.8 * u), w = (seed, pace) => wander(T * pace, seed) * calm * (0.12 + 0.88 * u), talk = S.talk.x * u;
    const F = this.feet, stepping = F && (F.left.go ? 'right' : F.right.go ? 'left' : null);
    const shift = S.shift.to(plant * (stepping ? (stepping === 'left' ? 0.55 : -0.55) : this.stance * calm * u + w(1, 0.23) * 0.12), stepping ? 8 : 2.4, 1, dt);
    // Arms swing against the legs.
    let stride = 0; if (F) { const a = v['body.turn'] * Math.PI / 180; stride = ((F.left.x - F.right.x) * Math.sin(a) + (F.left.z - F.right.z) * Math.cos(a)) * plant * u * clamp(speed * 3, 0, 1); }
    const arms = S.armSwing.to(clamp(stride, -0.5, 0.5), 11, 0.9, dt);

    // The rest of her answers a raised arm: the body leans and turns a little against it.
    const pull = k => clamp(v[`rightArm.${k}`], 0, 120) - clamp(v[`leftArm.${k}`], 0, 120), counterLean = pull('out') * 0.028, counterTwist = pull('forward') * 0.045;

    B.Hips.position.copy(this.rest.Hips.local);
    const over = this.tilt(v), roll = shift * 2.8, dHips = chain(rot(Y, v['body.turn']), rot(Z, -v['body.roll']), rot(X, v['body.pitch']));
    this.set('Hips', chain(dHips, rot(Y, -arms * 14 + shift * 2.5), rot(Z, roll + w(2, 0.4) * 0.3), W ? part(C.Hips, W) : ONE));
    const bend = v['torso.bend'] - w(3, 0.31) * 0.7 + talk * 1.2 + speed * 1.8 * u, lean = v['torso.lean'] + counterLean + roll * 0.75 + w(4, 0.27) * 0.6, twist = v['torso.twist'] + counterTwist + arms * 24 - shift * 2 + w(5, 0.21) * 1.2 + S.beatTwist.x + clamp(rate * 0.05, -12, 12);
    const spine = SPINE.map((n, i) => { const d = chain(rot(Y, twist / 3), rot(X, bend / 3 + [0.25, -0.15, -0.9][i] * breath), rot(Z, -(lean + roll * 0.55) / 3), W ? part(C[n], W) : ONE); this.set(n, d); return d; });

    // Eyes go first, the head follows. Looking at you turns the head part of the way too.
    let lookYaw = 0, lookPitch = 0;
    if (this.gazeName === 'viewer' && this.viewer && this.dChest && !this.frozen) {
      const d = this.viewer.clone().sub(this.pos('Head').add(new V3(0, 0.09, 0))).applyQuaternion(this.dChest.clone().invert());
      const yaw = deg(Math.atan2(d.x, d.z)), facing = 1 - smooth(70, 115, Math.abs(yaw)), free = (1 - smooth(4, 16, Math.abs(v['head.turn']) + Math.abs(v['head.nod']))) * facing;
      // A recorded head looks where that person looked, so the slow part of it is turned toward you. Nods and tilts stay.
      const look = 1 + ((this.acting?.scene?.look ?? 0.85) - 1) * W;
      lookYaw = (clamp(yaw * (0.55 + 0.25 * W), -42, 42) - S.headYaw.x * W) * free * look; lookPitch = (clamp(deg(Math.atan2(d.y, Math.hypot(d.x, d.z))) * (0.45 + 0.25 * W), -18, 18) - S.headPitch.x * W) * free * look;
    }
    S.lookYaw.to(lookYaw + S.glanceYaw.to(this.gazeName === 'viewer' ? this.glance[0] * 0.4 : 0, 6, 1, dt), 7, 0.95, dt); S.lookPitch.to(lookPitch + S.glancePitch.to(this.gazeName === 'viewer' ? this.glance[1] * 0.35 : 0, 6, 1, dt), 7, 0.95, dt);
    const upright = clamp(v['torso.bend'], -10, 10) * 0.5;
    const turn = v['head.turn'] + S.lookYaw.x + w(6, 0.5) * 1.6 + clamp(rate * 0.11, -28, 28) - (counterTwist + arms * 12) * 0.8 - S.beatTwist.x * 0.6;
    const nod = v['head.nod'] - S.lookPitch.x + breath * 0.55 + w(7, 0.43) * 1.1 + S.beatNod.x - upright - talk * 0.6, tilt = v['head.tilt'] - shift * 1.6 - counterLean * 0.6 + w(8, 0.33) * 1.5 + S.beatTilt.x;
    const neck = chain(rot(Y, turn * 0.42), rot(X, nod * 0.4), rot(Z, -tilt * 0.5), W ? part(C.Neck, W) : ONE); this.set('Neck', neck); this.set('Head', chain(rot(Y, turn * 0.58), rot(X, nod * 0.6 + (this.natural ? CHIN * (1 - smooth(20, 60, over)) : 0)), rot(Z, -tilt * 0.5), W ? part(C.Head, W) : ONE));
    if (this.natural && Math.abs(v['head.tilt']) < 4 && over < 30) this.steady(Math.max(0.75, this.speaking ?? 0)); // recorded talkers tip their heads further than suits a close-up

    const lift = breath * 0.8, armW = { left: 0, right: 0 }; for (const side of SIDES) armW[side] = S.clips.x * S[`${side}Free`].x * (1 - smooth(20, 60, over));
    // A raised arm lifts its shoulder too, which also keeps the sleeve from tearing.
    const swing = {}, raise = {};
    for (const side of SIDES) {
      const a = this.arm[side], k = `${side}Arm.`, o = a.s, beat = S[`${side}Beat`].x, stroke = S[`${side}Stroke`].x * beat, n = o > 0 ? 10 : 20;
      swing[side] = chain(rot(X, -(v[k + 'forward'] + beat * 13 + stroke * 4 - o * arms * 62 - g * o * ph * 16 + w(n, 0.37) * 1.1)), rot(Z, o * (v[k + 'out'] + beat * 3 + clamp(Math.abs(rate) * 0.035, 0, 11) + w(n + 1, 0.29) * 0.9)), rot(Y, o * (v[k + 'twist'] + beat * 6 + stroke * 5 + w(n + 2, 0.33) * 2)));
      const up = deg(Math.acos(clamp(-DOWN.clone().applyQuaternion(swing[side]).y, -1, 1)));
      raise[side] = rot(Z, o * clamp((up - 45) * 0.33, 0, 38) * (1 - Object.values(this.touch[side]).reduce((x, y) => x + y, 0)));
      // The rig hangs the shoulders from the neck. Taking the neck back out keeps them with the chest when she turns her head.
      const own = chain(rot(Z, o * (lift + beat * 1.5) - roll * 0.5), raise[side]), aw = armW[side]; if (aw) own.slerp(this.shoulder[side], aw);
      const back = inv(neck); this.set(`${a.S}Shoulder`, chain(back, rot(Z, o * v['shoulders.shrug'] * 17), own)); this.shift(`${a.S}Shoulder`, aw ? chain(back, part(this.shoulderNeck[side], aw)) : back);
    }

    const support = [];
    for (const side of SIDES) {
      const l = this.leg[side], k = `${side}Leg.`, x = side === 'left' ? ph : -ph;
      const f = v[k + 'forward'] + g * x * 22, knee = v[k + 'knee'] + g * Math.max(0, Math.cos(this.gaitPhase) * (side === 'left' ? 1 : -1)) * 42;
      const q = chain(rot(X, -f), rot(Z, l.s * v[k + 'out']));
      const dUp = q.clone().multiply(l.up), dLow = chain(q, rot(X, knee), l.low);
      // The rig hangs the legs from the lower spine, so a recorded leg is written against the recorded spine.
      const thigh = dUp.clone(), knees = dUp.clone().invert().multiply(dLow), base = W ? chain(inv(spine[0]), this.legSpine) : ONE;
      if (W) { thigh.slerp(chain(base, C[`${l.S}UpLeg`]), W); knees.slerp(C[`${l.S}Leg`], W); } this.shift(`${l.S}UpLeg`, part(base, W));
      this.set(`${l.S}UpLeg`, thigh); this.set(`${l.S}Leg`, knees);
      // Feet stay level with the floor when standing; lying down or kneeling lets them follow the leg.
      const level = new Q4().slerp(chain(q, rot(X, knee)), Math.max(smooth(30, 60, over), smooth(45, 85, knee - f)));
      const foot = chain(dLow.clone().invert(), level, rot(X, v[k + 'foot'])), toe = rot(X, -Math.max(0, v[k + 'foot']) * 0.7); if (W) { foot.slerp(C[`${l.S}Foot`], W); toe.slerp(C[`${l.S}ToeBase`], W); }
      this.set(`${l.S}Foot`, foot); this.set(`${l.S}ToeBase`, toe);
    }
    this.root.updateMatrixWorld(true);
    this.dHips = this.delta('Hips'); this.dChest = this.delta('Spine2'); this.dHead = this.delta('Head'); this.dSpine = this.delta('Spine');
    // The floor as her legs and trunk find it, for a hand that is told to rest on it.
    this.floorY = Infinity; for (const [n, r] of LEGS_AND_TRUNK) this.floorY = Math.min(this.floorY, this.pos(n).y - (r ?? this.ankle));
    this.dShoulder = { left: this.delta('LeftShoulder'), right: this.delta('RightShoulder') };

    for (const side of SIDES) {
      const a = this.arm[side], k = `${side}Arm.`, s = a.S, beat = S[`${side}Beat`].x, stroke = S[`${side}Stroke`].x * beat, n = a.s > 0 ? 30 : 40;
      const q = raise[side].clone().invert().multiply(swing[side]);
      let elbow = v[k + 'elbow'] + g * 10 + Math.abs(arms) * 30 + beat * 62 + stroke * 11 + w(n, 0.41) * 1.8, palm = v[k + 'palm'] - beat * 62 + w(n + 1, 0.27) * 3;
      // Between two spots the hand travels through the air from one to the other, round the outside of her body.
      const spots = Object.entries(this.touch[side]).map(([name, x]) => ({ name, x, t: this.target(side, name) })).filter(o => o.t), all = spots.reduce((n, o) => n + o.x, 0);
      if (all) {
        const point = new V3(); let hand = 0, roll = 0;
        for (const { name, x, t } of spots) { const k = x / all; point.addScaledVector(t[0], k); hand += t[1] * k; roll += k * (name === 'floor' ? 85 : name === 'other_hand' || name === 'knee' ? 70 : name === 'hip' ? 40 : name === 'reach' ? v[`${side}Arm.palm`] : 0); }
        if (spots.length > 1) point.add(new V3(a.s * 0.8, 0, 0.6).applyQuaternion(this.dChest).multiplyScalar((spots[0].x / all) * (spots[1].x / all) * spots[0].t[0].distanceTo(spots[1].t[0]) * 1.4));
        const r = this.reach(side, point, hand), x = Math.min(1, all); q.slerp(r.q, x); elbow += (r.elbow - elbow) * x; palm += (roll - palm) * x;
      }
      const dUp = q.clone().multiply(a.up), foreQ = chain(q, rot(X, -elbow), rot(Y, -a.s * palm)), dFore = foreQ.clone().multiply(a.fore);
      const fore = dUp.clone().invert().multiply(dFore), aw = armW[side], hand = chain(dFore.clone().invert(), foreQ, rot(X, v[k + 'wave'] + w(n + 2, 0.36) * 2), rot(Z, -a.s * (v[k + 'wrist'] - stroke * 8 + w(n + 3, 0.31) * 3)), a.hand);
      if (aw) { dUp.slerp(C[`${s}Arm`], aw); fore.slerp(C[`${s}ForeArm`], aw); hand.slerp(C[`${s}Hand`], aw); } this.set(`${s}Arm`, dUp); this.set(`${s}ForeArm`, fore); this.set(`${s}Hand`, hand);
    }
    for (const [n, f] of Object.entries(this.fingers)) {
      const side = f.joint.startsWith('left') ? 'left' : 'right', loose = Math.abs(v[f.joint] - rest(f.joint)) < 0.05 ? 1 : 0.2, i = f.seed ??= 50 + 3 * Object.keys(FINGERS).findIndex(x => f.joint.endsWith(x)) + (side === 'left' ? 20 : 0);
      // Each finger drifts on its own. Where a recording has no finger movement, the relaxed hand above takes its place.
      const play = wander(T * 0.38, i) * calm * loose, d = new Q4().setFromAxisAngle(f.axis, Math.max(0, v[f.joint] * (1 - S[`${side}Beat`].x * 0.5) + play * 0.07) * f.max * Math.PI / 180), k = armW[side] * S[`${side}Grip`].x * S.fingers.x;
      if (k > 0.001) d.slerp(C[n].clone().multiply(rot(f.axis, play * 0.035 * f.max)), k); this.set(n, d);
    }

    // Rest the lowest part of the body on the floor, and keep the weight over the supporting feet.
    this.root.updateMatrixWorld(true);
    let low = Infinity;
    const probe = (n, r) => { const p = this.pos(n); low = Math.min(low, p.y - r); return p; };
    for (const S of ['Left', 'Right']) {
      const p = probe(`${S}Foot`, this.ankle); probe(`${S}ToeBase`, 0.008); probe(`${S}Leg`, 0.055); support.push(p);
      probe(`${S}Arm`, 0.07); probe(`${S}ForeArm`, 0.045); probe(`${S}Hand`, WRIST); probe(`${S}HandMiddle3`, 0.03 - (this.press?.[S] ?? 0) * 0.25);
    }
    probe('Hips', 0.11); probe('Head', 0.1); probe('Spine2', 0.12);
    let sx = 0, sz = 0, sw = 0;
    for (const p of support) { const w = Math.exp(-(p.y - this.ankle - low) / 0.05); sx += p.x * w; sz += p.z * w; sw += w; }
    // The recordings are of someone whose hips are 0.923 m up. A taller or shorter character moves in proportion.
    const h = B.Hips.position, hips = this.acting?.main.pose.hips.map(k => k * this.size), off = new V3(v['body.x'], -low + v['body.jump'], v['body.z']), slid = new V3();
    if (W) { off.y += (hips[1] - this.rest.Hips.pos.y + v['body.jump'] - off.y) * W; off.add(new V3(hips[0] + (this.path?.[0] ?? 0), 0, hips[2] + (this.path?.[1] ?? 0)).applyQuaternion(rot(Y, v['body.turn'])).multiplyScalar(W)); }
    const centred = 1 - smooth(20, 50, over); if (centred && sw > 1e-3) { off.x -= sx / sw * (1 - g) * (1 - plant) * centred; off.z -= (sz / sw - this.rest.LeftFoot.pos.z) * (1 - g) * (1 - plant) * centred; }
    this.flatten(low, this.path ? deg(Y.angleTo(Y.clone().applyQuaternion(this.C.Hips))) * W : over); this.pivot(off, low, smooth(12, 35, over) * (1 - smooth(0.01, 0.05, v['body.jump']))); off.x += this.drift.x; off.z += this.drift.z;
    if (plant > 0) { // hips slide over the standing leg, and go back as she bends forward
      const slide = new V3(shift * 0.034 - v['torso.lean'] / 40 * 0.05, 0, -v['torso.bend'] / 90 * 0.17 + w(9, 0.3) * 0.004).applyQuaternion(rot(Y, v['body.turn'])).multiplyScalar(plant); off.add(slide); slid.copy(slide);
    }
    this.parentInv ??= B.Hips.parent.getWorldQuaternion(new Q4()).invert(); this.parentScale ??= B.Hips.parent.getWorldScale(new V3()).x;
    h.add(off.clone().applyQuaternion(this.parentInv).divideScalar(this.parentScale));
    this.stand(dt, plant, vx, vz, turning, slid);
    if (W) this.sink(W);
    this.face(dt);
    if (this.hair) { this.root.updateMatrixWorld(true); this.hair.update(dt, this.pos('Head'), this.dHead, this.rest.Head.pos); }
  }

  // A hand that carries weight lies flat on the floor, fingers pointing where the arm lets them.
  flatten(low, tilt) {
    this.press ??= {};
    for (const side of SIDES) {
      const a = this.arm[side], S = a.S, wrist = this.pos(`${S}Hand`), fore = this.delta(`${S}ForeArm`), steep = Math.abs(wrist.clone().sub(this.pos(`${S}ForeArm`)).normalize().y);
      const k = this.press[S] = smooth(0.2, 0.06, wrist.y - low) * smooth(25, 50, tilt) * smooth(0.35, 0.6, steep); if (k < 0.01) continue;
      // Without the wrist's own bend, the fingers go on along the arm; bent back they point the way the back of the hand faces.
      const straight = fore.clone().multiply(a.fore.clone().invert()).multiply(a.hand), v = this.touch[side].floor > 0.5 ? new V3(0, 1, 0).applyQuaternion(this.dChest).add(new V3(0, 0, -1).applyQuaternion(this.dChest)) : a.mid.clone().sub(a.palm).applyQuaternion(straight);
      v.y = 0; if (v.length() < 0.05) continue; v.normalize();
      const now = this.delta(`${S}Hand`).slerp(new Q4().setFromRotationMatrix(new Matrix4().makeBasis(v, Y, new V3().crossVectors(v, Y))).multiply(a.flat), k); this.set(`${S}Hand`, inv(fore).multiply(now));
      for (const [n, f] of Object.entries(this.fingers)) if (f.joint.startsWith(side)) this.bones[n].quaternion.slerp(this.fingerFlat(n), k);
    }
  }
  fingerFlat(n) { const r = this.rest[n]; return r.parentInv.clone().multiply(r.q); }

  // Tipped over, she turns about whatever is touching the floor: the point that carries her stays where it is and the rest of her moves.
  pivot(off, low, k) {
    const at = {}, was = this.contact; let dx = 0, dz = 0, sum = 0;
    for (const [n] of CONTACTS) { const p = this.pos(n); at[n] = [p.x + off.x - this.v['body.x'], p.y - low, p.z + off.z - this.v['body.z']]; }
    if (was && k) for (const [n, r] of CONTACTS) { const w = Math.exp(-Math.max(0, at[n][1] - (r ?? this.ankle)) / 0.018); dx += w * (at[n][0] - was[n][0]); dz += w * (at[n][2] - was[n][2]); sum += w; }
    if (sum > 1e-4) { this.drift.x -= dx / sum * k; this.drift.z -= dz / sum * k; } this.contact = at;
  }
  // Back on her feet, she stands where the move took her, and walks home once she has nothing else to do.
  settle() {
    const d = this.drift; if (this.plant > 0.6 && (d.x || d.z)) {
      if (Math.hypot(d.x, d.z) > 0.05) { const to = this.active?.to ?? {}; this.origin ??= { x: to['body.x'] ?? this.base['body.x'], z: to['body.z'] ?? this.base['body.z'] }; }
      for (const k of ['x', 'z']) { const j = `body.${k}`, a = this.active; this.base[j] += d[k]; this.last[k] += d[k]; this.v[j] += d[k]; if (a && j in a.to) { a.from[j] += d[k]; } d[k] = 0; }
    }
    if (this.origin && !this.busy && !this.frozen && this.plant > 0.95 && this.tilt(this.base) < 1) { const o = this.origin; this.origin = null; this.queue.push({ seconds: 1, hold: 0, home: true, joints: [{ joint: 'body.x', value: o.x }, { joint: 'body.z', value: o.z }], poses: [] }); }
  }

  // Puts the feet on their planted spots and lowers the hips as far as the legs need.
  stand(dt, plant, vx, vz, rate, slid) {
    const B = this.bones; B.Hips.updateMatrixWorld(true);
    const now = side => { const p = this.pos(`${this.leg[side].S}Foot`); return { x: p.x, z: p.z, y: p.y }; }, W = this.s.clips.x * plant, yawOf = side => { const f = Z.clone().applyQuaternion(this.delta(`${this.leg[side].S}Foot`)); return deg(Math.atan2(f.x, f.z)); };
    // Where the recorded person has their feet, as seen from their own middle.
    if (W > 0.5) { const back = rot(Y, -this.v['body.turn']); this.spot = {}; for (const side of SIDES) { const p = now(side), q = new V3(p.x - this.v['body.x'] - slid.x, 0, p.z - this.v['body.z'] - slid.z).applyQuaternion(back); this.spot[side] = { x: q.x, z: q.z, yaw: turnBy(yawOf(side) - this.v['body.turn']) }; } }
    // In a dance, a walk or a chair the feet go where the recording puts them.
    const loose = this.acting ? smooth(0.02, 0.9, this.acting.free) : 0; plant *= 1 - loose;
    if (!this.feet || plant < 0.02) { this.feet = { lastStep: 'right' }; for (const side of SIDES) this.feet[side] = { ...now(side), yaw: W > 0.5 ? yawOf(side) : this.v['body.turn'], lift: 0, tip: 0, go: null }; if (plant <= 0) { this.s.sink.x = this.s.sink.v = 0; return; } }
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
      const l = this.leg[side], f = this.feet[side], was = this.delta(`${l.S}Foot`), toe = this.bones[`${l.S}ToeBase`].quaternion.clone();
      const dShin = this.bendTo(side, goal[side].a, turnBy(f.yaw - yawOf(side)) * 0.5 * plant);
      const flat = rot(Y, this.v['body.turn']).multiply(rot(X, this.v[`${side}Leg.foot`])), foot = chain(rot(Y, f.yaw), rot(X, f.pitch)); foot.slerp(this.acting ? was : flat, 1 - plant);
      this.set(`${l.S}Foot`, dShin.clone().invert().multiply(foot)); this.set(`${l.S}ToeBase`, rot(X, -Math.max(0, f.pitch * plant + this.v[`${side}Leg.foot`] * 0.7 * (1 - plant)))); if (loose) this.bones[`${l.S}ToeBase`].quaternion.slerp(toe, 1 - plant);
    }
  }

  // Moves a bone's joint by turning its place in its parent.
  shift(name, q) { const r = this.rest[name]; this.bones[name].position.copy(r.local).applyQuaternion(inv(r.parentInv)).applyQuaternion(q).applyQuaternion(r.parentInv); }

  // Lets the recordings move on by a frame and works out how much of her follows them. A hand that has been told what to do leaves its recording.
  watch(dt, plant, vx, vz) {
    const A = this.acting, S = this.s, v = this.v; if (!A) return 0;
    const yaw = v['body.turn'] * Math.PI / 180, mood = this.exprTarget === 'neutral' ? this.mood : this.exprTarget;
    A.update(dt, { talking: S.talk.x > 0.3, listening: this.listening, tone: TONE[mood] ?? 'calm', ahead: vx * Math.sin(yaw) + vz * Math.cos(yaw), moving: Math.hypot(vx, vz), still: this.frozen, music: this.active?.beat ? { bpm: 120 * this.beatPace, beat: this.danceT * 2 } : this.music, held: this.busy || S.leftFree.x < 0.5 || S.rightFree.x < 0.5 });
    // Once a recording that took her somewhere is over, or broken off, she stays where it left her.
    const path = A.main.path; if (this.path && !path) { const g = new V3(this.path[0], 0, this.path[1]).applyQuaternion(rot(Y, v['body.turn'])); this.drift.x += g.x; this.drift.z += g.z; } this.path = path;
    const m = A.main.pose.turns, o = A.over.pose.turns, C = this.C, to = this.active?.to ?? {}, touch = this.active?.touch ?? {};
    for (const b in m) C[b].fromArray(m[b]);
    this.legSpine = C.Spine.clone(); this.shoulder = {}; this.shoulderNeck = {};
    for (const side of SIDES) {
      const P = CAP[side], used = re => Object.keys(this.base).some(j => re.test(j) && j.startsWith(side) && Math.max(Math.abs(this.base[j] - rest(j)), Math.abs((to[j] ?? rest(j)) - rest(j))) > (JOINTS[j][1] <= 1.5 ? 0.06 : 5));
      const busy = used(/Arm\./) || (touch[side] ?? 'none') !== 'none' || Object.values(this.touch[side]).some(x => x > 0.3);
      S[`${side}Free`].to(busy ? 0 : 1, 7, 1, dt); S[`${side}Grip`].to(used(/Hand\./) ? 0 : 1, 9, 1, dt);
      this.shoulderNeck[side] = C.Neck.clone(); this.shoulder[side] = chain(C.Neck, C[`${P}Shoulder`]);
      if (A.overW > 0.01) { // sitting: her arms leave her lap for each gesture and come back to it
        const get = b => new Q4().fromArray(o[P + b]), upper = get('Arm'), fore = get('ForeArm'), on = new Q4().fromArray(o.Neck), sh = chain(on, get('Shoulder')), r = n => this.rest[P + n].pos;
        const elbow = r('ForeArm').clone().sub(r('Arm')).applyQuaternion(upper).applyQuaternion(sh), hand = r('Hand').clone().sub(r('ForeArm')).applyQuaternion(fore).applyQuaternion(upper).applyQuaternion(sh);
        const k = S[`${side}Lift`].to(A.overW * smooth(-0.44, -0.33, elbow.y + hand.y), 7, 1, dt);
        for (const b in o) if (b.startsWith(P) && /Arm|Hand/.test(b)) C[b].slerp(new Q4().fromArray(o[b]), k);
        this.shoulder[side].slerp(sh, k); this.shoulderNeck[side].slerp(on, k);
      } else S[`${side}Lift`].x = 0;
    }
    if (A.overW > 0.01) for (const [b, k] of [['Neck', 1], ['Head', 1], ['Spine1', 0.5], ['Spine2', 0.5]]) C[b].slerp(new Q4().fromArray(o[b]), A.overW * k);
    const f = Z.clone().applyQuaternion(C.Head).applyQuaternion(C.Neck); S.headYaw.to(deg(Math.atan2(f.x, f.z)), 3, 1, dt); S.headPitch.to(deg(Math.asin(clamp(f.y, -1, 1))), 3, 1, dt);
    S.fingers.to(STILL_HANDS.includes(plain((A.overW > 0.5 ? A.over : A.main).current.name)) ? 0 : 1, 4, 1, dt);
    return S.clips.to(1, 6, 1, dt) * plant;
  }

  // Keeps her head from tipping far to one side: past 5 degrees each further one counts for less, up to 11.
  steady(much) {
    this.bones.Hips.updateMatrixWorld(true); const head = this.delta('Head'), f = Z.clone().applyQuaternion(head), side = Y.clone().cross(f); if (side.length() < 0.3) return;
    const lean = Math.asin(clamp(Y.clone().applyQuaternion(head).dot(side.normalize()), -1, 1)) * 180 / Math.PI, far = Math.abs(lean); if (far <= 5) return;
    const turn = new Q4().setFromAxisAngle(f, Math.sign(lean) * (far - 5 - 6 * Math.tanh((far - 5) / 6)) * much * Math.PI / 180);
    this.set('Head', chain(inv(this.delta('Neck')), turn, head));
  }

  // The sofa is lower than the chair in the recording: lowers her and bends her legs to match.
  sink(W) {
    const down = (CHAIR - (this.seat ?? SOFA).high) * smooth(0.15, 0.42, -this.acting.main.pose.hips[2]) * W; if (Math.abs(down) < 0.001) return;
    const B = this.bones; B.Hips.updateMatrixWorld(true);
    const legs = SIDES.map(side => { const S = CAP[side]; return { side, S, a: this.pos(`${S}Foot`), foot: this.delta(`${S}Foot`) }; });
    B.Hips.position.add(new V3(0, -down, 0).applyQuaternion(this.parentInv).divideScalar(this.parentScale)); B.Hips.updateMatrixWorld(true);
    for (const l of legs) this.set(`${l.S}Foot`, inv(this.bendTo(l.side, l.a)).multiply(l.foot));
  }

  face(dt) {
    const T = this.time, out = {};
    const scene = this.acting?.scene, goal = this.exprTarget !== 'neutral' ? this.exprTarget : this.acting?.face ?? this.mood;
    if (this.mood !== 'neutral' && T > this.moodEnds) { this.moodW -= dt * 0.12; if (this.moodW < 0.2) { this.mood = 'neutral'; this.moodW = 1; } }
    // A look arrives a little too strong and settles, and people often blink as their face changes.
    this.lookAge += dt; if (goal !== this.goal) { this.goal = goal; this.lookAge = 0; if (!this.frozen && Math.random() < 0.6) this.blinkAt = Math.min(this.blinkAt, T + 0.05); }
    const own = goal === this.mood && this.exprTarget === 'neutral' && !this.acting?.face, settled = goal === 'neutral' || this.frozen ? 1 : 0.88 + 0.24 * Math.exp(-this.lookAge * 0.8);
    for (const n of new Set([...Object.keys(this.expr), goal])) {
      const to = n === goal ? (own ? this.moodW : 1) * settled : 0, w = (this.expr[n] ?? 0) + (to - (this.expr[n] ?? 0)) * Math.min(1, dt * (own ? 3.5 : 7));
      if (w < 0.004 && !to) delete this.expr[n]; else this.expr[n] = w;
    }
    for (const [n, w] of Object.entries(this.expr)) for (const [m, x] of Object.entries((this.natural && NATURAL[n]) || EXPRESSIONS[n])) out[m] = (out[m] ?? 0) + x * w;
    out.browInnerUp = (out.browInnerUp ?? 0) + (this.browNow = (this.browNow ?? 0) + ((this.brow ? this.natural ? 0.1 : 0.28 : 0) - (this.browNow ?? 0)) * Math.min(1, dt * 9));
    // Full-strength smiles are too wide for ordinary talk, so they are halved while she speaks and for a moment after. A laugh keeps its own.
    if (this.natural) {
      this.chatty = clamp((this.chatty ?? 0) + (this.speaking > 0.5 ? dt * 8 : -dt * 0.6), 0, 1); const less = 1 - 0.5 * this.chatty * (goal === 'laugh' ? 0 : 1);
      for (const m in out) if (/^(mouthSmile|cheekSquint|eyeSquint|browInnerUp)/.test(m)) out[m] *= less;
      for (const s of ['Left', 'Right']) out[`eyeWide${s}`] = Math.max(out[`eyeWide${s}`] ?? 0, OPEN);
    }
    // A laugh shakes her jaw and cheeks, and a face at rest is never quite still.
    this.laughing = (this.laughing ?? 0) + ((scene?.shake && goal === 'laugh' ? scene.shake : 0) - (this.laughing ?? 0)) * Math.min(1, dt * 6);
    if (this.laughing > 0.01) { const ha = Math.max(0, Math.sin(T * 27 + 2 * Math.sin(T * 3.1))) * (0.65 + 0.35 * wander(T * 0.9, 71)) * this.laughing; out.jawOpen = (out.jawOpen ?? 0) + 0.16 * ha; for (const s of ['Left', 'Right']) out[`cheekSquint${s}`] = (out[`cheekSquint${s}`] ?? 0) + 0.2 * ha; }
    if (!this.frozen) { const live = 0.5 + 0.5 * this.s.talk.x, add = (n, x) => { out[n] = Math.max(0, (out[n] ?? 0) + x * live); }; add('browInnerUp', 0.09 * wander(T * 0.31, 60)); for (const [i, s] of [[0, 'Left'], [1, 'Right']]) { add(`browOuterUp${s}`, 0.1 * wander(T * 0.27, 61 + i)); add(`mouthSmile${s}`, 0.05 * wander(T * 0.23, 63 + i)); add(`eyeSquint${s}`, 0.08 * wander(T * 0.29, 65 + i)); } }
    for (const j in this.v) if (j.startsWith('face.')) { const m = j.slice(5); out[m] = Math.max(out[m] ?? 0, this.v[j]); }

    if (T > this.blinkAt) { this.blink = 1; this.blinkAt = T + 2 + Math.random() * 3.5; }
    this.blink = Math.max(0, this.blink - dt / 0.2);
    const lid = Math.sin(this.blink * Math.PI);
    this.eyesClosed += ((this.gazeName === 'closed' ? 1 : 0) - this.eyesClosed) * Math.min(1, dt * 10);
    for (const s of ['Left', 'Right']) out[`eyeBlink${s}`] = clamp(Math.max(out[`eyeBlink${s}`] ?? 0, (this.natural ? 0 : 0.1) + lid * (this.natural ? 1 : 0.9), this.eyesClosed), 0, 1);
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

    // While she speaks, `mouthShape` is where her mouth should be, set every frame by voice.js; without sound, the text itself drives it.
    if (this.mouthShape) this.reader.clear();
    const speech = this.mouthShape ?? this.reader.step(dt), was = this.mouth ?? speech, quick = Math.min(1, dt * 45);
    if (speech) { this.mouth = {}; for (const k in speech) this.mouth[k] = was[k] + (speech[k] - was[k]) * quick; }
    this.speaking = (this.speaking ?? 0) + ((speech ? 1 : 0) - (this.speaking ?? 0)) * Math.min(1, dt * (speech ? 20 : 8));
    const much = this.speaking > 0.01 ? this.speaking : 0; if (!much) this.mouth = null;
    if (much) for (const m in out) if (/^(mouth|jaw)/.test(m)) out[m] *= 1 - much * (1 - (KEPT[m.replace(/(Left|Right)$/, '')] ?? 0.2));
    // Her lips rest just closed.
    if (!this.natural) out.mouthClose = Math.max(out.mouthClose ?? 0, 0.16 * (1 - clamp(Math.max(out.jawOpen ?? 0, out.mouthPucker ?? 0) * 5, 0, 1)) * (1 - much));
    if (much && this.mouth) this.lips.apply(out, this.mouth, much);
    if (this.natural) for (const m of ['tongueOut', 'viseme_TH']) if (out[m]) out[m] *= 0.45; // her tongue meets her teeth instead of covering them
    for (const m of this.meshes) for (const [n, i] of Object.entries(m.morphTargetDictionary)) m.morphTargetInfluences[i] = clamp(out[n] ?? 0, /^mouth(Stretch|Dimple)/.test(n) ? -1 : 0, 1) * this.gain(n);
  }
}
// A MetaHuman head at rest holds its chin high, which widens the jaw to anyone at eye level. This many degrees down looks straight ahead.
const CHIN = 10;
// A little wider than the scan, so her eyes stay open when her head is level.
const OPEN = 0.2;
// A natural face already rests in a slight smile, so its everyday looks add little to it.
const NATURAL = { neutral: {}, warm: { mouthSmileLeft: 0.18, mouthSmileRight: 0.18, browInnerUp: 0.05 } };
// This face's shapes are gentle, so some are pushed past their usual limit, and her lips rest just closed.
const GAIN = { mouthSmile: 2.9, mouthFrown: 1.8, cheekSquint: 2.6, browDown: 1.8, browInnerUp: 1.5, browOuterUp: 1.7, eyeWide: 1.6, eyeSquint: 1.4, noseSneer: 1.6, mouthPucker: 1.8, mouthStretch: 1.4, mouthShrugLower: 1.3 };
// How much of an expression's mouth is left while she speaks. The rest makes room for her lips.
const KEPT = { mouthSmile: 0.55, mouthFrown: 0.55 };
const gain = n => GAIN[n.replace(/(Left|Right)$/, '')] ?? 1;
