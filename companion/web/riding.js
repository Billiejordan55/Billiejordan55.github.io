// The horses the two of them ride in the adventure world: getting on and off, steering, and Mira's horse keeping theirs company.
// The horses themselves are in renderer/horse.js. This says where they go and who sits on them.
import { MathUtils } from 'three';
import { PACES, ROOM, seat, unseat } from './renderer/horse.js';
import { route, keepOut, isFree, clearLine, groundAt } from './renderer/floor.js';
import { inTavern, TAVERN } from './renderer/land.js';

const { clamp } = MathUtils, RAD = Math.PI / 180, near = a => Math.atan2(Math.sin(a), Math.cos(a)), away = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const UP = 1.15; // seconds to swing into the saddle
const FLOORED = /^(lie_|sleep|sit|crouch|kneel|splits|push_ups|handstand|cartwheel|backflip|flying_kick|leap|dance|disco|robot|salsa|waltz|twist|macarena|charleston|ballet|spin|hug|bow|play_dead)/; // what nobody does on horseback

// One person and their horse. on: from sitting still in the saddle until getting off again.
class Saddle {
  constructor(riding, horse, body, walker, own) { Object.assign(this, { riding, horse, body, walker, own }); this.k = 0; this.way = 0; this.steer = null; this.path = []; this.then = null; this.still = false; this.from = null; }
  get on() { return this.k === 1 && this.way >= 0; }
  start() { const w = this.walker, b = this.body; b.interrupt(); w.halt(); this.from = { x: w.x, y: b.level ?? 0, z: w.z, turn: w.turn }; this.way = 1; this.horse.want = 0; this.horse.toward = null; this.horse.grazing = 0; this.path = []; }
  // Off on the left, or on whichever side has room.
  leave() {
    if (this.way < 0 || !this.on) return; const h = this.horse, s = Math.sin(h.turn), c = Math.cos(h.turn); this.path = []; this.then = null; h.want = 0; this.steer = null;
    const spot = [1, -1].map(k => [h.x + c * k * 0.95, h.z - s * k * 0.95]).find(([x, z]) => isFree(x, z, 0.24)) ?? keepOut(h.x + c * 0.95, h.z - s * 0.95, 0.24, h.spots);
    this.from = { x: spot[0], y: groundAt(...spot), z: spot[1], turn: h.turn / RAD }; this.way = -1; this.stand(this.from);
  }
  drop() { this.riding.end(this); }
  // Its rider is wherever the horse is, and isn't walking.
  stand({ x, z, turn }) { const b = this.body, now = b.base['body.turn']; turn = now + ((turn - now + 180) % 360 + 360) % 360 - 180; for (const [j, v] of [['body.x', x], ['body.z', z], ['body.turn', turn]]) { b.base[j] = v; b.carry[j].x = b.carry[j].v = 0; } b.last = { x, z, turn }; b.feet = null; b.drift.x = b.drift.z = 0; this.walker.speed = 0; this.walker.path = []; this.walker.face = null; }
  goTo(x, z, then = null) {
    if (inTavern(x, z, 1)) { x = TAVERN.door; z = TAVERN.z[1] + 2.4; } // horses wait outside
    const h = this.horse; this.path = route([h.x, h.z], keepOut(x, z, ROOM), ROOM); this.then = then; this.stuck = 0;
  }
  // Moves the horse one step.
  step(dt) {
    const h = this.horse; if (this.way) { this.k = clamp(this.k + this.way * dt / UP, 0, 1); if (this.k === 1 && this.way > 0) { this.way = 0; this.riding.up(this); } if (this.k === 0) { this.riding.end(this); return; } }
    if (this.k < 1 || this.way) { h.want = 0; h.toward = null; }
    else if (this.steer) { this.path = []; this.then = null; const { turn, push } = this.steer; ride(h, turn * RAD, push > 1.5 ? PACES.canter : push > 0.62 ? PACES.trot : PACES.walk); }
    else if (this.path.length) along(this, this.far > 14 ? PACES.canter : PACES.trot);
    else if (this.own) { h.want = 0; h.toward = null; }
    else this.riding.together(this, dt);
    move(h, dt, this.riding.others(h)); if (this.k === 1 && !this.way) this.stand({ x: h.x, z: h.z, turn: h.turn / RAD });
  }
  get far() { let d = 0, p = [this.horse.x, this.horse.z]; for (const q of this.path) { d += Math.hypot(q[0] - p[0], q[1] - p[1]); p = q; } return d; }
  seat(dt) { if (this.k > 0) seat(this.body, this.horse, this.k, this.from, dt); else this.body.lift(groundAt(this.walker.x, this.walker.z)); }
  wait(on) { this.still = on; }
  // What she is asked to do in the saddle. Anything that needs the ground comes after getting off.
  perform(name, again) {
    const id = typeof name === 'string' ? name : ''; if (id === 'stay') { this.still = true; return; } if (/^(follow|come_closer)$/.test(id)) { this.still = false; return; } if (id === 'step_back') return; if (id === 'REST') { this.body.relax(); return; }
    if (FLOORED.test(id)) { this.riding.dismount(again); return; } this.body.play(name);
  }
  describe() { const h = this.horse, m = this.riding.hers; return `${h.pace > 0.3 ? `They are riding ${h.name}, ${h.coat === 'bay' ? 'a bay' : `a ${h.coat}`} horse, ${h.pace < 2.2 ? 'at a walk' : h.pace < 4.6 ? 'at a trot' : 'at a canter'}` : `They are sitting on ${h.name}, a ${h.coat} horse, standing still`}${m.horse && this.riding.herOn ? `, and you are riding beside them on ${m.horse.name}, your ${m.horse.coat} horse` : ''}.`; }
}
// Heads a horse some way, slower in a tight turn.
function ride(h, turn, pace) { const off = Math.abs(near(turn - h.turn)); h.toward = turn; h.want = pace * clamp(Math.cos(off) * 1.15, off > 1.9 ? 0.12 : 0.3, 1); h.grazing = 0; }
function along(o, pace) {
  const h = o.horse; let [x, z] = o.path[0], d = Math.hypot(x - h.x, z - h.z); const last = o.path.length === 1;
  if (d < (last ? 0.6 : 0.8 + h.pace * 0.22) || o.stuck > 1.5 && last && d < 3) { o.path.shift(); if (!o.path.length) { h.want = 0; h.toward = null; const t = o.then; o.then = null; t?.(); return; } [x, z] = o.path[0]; d = Math.hypot(x - h.x, z - h.z); }
  ride(h, Math.atan2(x - h.x, z - h.z), o.path.length === 1 ? Math.min(pace, 0.7 + d * 0.9) : pace);
}
function move(h, dt, others) {
  const x = h.x, z = h.z, pace = h.pace; h.update(dt); if (!h.pace) return; let [a, b] = keepOut(h.x, h.z, ROOM, others); if (inTavern(a, b, 0.4)) b = Math.max(b, TAVERN.z[1] + 0.8);
  const went = Math.hypot(a - x, b - z), meant = Math.abs(pace) * dt; h.x = a; h.z = b; h.blocked = went < meant * 0.4; if (h.blocked) h.pace *= 1 - Math.min(1, dt * 8);
}

