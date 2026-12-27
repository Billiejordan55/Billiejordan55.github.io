// Eight-ball: how the balls move, the rules, and how Mira picks a shot. No pictures here; see renderer/pool-table.js and poolgame.js.
// Metres from the middle of the table: x across it, z along it. Keep the cushions and pockets in step with the pool table in room/rooms.py.
export const R = 0.0286, SIDE = 0.547, END = 1.027, SPOT = -0.55, RACK = 0.42;
const MID = 0.065, LONG = 0.945, SHORT = 0.465; // where the cushions stop to leave room for the pockets
export const POCKETS = [[-0.565, -1.045], [0.565, -1.045], [-0.595, 0], [0.595, 0], [-0.565, 1.045], [0.565, 1.045]];
export const MOUTHS = [[-0.518, -0.998], [0.518, -0.998], [-0.575, 0], [0.575, 0], [-0.518, 0.998], [0.518, 0.998]]; // where to aim for each
const NOSES = [-1, 1].flatMap(s => [[s * SIDE, MID], [s * SIDE, -MID], [s * SIDE, LONG], [s * SIDE, -LONG], [SHORT, s * END], [-SHORT, s * END]]);
const HOLE = 0.064, STEP = 1 / 500, SLIDE = 2, ROLL = 0.16, DRAG = 0.22, FASTEST = 5.6;
export const kind = n => n === 0 ? 'cue' : n === 8 ? 'eight' : n < 8 ? 'solids' : 'stripes';
export const speedOf = power => 0.35 + (FASTEST - 0.35) * power ** 1.6;

// vx, vz: how a ball moves. rx, rz: how fast it would move if it were rolling without slipping, which is what makes the cue ball follow on after a hit.
const ball = (n, x, z) => ({ n, x, z, vx: 0, vz: 0, rx: 0, rz: 0, on: true });
export function rack(random = Math.random) {
  const mix = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const solids = mix([1, 2, 3, 4, 5, 6, 7]), stripes = mix([9, 10, 11, 12, 13, 14, 15]), left = [solids.pop(), stripes.pop()], corners = random() < 0.5 ? left : left.reverse(), rest = mix([...solids, ...stripes]), balls = [ball(0, 0, SPOT)];
  for (let i = 0, k = 0; i < 5; i++) for (let j = 0; j <= i; j++, k++) balls.push(ball(k === 4 ? 8 : k === 10 ? corners[0] : k === 14 ? corners[1] : rest.pop(), (j - i / 2) * (2 * R + 0.0006), RACK + i * (R * 1.733 + 0.0005)));
  return balls.sort((a, b) => a.n - b.n);
}
export const strike = (balls, angle, power) => { const c = balls[0], v = speedOf(power); c.vx = Math.sin(angle) * v; c.vz = Math.cos(angle) * v; c.rx = c.rz = 0; };
const rolls = b => b.on && (b.vx || b.vz || b.rx || b.rz);
export const moving = balls => balls.some(rolls);

