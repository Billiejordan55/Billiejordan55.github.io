import { Wardrobe } from './wardrobe.js';
import { Vector3 as V3, Raycaster, Vector2, Mesh, MeshBasicMaterial, RingGeometry, MathUtils, Group, PointLight } from 'three';
import { Body } from './body.js';
import { Clips } from './clips.js';
import { Acting } from './acting.js';
import { turnBy } from './motion.js';
import { keepOut, route, routeRound, SEATS, roomOf, seatIn, seatFor, inReach, groundAt, onGround, wide } from './floor.js';
import { LIBRARY, isRecorded, recorded, rest } from '../moves.js';

// The user's own character: a person who walks round the apartment, seen from behind like in an MMO. Mira is someone else in the same room.
// Turns are in degrees, 0 facing +z and positive toward +x, as in body.js.
const { clamp } = MathUtils, RAD = Math.PI / 180;
const WALK = 1.35, RUN = 2.9, ROUND = 0.24; // metres a second, and how much room a person takes up
const START = { x: -0.55, z: 1.7, turn: 180 }; // she stands to the right of them, in clear view
const RECORDED_CHAIR = 0.5; // how high the chair in the recordings was
const step = (seconds, joints = {}, more = {}) => ({ seconds, hold: 0, joints: Object.entries(joints).map(([joint, value]) => ({ joint, value })), poses: [], ...more });
const clip = (name, pace = 1.4) => ({ clip: name, pace, seconds: 0.4, hold: 0, joints: [], poses: [] });
// Things to ask of her that only make sense with someone to walk to.
export function askedToWalk(text) {
  const t = text.toLowerCase().replace(/[.!?,]+/g, '').trim().replace(/^((hey|ok|okay|please|now|can you|could you) )+/, '').replace(/( please| now)+$/, '');
  return /^(follow me( around)?|come with me|walk with me)$/.test(t) ? 'follow' : /^(stay( here| there)?|wait( here| there)?|stop following( me)?)$/.test(t) ? 'stay' : /^come( over)?( here| to me)?$/.test(t) ? 'come_closer' : null;
}
export const EMOTES = { wave: 'Wave', wave_big: 'Big wave', nod: 'Nod', shake_head: 'Shake head', clap: 'Clap', cheer: 'Cheer', laugh: 'Laugh', shrug: 'Shrug', think: 'Think', bow: 'Bow', thumbs_up: 'Thumbs up', dance: 'Dance', dance_silly: 'Silly dance', dance_wild: 'Wild dance', stretch: 'Stretch', yawn: 'Yawn' };
// What she does when she sees one of them, and how she would put it.
const ANSWER = { wave: 'wave', wave_big: 'wave_big', bow: 'bow', nod: 'nod', laugh: 'giggle', cheer: 'clap', dance: 'face_smile', dance_silly: 'laugh', dance_wild: 'laugh', clap: 'face_smile', thumbs_up: 'face_smile' };
const SEEN = { wave: 'waved at you', wave_big: 'waved at you with a big wave', nod: 'nodded', shake_head: 'shook their head', clap: 'clapped', cheer: 'cheered', laugh: 'laughed', shrug: 'shrugged', think: 'struck a thinking pose', bow: 'bowed to you', thumbs_up: 'gave you a thumbs up', dance: 'danced', dance_silly: 'did a silly dance', dance_wild: 'danced wildly', stretch: 'stretched', yawn: 'yawned' };

// ---- walking, for either of them ----
export class Walker {
  constructor(body, { pace = WALK } = {}) { this.body = body; this.pace = pace; this.speed = 0; this.path = []; this.then = null; this.face = null; this.steer = null; }
  get x() { return this.body.base['body.x']; } get z() { return this.body.base['body.z']; } get turn() { return this.body.base['body.turn']; }
  get going() { return this.path.length > 0; }
  get up() { return (this.body.acting?.posture ?? 'stand') === 'stand'; }
  // Walks round the furniture to a place, then turns to `face` and calls `then`.
  goTo(x, z, { face = null, then = null, pace = null } = {}) { if (this.body.queue?.some(s => s.clip === 'sit_down')) this.body.interrupt(); this.getUp(); if (this.body.low) { this.body.interrupt(); this.body.queue.push(this.body.rise()); } this.path = route([this.x, this.z], [x, z], ROUND); this.face = face; this.then = then; this.hurry = pace; this.round = false; this.past = 0; if (!this.path.length) this.arrived(); }
  halt() { this.path = []; this.face = this.then = null; }
  arrived() { const { then } = this; this.path = []; this.then = null; then?.(); }
  // Leaves a seat before walking anywhere.
  getUp() { const b = this.body, p = b.acting?.posture; if (/_up$/.test(b.acting?.scene?.name)) return; if (p === 'sit') b.play({ steps: [clip('sit_up', 1.7)], repeat: 1, after: 'hold' }); else if (p === 'crouch') b.play({ steps: [clip('crouch_up')], repeat: 1, after: 'hold' }); }
  place(x, z, turn) { const b = this.body; this.halt(); this.speed = 0; b.interrupt(); b.unwind(); for (const [j, v] of [['body.x', x], ['body.z', z], ['body.turn', turn]]) { b.base[j] = v; b.carry[j].x = b.carry[j].v = 0; } b.last = { x, z, turn }; b.feet = null; }