export class Riding {
  // say(line): something she says out loud. note(text): a line in the chat. changed(): somebody got on or off.
  constructor({ you, body, follow, say = () => {}, note = () => {}, name = () => 'She', changed = () => {} }) { Object.assign(this, { you, body, follow, say, note, name, changed }); this.world = null; this.mine = this.hers = null; this.coming = null; this.run = 0; }
  // world: what adventure.js built, or null on leaving.
  enter(world) {
    this.end(this.mine, true); this.end(this.hers, true); this.run++; this.coming = null; this.world = world; if (!world) { this.mine = this.hers = null; return; }
    this.make(); for (const h of [this.mine.horse, this.hers.horse]) { h.want = 0; h.grazing = 0; }
  }
  make() { const { you, body, world } = this; this.mine = new Saddle(this, world.horses[0], you.body, you.walker, true); this.hers = new Saddle(this, world.horses[1], body, you.them, false); }
  get riding() { return !!this.you.saddle; } get herOn() { return !!this.you.herSaddle; }
  // Everyone and everything a horse keeps clear of.
  others(h) { const { you } = this, l = []; for (const o of this.world.horses) if (o !== h) l.push(...o.spots); if (!you.saddle && you.spot) l.push({ x: you.walker.x, z: you.walker.z, r: 0.2 }); if (!you.herSaddle) l.push({ x: you.them.x, z: you.them.z, r: 0.2 }); return l; }