// Moves everything on by one step. tell(what, a, b, how hard): 'ball' two balls met, 'rail', 'pot'.
export function step(balls, tell = () => {}) {
  const live = balls.filter(b => b.on), busy = live.filter(rolls);
  for (const b of busy) {
    const sx = b.vx - b.rx, sz = b.vz - b.rz, slip = Math.hypot(sx, sz), by = SLIDE * STEP;
    if (slip > by * 3.5) { b.vx -= sx / slip * by; b.vz -= sz / slip * by; b.rx += sx / slip * by * 2.5; b.rz += sz / slip * by * 2.5; }
    else { const v = Math.hypot(b.vx, b.vz), k = Math.max(0, v - (ROLL + DRAG * v) * STEP) / (v || 1); if (v * k < 0.006) b.vx = b.vz = 0; else { b.vx *= k; b.vz *= k; } b.rx = b.vx; b.rz = b.vz; }
    b.x += b.vx * STEP; b.z += b.vz * STEP;
  }
  for (const a of busy) for (const b of live) {
    if (a === b || !a.on || !b.on || (busy.includes(b) && b.n < a.n)) continue; const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); if (d >= 2 * R || !d) continue;
    const nx = dx / d, nz = dz / d, over = (2 * R - d) / 2, hit = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz; a.x -= nx * over; a.z -= nz * over; b.x += nx * over; b.z += nz * over;
    if (hit > 0) { const j = hit * 0.97; a.vx -= nx * j; a.vz -= nz * j; b.vx += nx * j; b.vz += nz * j; tell('ball', a, b, hit); }
  }
  for (const b of busy) {
    if (POCKETS.some(([x, z]) => Math.hypot(b.x - x, b.z - z) < HOLE) || Math.abs(b.x) > SIDE + 0.075 || Math.abs(b.z) > END + 0.075) { b.on = false; const v = Math.hypot(b.vx, b.vz); b.vx = b.vz = b.rx = b.rz = 0; tell('pot', b, null, v); continue; }
    const turn = (nx, nz) => { const into = b.vx * nx + b.vz * nz; if (into <= 0) return; b.vx -= nx * into * 1.78; b.vz -= nz * into * 1.78; b.vx *= 0.97; b.vz *= 0.97; const r = b.rx * nx + b.rz * nz; b.rx -= nx * r * 1.4; b.rz -= nz * r * 1.4; tell('rail', b, null, into); };
    const x = Math.abs(b.x), z = Math.abs(b.z), sx = Math.sign(b.x), sz = Math.sign(b.z);
    if (x > SIDE - R && z > MID && z < LONG) { turn(sx, 0); b.x = sx * (SIDE - R); }
    if (z > END - R && x < SHORT) { turn(0, sz); b.z = sz * (END - R); }
    for (const [px, pz] of NOSES) { const dx = px - b.x, dz = pz - b.z, d = Math.hypot(dx, dz); if (d < R && d) { turn(dx / d, dz / d); b.x = px - dx / d * R; b.z = pz - dz / d * R; } }
  }
}
export { STEP };

// Plays a whole shot at once and says what happened: the first ball touched, what went in, and whether the cue ball did.
export const copy = balls => balls.map(b => ({ ...b }));
export function run(balls, angle, power, most = 14) {
  const out = watch(); strike(balls, angle, power); for (let n = most / STEP; n > 0 && moving(balls); n--) step(balls, out.tell); return out;
}
export function watch() { const o = { first: null, potted: [], scratch: false, rails: 0, tell(what, a, b) { if (what === 'ball' && o.first === null && (a.n === 0 || b.n === 0)) o.first = a.n || b.n; if (what === 'rail') o.rails++; if (what === 'pot') { if (a.n) o.potted.push(a.n); else o.scratch = true; } } }; return o; }

// What the cue ball meets when it goes this way: how far off, and the ball if it is one.
export function sight(balls, angle) {
  const c = balls[0], dx = Math.sin(angle), dz = Math.cos(angle); let far = Math.min((SIDE - R - Math.sign(dx) * c.x) / Math.abs(dx || 1e-9), (END - R - Math.sign(dz) * c.z) / Math.abs(dz || 1e-9)), hit = null;
  for (const b of balls) { if (!b.on || !b.n) continue; const along = (b.x - c.x) * dx + (b.z - c.z) * dz, off = Math.abs((b.x - c.x) * dz - (b.z - c.z) * dx); if (along <= 0 || off >= 2 * R) continue; const d = along - Math.sqrt(4 * R * R - off * off); if (d < far) { far = Math.max(0, d); hit = b; } }
  return { far, hit, x: c.x + dx * far, z: c.z + dz * far };
}
// A free place for the cue ball, as near as can be.
export function place(balls, x, z) {
  x = Math.min(SIDE - R - 0.002, Math.max(-SIDE + R + 0.002, x)); z = Math.min(END - R - 0.002, Math.max(-END + R + 0.002, z));
  const free = (a, b) => Math.abs(a) < SIDE - R && Math.abs(b) < END - R && balls.every(o => !o.n || !o.on || Math.hypot(o.x - a, o.z - b) > 2 * R + 0.001);
  for (let r = 0; r < 0.6; r += 0.01) for (let k = 0; k < (r ? 16 : 1); k++) { const a = x + Math.sin(k * 0.3927) * r, b = z + Math.cos(k * 0.3927) * r; if (free(a, b)) return [a, b]; }
  return [x, z];
}

