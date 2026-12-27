// Star Drift, the red arcade machine: a small space shooter. The game itself and how Mira plays it. It is drawn by renderer/arcades.js; the turns are in arcadegame.js.
// Measured in the dots of the old screen, x to the right and y down.
export const W = 176, H = 124, SHIP_Y = 110;
const COLS = 7, SPEED = 130, HOLD = 0.27, STEP = 1 / 60, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export class Drift {
  constructor(random = Math.random) { this.random = random; this.score = 0; this.lives = 3; this.wave = 0; this.t = 0; this.x = this.to = W / 2; this.over = false; this.safe = 1.2; this.reload = 0; this.shots = []; this.bombs = []; this.bangs = []; this.rest = 0; this.heard = []; this.next(); }
  next() {
    this.wave++; this.foes = []; const rows = Math.min(4, 2 + Math.ceil(this.wave / 2)); for (let r = 0; r < rows; r++) for (let c = 0; c < COLS; c++) this.foes.push({ c, r, x: 0, y: 0, dive: null });
    this.all = this.foes.length; this.at = { x: 27, y: 20 }; this.way = 1; this.bomb = 1.5; this.diver = 4; this.shots = []; this.told = 2; this.line(); // told: how long the wave's number shows
  }
  line() { for (const f of this.foes) if (!f.dive) { f.x = this.at.x + f.c * 17; f.y = this.at.y + f.r * 12; } }
  bang(x, y, colour, size = 1) { this.bangs.push({ x, y, colour, size, t: 0 }); }
  hurt() { this.bang(this.x, SHIP_Y, '#8dffb0', 2.2); this.heard.push('hurt'); this.lives--; this.safe = 1.8; this.bombs = []; if (this.lives <= 0) this.over = true; }
  update(dt) { for (this.rest = Math.min(this.rest + dt, 0.12); this.rest >= STEP; this.rest -= STEP) this.step(); }
  step() {
    const dt = STEP, w = this.wave, some = this.random; this.t += dt; this.told -= dt; for (const b of this.bangs) b.t += dt; this.bangs = this.bangs.filter(b => b.t < 0.45); if (this.over) return;
    this.safe -= dt; this.x += clamp(clamp(this.to, 9, W - 9) - this.x, -SPEED * dt, SPEED * dt);
    if ((this.reload -= dt) <= 0) { this.shots.push({ x: this.x, y: SHIP_Y - 5 }); this.reload = HOLD; this.heard.push('shot'); }
    // The rows march sideways, faster as they thin out, and come a little lower at each edge.
    const lined = this.foes.filter(f => !f.dive); if (lined.length) { const left = Math.min(...lined.map(f => f.x)), right = Math.max(...lined.map(f => f.x)); if (this.way > 0 ? right > W - 9 : left < 9) { this.way *= -1; this.at.y += 4; } this.at.x += this.way * (11 + w * 3 + (1 - this.foes.length / this.all) * 26) * dt; }
    this.line();
    if ((this.diver -= dt) <= 0) { const f = lined[Math.floor(some() * lined.length)]; if (f) f.dive = { t: 0, x: f.x, y: f.y, to: this.x }; this.diver = Math.max(1.1, 4.4 - w * 0.5) * (0.7 + some() * 0.6); }
    for (const f of this.foes) if (f.dive) { const d = f.dive; d.t += dt; f.y = d.y + d.t * (34 + w * 5); f.x = clamp(d.x + (d.to - d.x) * Math.min(1, d.t / 1.6) + Math.sin(d.t * 5) * 9, 6, W - 6); if (f.y > H + 6) f.dive = null; } // back to its place
    if ((this.bomb -= dt) <= 0 && this.foes.length) { const f = this.foes[Math.floor(some() * this.foes.length)]; this.bombs.push({ x: f.x, y: f.y + 5 }); this.bomb = Math.max(0.3, 1.25 - w * 0.13) * (0.6 + some() * 0.8); }
    for (const s of this.shots) { s.y -= 165 * dt; const f = this.foes.find(f => Math.abs(f.x - s.x) < 7 && Math.abs(f.y - s.y) < 6); if (f) { s.y = -99; this.foes.splice(this.foes.indexOf(f), 1); this.score += (4 - f.r) * 10 * (f.dive ? 2 : 1); this.bang(f.x, f.y, FOES[f.r % 3]); this.heard.push('hit'); } } this.shots = this.shots.filter(s => s.y > 12);
    for (const b of this.bombs) { b.y += (44 + w * 5) * dt; if (this.safe <= 0 && Math.abs(b.x - this.x) < 7.5 && Math.abs(b.y - SHIP_Y) < 5) { this.hurt(); break; } } this.bombs = this.bombs.filter(b => b.y < H);
    if (this.over) return; const hit = this.safe <= 0 && this.foes.find(f => Math.abs(f.x - this.x) < 11 && Math.abs(f.y - SHIP_Y) < 8); if (hit) { this.foes.splice(this.foes.indexOf(hit), 1); this.bang(hit.x, hit.y, FOES[hit.r % 3]); this.hurt(); if (this.over) return; }
    if (lined.some(f => f.y > SHIP_Y - 14)) { this.at.y = 20; this.hurt(); if (this.over) return; }
    if (!this.foes.length) { this.score += 50 * w; this.heard.push('wave'); this.next(); }
  }
}
export const FOES = ['#ff4d8d', '#ffd45e', '#5fe6ff'];

// Mira at the stick. She looks up a few times a second, gets out of the way of what she has noticed, and otherwise lines up a shot. skill: 0 to 1.
export class Pilot {
  constructor(skill = 0.6, random = Math.random) { this.skill = skill; this.random = random; this.wait = 0; this.missed = new WeakSet(); this.seen = new WeakSet(); }
  play(g, dt) {
    if ((this.wait -= dt) > 0) return; this.wait = 0.24 - this.skill * 0.14;
    const near = [...g.bombs, ...g.foes.filter(f => f.dive)].filter(b => { if (!this.seen.has(b)) { this.seen.add(b); if (this.random() > 0.8 + this.skill * 0.17) this.missed.add(b); } return b.y > SHIP_Y - 46 && b.y < SHIP_Y + 6 && !this.missed.has(b); }), risk = x => near.reduce((n, b) => n + Math.max(0, 15 - Math.abs(b.x - x)) * (1 + (b.y - SHIP_Y + 46) / 30), 0);
    const target = [...g.foes].sort((a, b) => Math.abs(a.x - g.x) - Math.abs(b.x - g.x))[0], aim = target ? target.x + g.way * 6 + (this.random() - 0.5) * (14 - 10 * this.skill) : W / 2; let best = g.x, least = Infinity;
    for (let x = 10; x <= W - 10; x += 6) { const worth = risk(x) * 3 + Math.abs(x - aim) * 0.35 + Math.abs(x - g.x) * 0.1; if (worth < least) { least = worth; best = x; } } g.to = best;
  }
}