  // ---- getting on ----
  async mount() {
    const { you, world } = this; if (!world || this.riding || this.coming) return false; if (!you.body) { this.note('To ride you need a character of your own. Pick one in Settings.'); return false; }
    this.make(); const run = ++this.run, h = this.mine.horse; this.coming = 'you'; if (you.seated) you.standUp(); this.changed();
    // Left behind somewhere, the horses come when they are wanted.
    if (away(h, you.walker) > 9) this.call();
    this.goOn = { saddle: this.mine, run, t: 0 }; this.goHer = { saddle: this.hers, run, t: 0 }; return true;
  }
  call() {
    const { you, mine, hers } = this, yaw = this.follow.now.yaw, w = you.walker;
    for (const [i, s] of [mine, hers].entries()) {
      const h = s.horse; if (away(h, w) > 32) { const [x, z] = keepOut(w.x + Math.sin(yaw + i * 0.35) * 15, w.z + Math.cos(yaw + i * 0.35) * 15, ROOM); h.place(x, z, yaw + Math.PI); }
      const side = i ? -1 : 1, a = yaw + Math.PI / 2 * side; s.goTo(...keepOut(w.x + Math.sin(a) * (2 + i * 0.6), w.z + Math.cos(a) * (2 + i * 0.6), ROOM)); s.called = true;
    }
  }
  // Walks someone up to the left side of their horse and starts them up.
  approach(go, dt) {
    if (!go || go.run !== this.run) return null; const { saddle: s } = go, h = s.horse, w = s.walker; go.t += dt;
    if (s.path.length) { // it comes as near as it can: somebody may be standing just where it was going
      go.slow = h.pace < 0.4 && away(h, w) < 4 ? (go.slow ?? 0) + dt : 0; if (go.slow < 0.8 && go.t < 14) return go; s.path = []; h.want = 0;
    }
    if (h.pace > 0.1 && go.t < 16) return go; s.called = false;
    const sin = Math.sin(h.turn), cos = Math.cos(h.turn), spots = [1, -1].map(k => [h.x + cos * k * 0.92 + sin * 0.1, h.z - sin * k * 0.92 + cos * 0.1]), spot = spots.filter(([x, z]) => isFree(x, z, 0.24)).sort((a, b) => Math.hypot(a[0] - w.x, a[1] - w.z) - Math.hypot(b[0] - w.x, b[1] - w.z))[0] ?? spots[0];
    if (!s.body.busy || s.own) { if (!go.walks || !w.going && Math.hypot(w.x - spot[0], w.z - spot[1]) > 0.35) { go.walks = true; w.goTo(...spot, { face: h.turn / RAD, pace: 1.6 }); } }
    if (Math.hypot(w.x - spot[0], w.z - spot[1]) < 0.35 && w.up || go.t > 24) { if (go.t > 24) w.place(...spot, h.turn / RAD); if (s.own) this.you.saddle = s; else this.you.herSaddle = s; s.k = 1e-4; s.start(); if (s.own) this.follow.ride(true); this.changed(); return null; }
    return go;
  }
  up(s) { if (s.own) { this.coming = null; this.changed(); dispatchEvent(new CustomEvent('companion:did', { detail: { what: 'ride', id: 'ride' } })); } else if (this.riding) this.say(['And we’re off. After you.', 'I’ve missed this. Lead on.', 'Ready when you are.'][Math.floor(Math.random() * 3)]); }
  // Both of them get off. then: what she does once she is on the ground.
  dismount(then = null) { this.run++; this.coming = null; if (this.goOn || this.goHer) for (const g of [this.goOn, this.goHer]) g?.saddle.walker.halt(); this.goOn = this.goHer = null; this.onLand = then; this.you.saddle?.leave(); this.you.herSaddle?.leave(); if (!this.you.herSaddle) { this.onLand = null; then?.(); } this.changed(); }
  end(s, now = false) {
    if (!s) return; const { you } = this; if (s.own ? you.saddle !== s : you.herSaddle !== s) return; const w = s.walker; s.k = s.way = 0; s.horse.hold = null; s.horse.want = 0; s.steer = null; unseat(s.body);
    if (s.own) { you.saddle = null; this.follow.ride(false); } else you.herSaddle = null; if (s.from && !now) w.place(s.from.x, s.from.z, s.from.turn); if (now) s.body.level = 0; else s.body.level = s.from?.y ?? 0; this.changed(); if (!s.own && !now) { const f = this.onLand; this.onLand = null; f?.(); }
  }
  toggle() { if (this.riding || this.coming) this.dismount(); else this.mount(); }

