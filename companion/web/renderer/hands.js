import { Vector3 } from 'three';
import { rest } from '../moves.js';
import { turnBy } from './motion.js';

// Puts her hands and eyes where a task needs them, on top of whatever the rest of her is doing. Used by web/activities.js.
// A gesture, something the user asks for or a pose for a photo gets her hands back for as long as it lasts.
const SIDE = { left: 1, right: -1 }, CAP = { left: 'Left', right: 'Right' }, FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'];
const ease = t => t * t * t * (10 - 15 * t + 6 * t * t), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const GRIPS = { // palm turn, wrist, then the fingers from the thumb
  loose: [40, 0, 0.2, 0.2, 0.25, 0.3, 0.35], mug: [5, 0, 0.42, 0.5, 0.52, 0.55, 0.58], handle: [10, 0, 0.6, 0.8, 0.85, 0.88, 0.9], tool: [25, 10, 0.5, 0.55, 0.7, 0.8, 0.85],
  book: [-45, 0, 0.25, 0.3, 0.32, 0.35, 0.38], page: [55, 0, 0.3, 0.25, 0.3, 0.4, 0.45], point: [40, 0, 0.8, 0, 1, 1, 1],
  rock: [10, 0, 0.8, 1, 1, 1, 1], paper: [60, 0, 0.05, 0, 0, 0, 0], scissors: [60, 0, 0.9, 0, 0, 1, 1],
};
export class Hands {
  constructor(body) { this.body = body; this.arms = { left: this.arm('left'), right: this.arm('right') }; this.lean = this.leanTo = 0; this.look = { nod: 0, turn: 0 }; this.eyes = null; this.head = false; this.on = false; }
  arm(side) { return { side, w: 0, want: 0, now: new Vector3(0.2, -0.25, 0.3), from: new Vector3(0.2, -0.25, 0.3), to: null, t: 1, seconds: 1, shape: [...GRIPS.loose], grip: GRIPS.loose }; }
  // Sends a hand somewhere. `to` is a point in the room, or [out, up, front] to hold it in front of her as she moves; see Reach in moves.js. A point can be moved while the hand follows it.
  to(side, to, seconds = 0.5, grip) { const a = this.arms[side]; a.from.copy(a.now); a.to = to; a.t = 0; a.seconds = seconds; a.want = 1; if (grip) a.grip = GRIPS[grip]; }
  free(side) { for (const s of side ? [side] : ['left', 'right']) this.arms[s].want = 0; }
  // The middle of what a hand is holding.
  grip(side, out = new Vector3()) {
    const b = this.body, S = CAP[side], palm = b.arm[side].palm.clone().applyQuaternion(b.delta(`${S}Hand`));
    return out.copy(b.pos(`${S}Hand`)).lerp(b.pos(`${S}HandMiddle1`), 0.95).addScaledVector(palm, 0.042);
  }
  local(p, side) { const b = this.body, q = p.clone().sub(b.pos('Spine2')).applyQuaternion(b.dChest.clone().invert()).add(b.rest.Spine2.pos); return q.set(q.x * SIDE[side] - 0.02, q.y - 1.38, q.z - 0.02); }
  // Just before her body moves.
  before(dt, hers) {
    const b = this.body, near = r => 1 - Math.exp(-dt * r); if (!b.dChest) return;
    for (const a of Object.values(this.arms)) {
      a.t = Math.min(1, a.t + dt / a.seconds); const k = ease(a.t), on = hers && a.want, was = a.w;
      a.w += (on - a.w) * near(on ? 6 : 7); if (a.w < 0.02 && !on) { if (was >= 0.02) this.let(a.side); a.w = 0; continue; }
      if (a.to) { const goal = Array.isArray(a.to) ? new Vector3(...a.to) : this.local(a.to, a.side); a.now.lerpVectors(a.from, goal, k); a.now.y += Math.sin(Math.PI * k) * Math.min(0.05, a.from.distanceTo(goal) * 0.14) * (a.t < 1 ? 1 : 0); }
      const R = `${a.side}Reach.`; for (const [j, v] of [['out', a.now.x], ['up', a.now.y], ['front', a.now.z]]) { b.base[R + j] = v; b.speed[R + j] = 0; }
      b.touch[a.side] = { reach: a.w }; a.shape = a.shape.map((v, i) => v + (a.grip[i] - v) * near(10));
      ['Arm.palm', 'Arm.wrist', ...FINGERS.map(f => `Hand.${f}`)].forEach((j, i) => { j = a.side + j; b.base[j] = rest(j) + (a.shape[i] - rest(j)) * a.w; });
      if (a.w > 0.99) for (const n of ['forward', 'out', 'twist', 'elbow', 'wave']) b.base[`${a.side}Arm.${n}`] = rest(`${a.side}Arm.${n}`); // clears what a move cut short left behind
    }
    // She bends to low work, and turns her head to it or to you.
    this.lean += ((hers ? this.leanTo : 0) - this.lean) * near(3.5); let nod = 0, turn = 0;
    const at = this.eyes === 'you' ? b.viewer : this.eyes;
    if (hers && at) { const h = b.pos('Head'), d = at.clone().sub(h), yaw = turnBy(Math.atan2(d.x, d.z) * 180 / Math.PI - b.base['body.turn']); if (Math.abs(yaw) < 125) { turn = clamp(yaw * 0.75, -58, 58); nod = clamp(-Math.atan2(d.y - 0.09, Math.hypot(d.x, d.z)) * 57.3 * 0.55 - this.lean * 0.4, -18, 30); } }
    this.look.nod += (nod - this.look.nod) * near(4); this.look.turn += (turn - this.look.turn) * near(4);
    const mine = hers || Math.abs(this.lean) + Math.abs(this.look.nod) + Math.abs(this.look.turn) > 0.3;
    if (mine && (hers || !b.busy)) { b.base['torso.bend'] = this.lean; b.base['head.nod'] = this.look.nod; b.base['head.turn'] = this.look.turn; this.head = true; }
    else if (this.head && !mine) { this.head = false; if (!b.busy) for (const j of ['torso.bend', 'head.nod', 'head.turn']) b.base[j] = 0; }
    if (hers && this.eyes && this.eyes !== 'you') b.viewer = this.eyes;
  }
  let(side) { const b = this.body; b.touch[side] = {}; for (const j of ['Arm.palm', 'Arm.wrist', ...FINGERS.map(f => `Hand.${f}`)]) b.base[side + j] = rest(side + j); }
}