  update(dt, others) {
    const b = this.body.base; let want = this.steer, wish = 0;
    if (this.body.busy && (!this.up || this.body.low || this.body.acting?.scene?.name === 'sit_down')) { this.speed = 0; return; }
    if (this.path.length && !this.up) this.getUp(); // asked to go while still sitting down
    if (want) wish = want.speed;
    else if (this.path.length) {
      const [x, z] = this.path[0], far = Math.hypot(x - this.x, z - this.z), last = this.path.length === 1;
      if (far < (last ? 0.05 : 0.18)) { this.path.shift(); if (!this.path.length) { this.arrived(); } return; }
      want = { turn: Math.atan2(x - this.x, z - this.z) / RAD }; wish = last ? Math.min(this.hurry ?? this.pace, 0.25 + far * 3) : this.hurry ?? this.pace;
      // Someone is standing in the way. Close to the end: near enough is good enough. Before that: round them, or if there is no way round, squeezing past.
      this.stuck = this.speed > 0.2 && this.moved < 0.3 * this.speed * dt ? (this.stuck ?? 0) + dt : 0; if (this.stuck > 0.6) {
        this.stuck = 0; if (last && far < 0.5) { this.arrived(); return; }
        const end = this.path.at(-1), way = this.round ? [] : routeRound([this.x, this.z], end, ROUND, others); this.round = true;
        if (way.length && Math.hypot(way.at(-1)[0] - end[0], way.at(-1)[1] - end[1]) < 0.3) this.path = way; else { this.past = 1.6; this.round = false; }
      }
    } else if (this.face !== null) { want = { turn: this.face }; if (Math.abs(turnBy(this.face - this.turn)) < 2) this.face = null; }
    this.speed += clamp(wish - this.speed, -dt * 9, dt * 5); if (this.speed < 0.02) this.speed = 0;
    let off = 0;
    if (want) { off = turnBy(want.turn - this.turn); b['body.turn'] += clamp(off * Math.min(1, dt * 10), -dt * 520, dt * 520); this.off = off; if (Math.abs(b['body.turn']) > 540) this.body.unwind(); }
    if (!this.speed) return; if (this.past > 0) { this.past -= dt; others = []; }
    // Turns on the spot first when the way lies behind, so nobody walks sideways.
    const go = this.speed * Math.max(0, Math.cos(turnBy(off) * RAD)) * dt, a = b['body.turn'] * RAD, [x, z] = keepOut(this.x + Math.sin(a) * go, this.z + Math.cos(a) * go, ROUND, others);
    const dx = x - this.x, dz = z - this.z, far = Math.hypot(dx, dz), most = Math.max(go, dt); // eases out of furniture and people rather than jumping
    this.moved = Math.min(far, most); const k = far > most ? most / far : 1; b['body.x'] += dx * k; b['body.z'] += dz * k;
  }
}