  // ---- her horse beside theirs ----
  together(s, dt) {
    const h = s.horse, lead = this.riding && this.mine.on ? this.mine.horse : null; if (!lead || s.still) { h.want = 0; h.toward = null; return; }
    const sin = Math.sin(lead.turn), cos = Math.cos(lead.turn), across = (h.x - lead.x) * cos - (h.z - lead.z) * sin; if (Math.abs(across) > 0.9) s.side = across > 0 ? 1 : -1; s.side ??= 1;
    const spot = (side, back) => [lead.x + cos * side - sin * back, lead.z - sin * side - cos * back]; let t = spot(s.side * 1.9, 0.15), way = null; if (!isFree(...t, ROOM) || inTavern(...t, 1)) { t = spot(-s.side * 1.9, 0.15); if (!isFree(...t, ROOM) || Math.abs(across) > 0.9 || inTavern(...t, 1)) { t = spot(s.side * 1.25, 2.6); if (!isFree(...t, ROOM)) t = spot(0, 3.2); } } // a narrow way: half behind, or right behind
    const dx = t[0] - h.x, dz = t[1] - h.z, d = Math.hypot(dx, dz); s.wait4 = (s.wait4 ?? 0) - dt;
    if (d > 45) { const y = this.follow.now.yaw, [x, z] = keepOut(lead.x + Math.sin(y) * 13, lead.z + Math.cos(y) * 13, ROOM); h.place(x, z, lead.turn); h.pace = lead.pace; return; }
    // Something is between them: a way round, looked for again every second.
    if (d > 3 && !clearLine([h.x, h.z], t, ROOM)) { if (s.wait4 <= 0) { s.way2 = route([h.x, h.z], t, ROOM); s.wait4 = 0.9; } while (s.way2?.length && Math.hypot(s.way2[0][0] - h.x, s.way2[0][1] - h.z) < 1.6) s.way2.shift(); way = s.way2?.[0]; } else s.way2 = null;
    if (way) { ride(h, Math.atan2(way[0] - h.x, way[1] - h.z), Math.max(PACES.trot, Math.min(8.6, lead.pace + d * 0.3))); return; }
    if (lead.pace < 0.3 && d < 2.4) { h.want = 0; h.toward = Math.abs(near(lead.turn - h.turn)) > 0.7 ? lead.turn : null; return; }
    const vx = Math.sin(lead.turn) * lead.pace + dx * 0.9, vz = Math.cos(lead.turn) * lead.pace + dz * 0.9, v = Math.hypot(vx, vz), to = Math.atan2(vx, vz); ride(h, to, Math.min(8.6, v)); if (v > 1.5 && Math.abs(near(to - h.turn)) < 0.5) h.want = clamp(v * Math.cos(near(to - h.turn)), 0, 8.6);
  }

  // Before her body moves, and after everyone has moved for the frame.
  before(dt) {
    if (!this.world) return; this.goOn = this.approach(this.goOn, dt); this.goHer = this.approach(this.goHer, dt);
    const { you } = this, d = Math.min(dt || 0, 0.1); for (const s of [this.mine, this.hers]) {
      if (s.own ? you.saddle : you.herSaddle) { if (!s.own) s.step(d); continue; } // theirs moved along with their body
      const h = s.horse; if (s.path.length) { along(s, away(h, you.walker ?? h) > 9 ? PACES.canter : PACES.trot); move(h, d, this.others(h)); } else { h.want = 0; h.toward = null; h.look = this.hungry(h) ? null : you.spot && away(h, you.spot) < 5 ? { ...you.spot, y: groundAt(you.spot.x, you.spot.z) + 1.5 } : null; h.update(d); }
    }
    for (const h of this.world.loose ?? []) this.wander(h, d);
    // People walk round the horses.
    you.others = you.others.filter(o => !o.horse); for (const s of [this.mine, this.hers]) if (!(s.own ? you.saddle : you.herSaddle) && !this.coming) you.others.push(...s.horse.spots.map(o => ({ ...o, horse: true })));
  }
  after(dt) { if (this.you.herSaddle) this.you.herSaddle.seat(dt); }
  // Standing about, they crop the grass now and then, but not at the rail in the village.
  hungry(h) { h.snack = (h.snack ?? 4) - 1 / 60; if (h.snack < 0) { h.snack = 6 + Math.random() * 14; h.eats = !h.eats; } h.grazing = h.eats && Math.hypot(h.x, h.z + 4) > 17 ? 1 : 0; return h.grazing; }
  // The two in the paddock belong to nobody in particular.
  wander(h, dt) {
    h.idle = (h.idle ?? 3 + Math.random() * 8) - dt; if (!h.goal && h.idle < 0) { const [x, z] = [30 + Math.random() * 15, -28 + Math.random() * 10]; h.goal = { path: route([h.x, h.z], [x, z], ROOM), horse: h, stuck: 0 }; h.grazing = 0; }
    if (h.goal) { along(h.goal, PACES.walk); if (h.blocked) h.goal.stuck += dt; if (!h.goal.path.length || h.goal.stuck > 3) { h.goal = null; h.want = 0; h.toward = null; h.idle = 12 + Math.random() * 25; h.grazing = 1; } }
    move(h, dt, this.world.loose.filter(o => o !== h).flatMap(o => o.spots));
  }
}
