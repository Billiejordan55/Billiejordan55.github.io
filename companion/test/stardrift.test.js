import test from 'node:test';
import assert from 'node:assert/strict';
import { Drift, H, Pilot, SHIP_Y, W } from '../web/stardrift.js';
const seeded = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
const round = (s, skill) => { const g = new Drift(seeded(s * 77)), p = new Pilot(skill, seeded(s * 31)); while (!g.over && g.t < 600) { p.play(g, 1 / 60); g.step(); } return g; };

test('shooting scores, a cleared wave brings the next, and three hits end it', () => {
  const g = new Drift(seeded(3)); g.foes = [{ c: 3, r: 0, x: 0, y: 0, dive: null }]; g.bomb = g.diver = 99; for (let i = 0; i < 1200 && g.wave === 1; i++) { g.to = g.foes[0]?.x ?? g.x; g.step(); } assert.equal(g.wave, 2); assert.equal(g.score, 40 + 50); assert.ok(g.foes.length > 10);
  for (let i = 0; i < 3; i++) { assert.equal(g.lives, 3 - i); g.safe = 0; g.bombs = [{ x: g.x, y: SHIP_Y - 1 }]; g.step(); } assert.ok(g.over); const was = g.score; for (let i = 0; i < 60; i++) g.step(); assert.equal(g.score, was);
});
test('the ship stays on the screen and time that stood still is not made up for', () => { const g = new Drift(seeded(1)); g.to = 999; g.update(30); assert.ok(g.t < 0.2); for (let i = 0; i < 200; i++) g.step(); assert.ok(g.x <= W && g.shots.every(s => s.y < H)); });
test('Mira’s rounds are over in a minute or two, at a score that can be beaten', () => {
  const l = []; for (let s = 1; s < 40; s++) { const g = round(s, 0.5); assert.ok(g.over); l.push([g.t, g.score]); } const mid = i => l.map(x => x[i]).sort((a, b) => a - b)[19]; assert.ok(mid(0) > 20 && mid(0) < 80, String(mid(0))); assert.ok(mid(1) > 800 && mid(1) < 4000, String(mid(1))); assert.ok(Math.max(...l.map(x => x[0])) < 200);
});