// ---- their body ----
// Walks, and runs when it is going fast enough.
class Moving extends Acting {
  update(dt, now) {
    super.update(dt, now); const run = now.ahead > (this.running ? 1.9 : 2.1), M = this.main, name = run ? 'run_neutral_01' : 'walk_neutral_01';
    if (this.mode !== 'walk') { this.running = false; return; } if (M.current.name === name) return;
    this.running = run; const was = M.current, p = M.start(name, { fade: 0.25, loop: true, from: was.t / M.seconds(was.name) % 1 * M.seconds(name) });
    // acting.js sets the pace for a walk. The same ground speed needs another pace in a run.
    const [, , , long] = M.list[name], k = (M.list.walk_neutral_01[3] / M.seconds('walk_neutral_01')) / (long / M.seconds(name)); let pace = now.ahead / (long / M.seconds(name));
    Object.defineProperty(p, 'pace', { get: () => pace, set: v => { pace = v * k; } });
  }
}
// Mira's own recordings have no run in them, because at home there is nowhere to run to. run: { clip: [frames, rate, metres], data } from web/adventure/run.json.
export function teachRun(body, run) {
  const A = body.acting; if (!A || A instanceof Moving) return; const raw = atob(run.data), bytes = Uint8Array.from(raw, c => c.charCodeAt(0)), more = new Int16Array(bytes.buffer), old = A.main.data, data = new Int16Array(old.length + more.length); data.set(old); data.set(more, old.length);
  A.main.list.run_neutral_01 = [old.length / A.main.wide, ...run.clip]; for (const c of Object.values(A)) if (c instanceof Clips) c.data = data; Object.setPrototypeOf(A, Moving.prototype); A.running = false;
}
const INSTEAD = [[/^idle_/, 'idle_neutral_01'], [/^gestic_listen_deny/, 'gestic_listen_deny_02'], [/^gestic_listen_accept_0[1-3]/, 'gestic_listen_accept_01'], [/^gestic_listen/, 'gestic_listen_neutral_01'], [/^gestic_talk_excited/, 'gestic_talk_excited_01'], [/^gestic_talk/, 'gestic_talk_neutral_01'], [/^cheer/, 'cheer_01'], [/^clap/, 'claphands_01'], [/^dancing/, 'dancing_neutral'], [/^sit_chair/, 'sit_chair_idle_relaxed_01'], [/^gestic/, 'gestic_shrug_02']];
class YourBody extends Body {
  seat = { x: 0, z: 0, turn: 0, high: 0.44 };
  // Their file holds fewer recordings than hers, so names it lacks play the nearest one it has.
  learn(file) {
    const have = { ...file.clips }, list = new Proxy(have, { get: (l, n) => l[n] ?? (typeof n === 'string' ? l[INSTEAD.find(([re]) => re.test(n))?.[1]] : undefined) });
    super.learn({ ...file, clips: list }); this.acting = new Moving(new Clips({ ...file, clips: list }));
  }
  toSofa(s) {
    this.unwind(); const { x, z, turn } = this.seat, yaw = this.base['body.turn'];
    return [step(0.4, { 'body.x': x, 'body.z': z, 'body.turn': yaw + turnBy(turn - yaw) }), { ...s, clip: 'sit_down', pace: 1.4 * s.pace }];
  }
  sink(W) { // as in body.js, for this seat's height
    const down = (RECORDED_CHAIR - this.seat.high) * clamp((-this.acting.main.pose.hips[2] - 0.15) / 0.27, 0, 1) * W; if (Math.abs(down) < 0.001) return;
    const B = this.bones; B.Hips.updateMatrixWorld(true);
    const legs = ['left', 'right'].map(side => { const S = side === 'left' ? 'Left' : 'Right'; return { side, S, a: this.pos(`${S}Foot`), foot: this.delta(`${S}Foot`) }; });
    B.Hips.position.add(new V3(0, -down, 0).applyQuaternion(this.parentInv).divideScalar(this.parentScale)); B.Hips.updateMatrixWorld(true);
    for (const l of legs) this.set(`${l.S}Foot`, this.bendTo(l.side, l.a).clone().invert().multiply(l.foot));
  }
}

function dressYou(model, renderer) {
  model.traverse(o => {
    if (!o.isMesh) return; const m = o.material, hair = m.name === 'opacity'; o.frustumCulled = false; o.receiveShadow = true; o.castShadow = !hair; m.envMapIntensity = 0.9; m.metalness = 0;
    for (const k of ['map', 'normalMap']) if (m[k]) m[k].anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (hair) Object.assign(m, { transparent: true, depthWrite: false, alphaTest: 0.05 });
  });
}