// ---- the rules ----
const other = who => who === 'you' ? 'her' : 'you';
export class Eight {
  constructor(turn = 'you', random) { this.turn = turn; this.random = random; this.balls = rack(random); this.groups = null; this.opening = true; this.free = false; this.winner = null; }
  left(who) { return this.groups ? this.balls.filter(b => b.on && kind(b.n) === this.groups[who]).length : 7; }
  // Which balls someone may hit first.
  legal(who = this.turn) { const on = this.balls.filter(b => b.on && b.n); if (!this.groups) return on.filter(b => this.opening || b.n !== 8); const mine = on.filter(b => kind(b.n) === this.groups[who]); return mine.length ? mine : on.filter(b => b.n === 8); }
  // Takes what watch() saw, and moves the game on. before: the balls that could be hit first when the shot began.
  judge({ first, potted, scratch }, before) {
    const who = this.turn, them = other(who), cleared = !!this.groups && before.length === 1 && before[0] === 8, wrong = first === null || !before.includes(first), foul = scratch || wrong, out = { who, foul, scratch, wrong, first, potted, again: false, took: null, won: null };
    if (potted.includes(8)) {
      if (!this.opening) { this.winner = out.won = cleared && !foul ? who : them; return out; }
      const e = this.balls.find(b => b.n === 8); e.on = true; [e.x, e.z] = place(this.balls.filter(b => b !== e), 0, RACK); potted = potted.filter(n => n !== 8); // on the break it only goes back
    }
    if (!this.groups && !this.opening && !foul && potted.length) { this.groups = { [who]: kind(potted[0]), [them]: kind(potted[0]) === 'solids' ? 'stripes' : 'solids' }; out.took = this.groups[who]; }
    out.again = !foul && potted.some(n => !this.groups || kind(n) === this.groups[who]); this.opening = false; if (!out.again) this.turn = them;
    this.free = foul; if (scratch) { const c = this.balls[0]; c.on = true; [c.x, c.z] = place(this.balls, 0, SPOT); } return out;
  }
}

// ---- how she plays ----
// Every sensible way to send one of her balls to a pocket, the likeliest first.
export function chances(game) {
  const list = [], c = game.balls[0];
  for (const { x, z } of game.legal()) for (const [px, pz] of MOUTHS) {
    const far = Math.hypot(px - x, pz - z), ux = (px - x) / far, uz = (pz - z) / far, gx = x - ux * 2 * R, gz = z - uz * 2 * R, d = Math.hypot(gx - c.x, gz - c.z), cut = ((gx - c.x) * ux + (gz - c.z) * uz) / (d || 1); if (cut < 0.3 || d < 0.01) continue;
    if (!pz && Math.abs(ux) < 0.55) continue; // too flat for a middle pocket
    list.push({ angle: Math.atan2(gx - c.x, gz - c.z), power: Math.min(0.75, 0.2 + (d + far / cut) * 0.13), worth: cut / (0.4 + d) / (0.4 + far) });
  }
  return list.sort((a, b) => b.worth - a.worth);
}
// Tries shots out in her head, a few at a time, so that no frame has to wait long. Ends with { angle, power }. skill: 0 shaky, 1 steady.
export function* think(game, skill = 0.6, random = Math.random) {
  const nudge = () => (random() + random() + random() - 1.5) * 2 * (0.024 - 0.02 * skill), shaky = s => ({ angle: s.angle + nudge(), power: Math.min(1, s.power * (1 + nudge() * 3)) });
  if (game.opening) return { angle: Math.atan2(game.balls[1 + game.balls.slice(1).reduce((m, b, i, l) => b.z < l[m].z ? i : m, 0)].x - game.balls[0].x, RACK - game.balls[0].z) + nudge() * 0.4, power: 0.94 + random() * 0.06 };
  const before = game.legal().map(b => b.n), mine = game.groups?.[game.turn], score = s => {
    const balls = copy(game.balls), r = run(balls, s.angle, s.power, 9); if (r.scratch) return -8; if (r.first === null || !before.includes(r.first)) return -5;
    if (r.potted.includes(8)) return before.length === 1 && before[0] === 8 ? 50 : -50; return r.potted.reduce((n, b) => n + (!mine || kind(b) === mine ? 6 : -4), 0);
  };
  let best = null, top = -1e9; const weigh = s => { const v = score(s) + (s.worth ?? 0); if (v > top) { top = v; best = s; } };
  for (const s of chances(game).slice(0, 9)) { weigh(s); yield; if (top >= 6) break; }
  if (top < 0) for (let i = 0; i < 28 && top < 0; i++) { weigh({ angle: random() * Math.PI * 2, power: 0.35 + random() * 0.3 }); yield; } // nothing on: anything that isn't a foul
  return { ...shaky(best), sure: top >= 6 };
}