// ---- the two of them together ----
export class You {
  // load(name) resolves to a model, tell(text) shows a short hint, open() says whether walking makes sense on the present screen.
  constructor({ scene, renderer, camera, canvas, follow, her, load, recordings, playing = () => true, onHint = () => {}, onWalk = () => {} }) {
    Object.assign(this, { scene, renderer, camera, canvas, camera3: follow, her, load, recordings, playing, onHint, onWalk });
    this.body = null; this.kind = null; this.hidden = false; this.aside = false; this.first = null; this.watching = false; this.keys = new Set(); this.stick = { x: 0, y: 0 }; this.others = []; // others: anyone else to keep clear of, { x, z, r }
    this.them = new Walker(her, { pace: 1.15 }); this.follows = false; this.lately = null; this.away = 0; this.asked = 0;
    this.ring = new Mesh(new RingGeometry(0.13, 0.165, 40).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#dcb970', transparent: true, opacity: 0, depthWrite: false, fog: false })); this.ring.position.y = 0.012; this.ring.renderOrder = 1; scene.add(this.ring);
    // Her lights stay with her. Away from her, this one keeps them from being only a dark shape.
    this.lamp = new PointLight('#c9dbe2', 0, 5, 1.6); scene.add(this.lamp); this.dim = 1; // dim: how much of it is wanted, less in daylight
    this.saddle = this.herSaddle = this.use = null; // from web/riding.js: what each of them sits on, { step, seat, goTo, … }, and use(), asked first when E is pressed
    this.listen();
  }
  // Where they stand, for anything else in the room. Null without a body, or while it is put aside.
  get spot() { return this.body && !this.aside ? { x: this.walker.x, z: this.walker.z, turn: this.walker.turn, r: this.saddle ? 0.8 : ROUND } : null; }
  get seated() { return this.seat && !this.walker.up ? this.seat : null; }

  // kind: man, woman, or null for no body.
  async choose(kind) {
    if (!kind) kind = null; const turn = this.asked += 1; if (kind === this.kind) return true;
    const was = this.spot; let group = null, body = null, wardrobe = null;
    if (kind) {
      const [model, file] = await Promise.all([this.load(kind), this.recordings(kind)]); if (turn !== this.asked) return false;
      dressYou(model, this.renderer); wardrobe = new Wardrobe(model, this.renderer, { you: kind }); group = new Group(); group.name = 'you'; group.add(model); this.scene.add(group);
      body = new YourBody(model); body.mood = 'warm'; body.learn(file);
    }
    if (this.group) { this.scene.remove(this.group); this.group.traverse(o => { if (o.isMesh) { o.geometry.dispose(); for (const k of ['map', 'normalMap']) o.material[k]?.dispose(); o.material.dispose(); } }); }
    this.saddle?.drop(); this.wardrobe = wardrobe; if (wardrobe) this.dress(this.outfit); this.kind = kind; this.group = group; this.body = body; this.seat = null; this.walker = body && new Walker(body); if (!body) this.follows = false;
    if (body) { const s = was ?? this.clear(START); this.walker.place(s.x, s.z, s.turn); body.update(0); }
    this.follow(); return true;
  }
  // What the user's character wears over their own clothes: an outfit's id, or null for nothing. A fetch that fails leaves them as they are.
  dress(id = null) { this.outfit = id; if (!this.wardrobe || this.wardrobe.wearing === id || !id && !this.wardrobe.wearing) return; this.wardrobe.wearing = id; this.wardrobe.wear(id).then(() => { this.renderer.shadowMap.needsUpdate = true; }, e => console.warn(e)); }
  clear(s) { const [x, z] = keepOut(s.x, s.z, ROUND, this.near()); return { ...s, x, z }; }
  near() { const h = this.them; return [{ x: h.x, z: h.z, r: 0.22 }, ...this.others]; }
  // Puts them somewhere at once.
  stand({ x, z, turn = 0 }) { if (!this.body) return; this.seat = null; if (!this.walker.up) this.body.acting.posture = 'stand'; this.walker.place(x, z, turn); }
  arrive(s = START) { this.trail = null; this.follows = wide() && !!this.body; if (!this.body) return; this.stand(this.clear(s)); this.follow(); }

  // A walking stick on the screen: sideways and forward from -1 to 1, as the camera sees it. Pushed all the way it runs; 0, 0 lets go.
  steer(x, y) { this.stick.x = clamp(x, -1, 1); this.stick.y = clamp(y, -1, 1); }

  // Puts their body away while something else has them seated and moves the camera, such as the card table, and brings it back afterwards.
  stepAside(on) {
    if (on === this.aside) return; this.aside = on; this.keys.clear(); this.steer(0, 0); this.walker?.halt(); this.follows = false; this.placed = null;
    if (on && this.body) this.camera3.watch(this.her); else if (!on) this.arrive({ x: -0.5, z: -0.3, turn: 180 });
  }

  // While put aside: sits them on a stool or chair at once, unseen. In the view the game starts with they stay hidden, so they never cover the cards; from anywhere else they are there.
  sitAt(seat) {
    if (!this.aside || !this.body || this.placed === this.body) return; this.placed = this.body; this.stand(seat);
    this.body.seat = seat; this.body.play({ steps: [clip('sit', 1)], repeat: 1, after: 'hold' }); this.settled = 0;
  }
  beside(dt) {
    const b = this.body, f = this.camera3, g = this.group; if (this.placed !== b) { g.visible = false; return; }
    b.viewer = this.head(this.her, this.hers ??= new V3()); b.update(dt); this.settled += dt;
    const away = Math.abs(turnBy(f.now.yaw / RAD + 180 - b.seat.turn)), eye = this.head(b, this.mine ??= new V3());
    g.visible = !this.hidden && this.playing('seen') && this.settled > 5 && (away > 32 || f.now.zoom > 3.1) && eye.distanceTo(this.camera.position) > 0.42;
  }

  // The camera goes behind them, or back to her when they have no body or want to look at her.
  follow(her = false) {
    if (this.aside) return;
    this.watching = her || !this.body; this.camera3.watch(this.watching ? this.her : this.body, this.watching ? null : { side: this.lean ?? 0.3 });
  }

  // ---- what they do ----
  emote(name) {
    if (!this.body || !EMOTES[name]) return false; this.walker.halt(); if (this.body.acting.posture !== 'stand' && /dance|bow/.test(name)) this.seat = null;
    this.body.play(this.act(name)); this.lately = { text: SEEN[name], at: this.body.time };
    if (ANSWER[name] && !this.her.busy && !this.them.going) { clearTimeout(this.answer); this.answer = setTimeout(() => { if (!this.her.busy) this.perform(ANSWER[name]); }, 900); }
    return true;
  }
  act(name) { return isRecorded(name) && this.body.acting?.can(name) ? recorded(name) : from(this.body, LIBRARY[name]); }
  say(text) { this.body?.say(text.slice(0, 140)); }
  sit(seat) {
    if (!this.body || this.saddle) return; if (this.seated) { this.standUp(); return; } if (seat && this.byHer(seat)) seat = null;
    const here = roomOf(this.walker), near = SEATS.filter(s => this.free(s) && !this.byHer(s)), same = near.filter(s => roomOf(s) === here); seat ??= (same.length ? same : near).map(s => [Math.hypot(s.x - this.walker.x, s.z - this.walker.z), s]).sort((a, b) => a[0] - b[0])[0]?.[1]; if (!seat) return;
    // The last step goes straight to the seat, which is nearer the furniture than walking allows.
    this.toward = seat; this.walker.goTo(seat.x, seat.z, { then: () => { this.seat = seat; this.body.seat = seat; if (this.camera3.within > 0.5) this.camera3.face(seat.turn); this.body.play({ steps: [clip('sit', 1)], repeat: 1, after: 'hold' }); } });
  }
  free(s) { return !this.others.some(o => Math.hypot(o.x - s.x, o.z - s.z) < 0.3); }
  // Whether she sits there or is on her way to it, and whether they do.
  byHer(s) { const w = this.them; return Math.hypot(w.x - s.x, w.z - s.z) < 0.35 || this.her.seat === s && w.going; }
  byThem(s) { return !!this.body && (this.seated === s || this.toward === s && this.walker.going || Math.hypot(this.walker.x - s.x, this.walker.z - s.z) < 0.35); }
  standUp() { if (this.seated) { this.walker.getUp(); this.seat = null; } }

  // ---- what she does about it ----
  // Her moves are written for someone standing in the middle of the room facing the camera. Here they start from where she is.
  perform(action, ask = null) { // ask: where she was told to sit, from askedToSit() in web/rooms.js. Returns false when that is taken
    const b = this.her, w = this.them, y = this.spot; b.others = y ? [y, ...this.others] : this.others;
    if (action === 'STOP') { this.follows = false; w.halt(); b.stop(); this.herSaddle?.wait(true); return; }
    if (this.herSaddle) { this.herSaddle.perform(action, () => this.perform(action, ask)); return; }
    // She sits in the room the user is in, or her own when they have no body. The sofa is for the living room and for what is done on it.
    const sofa = this.sofa, plan = typeof action !== 'string' ? action : isRecorded(action) ? recorded(action) : LIBRARY[action];
    if (plan?.steps[0]?.clip === 'sit' && w.up) { const room = roomOf(y ?? w); b.seat = !this.sofa && room && room !== 'living' ? seatIn(room, w, s => !this.free(s) || y && this.byThem(s)) : null; } this.sofa = false;
    if (plan?.steps.some(s => s.clip === 'sit') && !this.aside && !sofa && (ask || y && this.seated)) {
      const got = seatFor(ask ?? {}, { from: w, room: roomOf(y ?? w), theirs: y && (this.seated ?? this.toward), taken: s => !this.free(s) || !!y && s.id !== 'sofa' && this.byThem(s) }); this.follows = false;
      if (got.full) { const s = got.full, a = (s.turn ?? 0) * RAD; w.goTo(...keepOut(s.x + Math.sin(a) * 0.35 + Math.cos(a) * 0.6, s.z + Math.cos(a) * 0.35 - Math.sin(a) * 0.6, ROUND, y ? [y] : [])); return false; }
      const s = got.seat ?? { x: 0, z: -1.75 }; if (!w.up && (b.seat ?? null) === got.seat) { b.play(plan); return; }
      w.goTo(s.x, s.z, { then: () => { b.seat = got.seat; b.play(plan); } }); return;
    }
    const far = !y && !this.aside && (b.seat || (roomOf(w) ?? 'living') !== 'living'); // alone in another room, where moves must not take her back to the middle of the living room
    if (!y && !(this.aside && action === 'sit') && (!far || /^(come_closer|follow|stay|step_back)$/.test(action))) { this.follows = false; w.halt(); if (action === 'REST') b.relax(); else b.play(far && plan ? from(b, plan) : action); return; }
    if (action === 'REST') { w.halt(); b.relax(); stay(b); return; }
    if (action === 'come_closer') { this.come(0.85); return; }
    if (action === 'follow') { this.follows = true; this.come(1.1); return; }
    if (action === 'stay') { this.follows = false; w.halt(); return; }
    if (action === 'step_back') { const a = w.turn * RAD, [x, z] = keepOut(w.x - Math.sin(a) * 0.7, w.z - Math.cos(a) * 0.7, ROUND, [y]); this.follows = false; b.play({ steps: [step(1.2, { 'body.x': x, 'body.z': z })], repeat: 1, after: 'hold' }); return; }
    if (action === 'hug' && y && !this.seated) { this.come(0.92, () => b.play(from(b, LIBRARY.hug))); return; }
    const move = plan; if (!move) return;
    if (move.steps[0]?.clip === 'sit' && w.up) { this.follows = false; const s = b.seat ?? { x: 0, z: -1.75 }; w.goTo(s.x, s.z, { then: () => b.play(move) }); return; }
    w.halt(); b.play(from(b, move));
  }
  // Walks up to them, stopping `near` metres away.
  come(near, then) {
    const w = this.them, y = this.spot, d = Math.hypot(w.x - y.x, w.z - y.z) || 1, face = () => Math.atan2(this.walker.x - w.x, this.walker.z - w.z) / RAD;
    if (Math.abs(d - near) < 0.12 && w.up) { w.halt(); w.face = face(); then?.(); return; }
    // Beside or in front of them, whichever way she is coming from.
    const [x, z] = keepOut(y.x + (w.x - y.x) / d * near, y.z + (w.z - y.z) / d * near, ROUND);
    w.goTo(x, z, { then: () => { w.face = face(); then?.(); } });
  }
  attend(dt) {
    const w = this.them, b = this.her, y = this.spot; if (this.herSaddle) return; if (wide() && y && this.follows) this.keepUp(dt); if (!y) { if (w.going || w.face !== null && !b.busy) w.update(dt, this.others); return; }
    const dx = y.x - w.x, dz = y.z - w.z, d = Math.hypot(dx, dz), to = Math.atan2(dx, dz) / RAD;
    if (b.low && !w.going) { w.face = null; w.speed = 0; return; } // on the floor she stays as she lies
    if (this.follows && !b.busy && !w.going && d > 1.9 && !wide()) this.come(1.1);
    // She turns to face them once they have moved well round her, and her eyes and head follow all the while.
    if (!b.busy && !b.frozen && w.up && !w.going && w.face === null && d > 0.3) { this.away = Math.abs(turnBy(to - w.turn)) > 32 ? this.away + dt : 0; if (this.away > 0.45) { this.away = 0; w.face = to; } }
    if (w.going || w.face !== null) w.update(dt, [y, ...this.others]); else w.speed = 0;
  }

  // Out in the open she comes along by herself, running when she falls behind. Left far behind, out of sight, she is simply there again.
  keepUp(dt) {
    const w = this.them, b = this.her, y = this.spot, d = Math.hypot(y.x - w.x, y.z - w.z), t = this.trail ??= { x: 1e9, z: 0, wait: 0 }; t.wait -= dt;
    if (b.busy && !w.going && d < 6 || !w.up && d < 4 || this.seated) return;
    if (d > 28) { const a = this.camera3.now.yaw, [x, z] = keepOut(y.x + Math.sin(a) * 9, y.z + Math.cos(a) * 9, ROUND); w.place(x, z, a / RAD + 180); t.x = 1e9; return; }
    const moved = Math.hypot(y.x - t.x, y.z - t.z); if (d < 1.9 || moved < 0.8 && (w.going || d < 2.6) || t.wait > 0) { if (w.going && this.trailing) w.hurry = clamp((d - 0.6) * 1.1, 1.15, 3.3); return; }
    // Beside them, on whichever side she is, and a little behind.
    const s = Math.sin(y.turn * RAD), c = Math.cos(y.turn * RAD), side = (w.x - y.x) * c - (w.z - y.z) * s > 0 ? 1 : -1, [x, z] = keepOut(y.x + c * side * 0.95 - s * 0.35, y.z - s * side * 0.95 - c * 0.35, ROUND);
    Object.assign(t, { x: y.x, z: y.z, wait: 0.3 }); this.trailing = true; w.goTo(x, z, { pace: clamp((d - 0.6) * 1.1, 1.15, 3.3), then: () => { this.trailing = false; } });
  }

  // Tells the chat where they both are, in plain words.
  describe() {
    if (!this.spot) return '';
    const rooms = [roomOf(this.spot), roomOf(this.them)], y = this.spot, w = this.them, d = Math.hypot(y.x - w.x, y.z - w.z), off = Math.abs(turnBy(Math.atan2(w.x - y.x, w.z - y.z) / RAD - y.turn));
    const where = this.seated ? (this.her.acting?.posture !== 'sit' && this.seated.id.startsWith('sofa') ? 'sitting on the sofa' : `sitting ${this.seated.by}`) : rooms[0] !== rooms[1] ? 'in another room, within earshot' : `standing ${d < 1.1 ? 'close to you' : `about ${Math.round(d)} metre${Math.round(d) === 1 ? '' : 's'} from you`}${off > 100 ? ', facing away' : ''}`;
    const did = this.lately && this.body.time - this.lately.at < 25 ? ` They just ${this.lately.text}.` : '';
    if (this.saddle) return `The user is here with you, in a body of their own. ${this.saddle.describe()}${did} You can both see each other. Mention it only when it fits.`;
    return `The user is here ${wide() ? 'with you' : 'in the room with you'}, in a body of their own that they walk around in. Right now they are ${where}${this.walker.speed > 0.3 ? ', walking' : ''}${this.follows ? ', and you are following them around' : ''}.${did} You can both see each other, so you don't need to describe it. Mention it only when it fits.`;
  }

  // ---- keys, clicks and taps ----
  listen() {
    this.keyFor = code => KEYS[code]; // the user can put these on other keys, see web/wiring.js
    const KEYS = { KeyW: 'ahead', KeyS: 'back', KeyA: 'left', KeyD: 'right', ShiftLeft: 'run', ShiftRight: 'run', KeyE: 'sit' }, typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || !!document.querySelector('dialog[open]');
    addEventListener('keydown', e => {
      if (!this.body || typing() || e.ctrlKey || e.metaKey || e.altKey || !this.playing()) return;
      const does = this.keyFor(e.code); if (!does) return;
      if (does !== 'run') e.preventDefault(); if (does !== 'sit') this.keys.add(does); else if (!e.repeat && !this.use?.()) this.sit();
    });
    addEventListener('keyup', e => this.keys.delete(this.keyFor(e.code)));
    addEventListener('blur', () => this.keys.clear()); document.addEventListener('focusin', () => { if (typing()) this.keys.clear(); });
    // A click that isn't a drag walks there. A double click runs.
    let from = null; const c = this.canvas;
    c.addEventListener('pointerdown', e => { from = e.button === 0 && e.isPrimary && !e.shiftKey ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null; });
    c.addEventListener('pointerup', e => { if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 6 && e.timeStamp - from.t < 400) this.click(e); from = null; });
    c.addEventListener('dblclick', () => { if (this.body && this.walker.going) this.walker.hurry = RUN; });
  }
  click(e) {
    if (!this.body || !this.playing() || this.first?.(e) || this.watching) return; // first(event): people and things go before walking, and it returns true when one was hit
    const box = this.canvas.getBoundingClientRect(), ray = new Raycaster(); ray.setFromCamera(new Vector2((e.clientX - box.left) / box.width * 2 - 1, 1 - (e.clientY - box.top) / box.height * 2), this.camera);
    const floor = onGround(ray.ray.origin, ray.ray.direction); // people and seats are found by web/react.js, through first()
    if (floor) this.walk(floor.x, floor.z);
  }
  walk(x, z, then) {
    if (!inReach(x, z)) return; const on = this.saddle; if (on) on.goTo(x, z, then); else { this.standUp(); this.walker.goTo(x, z, { then }); } this.onWalk(); const end = (on ?? this.walker).path.at(-1);
    if (end) { this.ring.position.set(end[0], groundAt(...end) + (wide() ? 0.05 : 0.012), end[1]); this.ring.scale.setScalar(on ? 2.4 : 1); this.ring.material.opacity = 0.9; }
  }

  // Before her body moves each frame, and after the last camera move.
  update(dt) {
    dt = Math.min(dt || 0, 0.1); this.attend(dt); this.ring.material.opacity = Math.max(0, this.ring.material.opacity - dt * 1.1);
    const b = this.aside ? null : this.body, w = this.walker, h = this.her; h.viewer = b ? this.head(b, this.eyes ??= new V3()) : this.camera.position; if (!b) { this.lamp.intensity = 0; if (this.body) this.beside(dt); return; }
    if (document.body.classList.contains('shooting') && document.activeElement?.tagName === 'BUTTON') this.keys.clear();
    const k = this.keys, push = this.playing() ? Math.hypot(this.stick.x, this.stick.y) : 0, ahead = k.has('ahead') - k.has('back') + (push > 0.12 ? this.stick.y : 0), side = k.has('right') - k.has('left') + (push > 0.12 ? this.stick.x : 0);
    if (ahead || side) {
      // Up the screen is away from the camera.
      const yaw = this.camera3.now.yaw / RAD + 180; w.steer = { turn: yaw - Math.atan2(side, ahead) / RAD, speed: k.has('run') || push > 0.95 ? RUN : push > 0.12 ? WALK * Math.max(0.45, push) : WALK };
      if (this.saddle) { this.saddle.steer = { turn: w.steer.turn, push: k.has('run') ? 2 : push > 0.12 ? push : 1 }; w.steer = null; }
      if (w.going) w.halt(); w.face = null;
      if (this.seated) this.standUp(); else if (w.up && b.busy && !this.settling) { b.interrupt(); this.settle(); this.settling = true; }
      if ((this.watching || this.camera3.other) && !document.body.classList.contains('shooting')) this.follow(); this.camera3.recentre(); this.onWalk();
    } else {
      w.steer = null; if (this.saddle) this.saddle.steer = null; const yaw = this.camera3.now.yaw / RAD + 180;
      if (this.camera3.within > 0.5 && !this.saddle && !b.busy && !this.seated && w.up && !w.going && Math.abs(turnBy(yaw - w.turn)) > 25) w.face = yaw; // in first person they face what the user looks at
    }
    if (!b.busy) this.settling = false;
    if (this.saddle) this.saddle.step(dt); else if (!b.busy || w.steer) w.update(dt, this.seated ? [] : this.near());
    // They look at her when she is somewhere in front of them.
    const s = this.spot, to = Math.abs(turnBy(Math.atan2(this.them.x - s.x, this.them.z - s.z) / RAD - s.turn)); b.viewer = to < 75 ? this.head(h, this.hers ??= new V3()) : null;
    b.update(dt); if (this.saddle) this.saddle.seat(dt); else this.stands(b, dt);
    const c = this.camera.position, l = Math.hypot(c.x - s.x, c.z - s.z) || 1; this.lamp.position.set(s.x + (c.x - s.x) / l * 1.3 + 0.5, (b.high ?? 0) + 2.2, s.z + (c.z - s.z) / l * 1.3);
    this.lamp.intensity = this.dim * (2.5 + 5 * clamp((Math.hypot(this.them.x - s.x, this.them.z - s.z) - 1) / 2, 0, 1));
    // The view leaves room on whichever side she is, so both of them stay in it.
    const yaw = this.camera3.now.yaw, across = (this.them.x - s.x) * Math.cos(yaw) - (this.them.z - s.z) * Math.sin(yaw), chase = this.camera3.chase;
    if (chase) { if (Math.abs(across) > 0.3) this.lean = clamp(across * 0.5, -0.6, 0.6); chase.side += ((this.lean ?? 0.3) - chase.side) * Math.min(1, dt * 2.5); }
    // Out of the way when the camera is inside their head.
    const eye = this.head(b, this.mine ??= new V3()); this.group.visible = !this.hidden && this.playing('seen') && this.camera3.within < 0.6 && eye.distanceTo(this.camera.position) > 0.42;
  }
  // Lifts someone onto the land after their pose has been worked out, easing over steps and edges.
  stands(b, dt) { const up = groundAt(b.v['body.x'] + b.drift.x, b.v['body.z'] + b.drift.z), was = b.level ?? up; if (!up && !was) { b.high = b.level = 0; return; } b.lift(Math.abs(up - was) > 1 ? up : was + (up - was) * (1 - Math.exp(-dt * 16))); }
  // Brings back whatever an interrupted emote had moved.
  settle() { const b = this.body, joints = {}; for (const j in b.base) if (!/^(body|face)\.|Reach\./.test(j) && Math.abs(b.base[j] - rest(j)) > 0.01) joints[j] = rest(j); b.play({ steps: [{ ...step(0.35, joints), poses: [{ slot: 'leftTouch', value: 'none' }, { slot: 'rightTouch', value: 'none' }, { slot: 'expression', value: 'neutral' }] }], repeat: 1, after: 'hold' }); }
  head(b, out) { return out.setFromMatrixPosition(b.bones.Head.matrixWorld).setY(out.y + 0.09); }
}

// The same move, begun from where someone stands and the way they face.
export function from(b, move) {
  const used = move.steps.some(s => s.joints.some(j => /^body\.(x|z|turn)$/.test(j.joint))); if (!used) return move;
  const x = b.base['body.x'], z = b.base['body.z'], turn = b.base['body.turn'], s = Math.sin(turn * RAD), c = Math.cos(turn * RAD), at = { x: 0, z: 0 };
  const steps = move.steps.map(k => {
    const get = n => k.joints.find(j => j.joint === `body.${n}`)?.value, moved = get('x') !== undefined || get('z') !== undefined, joints = k.joints.filter(j => !/^body\.(x|z|turn)$/.test(j.joint)); at.x = get('x') ?? at.x; at.z = get('z') ?? at.z;
    if (moved) joints.push({ joint: 'body.x', value: x + at.x * c + at.z * s }, { joint: 'body.z', value: z - at.x * s + at.z * c });
    if (get('turn') !== undefined) joints.push({ joint: 'body.turn', value: turn + get('turn') }); return { ...k, joints, goals: undefined };
  });
  if (move.after !== 'rest') return { ...move, steps };
  const spins = Math.round((steps.findLast(k => k.joints.some(j => j.joint === 'body.turn'))?.joints.find(j => j.joint === 'body.turn').value - turn) / 360 || 0) * 360;
  const joints = new Set(steps.flatMap(k => k.joints.map(j => j.joint)).filter(j => !/^body\.|Reach\./.test(j))), slots = new Set(steps.flatMap(k => k.poses.map(p => p.slot)));
  for (const side of ['left', 'right']) if (steps.some(k => k.joints.some(j => j.joint.startsWith(`${side}Reach.`)))) slots.add(`${side}Touch`);
  return { ...move, after: 'hold', steps: [...steps, { seconds: 0.8, hold: 0, joints: [...[...joints].map(joint => ({ joint, value: rest(joint) })), { joint: 'body.x', value: x }, { joint: 'body.z', value: z }, { joint: 'body.turn', value: turn + spins }], poses: [...slots].map(slot => ({ slot, value: slot === 'expression' ? 'neutral' : slot === 'gaze' ? 'viewer' : slot.endsWith('Hand') ? 'relaxed' : 'none' })) }] };
}
// Back to normal, but without walking to the middle of the room.
function stay(b) { for (const s of b.queue) s.joints = s.joints.filter(j => !/^body\.(x|z|turn)$/.test(j.joint)); }
