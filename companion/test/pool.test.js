import test from 'node:test';
import assert from 'node:assert/strict';
import { Eight, MOUTHS, R, SIDE, END, chances, copy, kind, moving, place, rack, run, sight, step, strike, think } from '../web/pool.js';

const seeded = (s = 7) => () => (s = (s * 16807) % 2147483647) / 2147483647, all = g => { let r; const it = think(g, 0.6, g.random); do r = it.next(); while (!r.done); return r.value; };
const only = (...list) => rack(seeded()).map(b => { const p = list.find(l => l[0] === b.n); return p ? { ...b, x: p[1], z: p[2] } : { ...b, on: b.n === 0 && !!p }; });
const game = (balls, extra = {}) => Object.assign(new Eight('you', seeded()), { balls, opening: false }, extra);

test('the rack has fifteen balls that don’t overlap, with the eight in the middle', () => {
  const b = rack(seeded()); assert.deepEqual(b.map(b => b.n), [...Array(16).keys()]); for (const p of b) for (const q of b) if (p !== q) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) >= 2 * R - 1e-6);
  assert.ok(Math.abs(b[8].x) < 1e-6);
});
test('balls stop, stay on the table, and a break spreads them', () => {
  for (let s = 1; s < 9; s++) { const b = rack(seeded(s)), was = copy(b); run(b, (s - 4) * 0.004, 1, 30); assert.ok(!moving(b)); for (const p of b) if (p.on) assert.ok(Math.abs(p.x) <= SIDE && Math.abs(p.z) <= END, `${p.n} ${p.x} ${p.z}`); assert.ok(b.filter((p, i) => !p.on || Math.hypot(p.x - was[i].x, p.z - was[i].z) > 0.1).length > 8); }
});
test('a straight shot goes in, a softer hit moves less, and a full hit passes the speed on', () => {
  for (const [px, pz] of MOUTHS) { const l = Math.hypot(px, pz), b = only([0, px / l * -0.3, pz / l * -0.3], [3, 0, 0]), r = run(b, Math.atan2(px, pz), 0.5); assert.equal(r.first, 3); assert.deepEqual(r.potted, [3], `${px} ${pz}`); }
  const far = p => { const b = only([0, 0, -0.9]); run(b, 0, p); return b[0].z; }; assert.ok(far(0.1) < far(0.22));
  const b = only([0, 0, -0.2], [1, 0, 0]); strike(b, 0, 0.4); while (!b[1].vz) step(b); assert.ok(b[1].vz > b[0].vz * 5);
});
test('the line shows the ball that is really hit first', () => { const b = rack(seeded(3)); run(b, 0.01, 1); if (!b[0].on) { b[0].on = true; [b[0].x, b[0].z] = place(b, 0, 0); } for (let a = 0; a < 6.2; a += 0.37) { const s = sight(b, a), r = run(copy(b), a, 0.6); if (s.hit) assert.equal(r.first, s.hit.n); } });
test('sides are taken by the first ball in after the break, and then a pot of your own goes on', () => {
  const g = game(only([0, 0, 0], [3, 0.2, 0.2], [10, -0.2, 0.2], [8, 0, 0.8])); let r = g.judge({ first: 10, potted: [10], scratch: false }, [3, 10]); assert.deepEqual(g.groups, { you: 'stripes', her: 'solids' }); assert.ok(r.again && r.took === 'stripes' && g.turn === 'you');
  r = g.judge({ first: 3, potted: [], scratch: false }, [10]); assert.ok(r.foul && r.wrong && g.turn === 'her' && g.free);
  g.balls[0].on = false; r = g.judge({ first: 3, potted: [3], scratch: true }, [3]); assert.ok(r.foul && !r.again && g.balls[0].on && g.turn === 'you');
  r = g.judge({ first: null, potted: [], scratch: false }, [10]); assert.ok(r.foul);
});
test('the eight wins at the end, loses before it, and goes back on the break', () => {
  const at = () => only([0, 0, 0], [3, 0.2, 0.2], [8, 0, 0.8]), groups = { you: 'solids', her: 'stripes' };
  let g = game(at(), { groups }); assert.equal(g.judge({ first: 8, potted: [8], scratch: false }, [8]).won, 'you'); g = game(at(), { groups }); assert.equal(g.judge({ first: 8, potted: [8], scratch: true }, [8]).won, 'her');
  g = game(at(), { groups }); assert.equal(g.judge({ first: 3, potted: [8], scratch: false }, [3]).won, 'her');
  g = new Eight('you', seeded()); g.balls[8].on = false; assert.equal(g.judge({ first: 1, potted: [8], scratch: false }, g.balls.map(b => b.n)).won, null); assert.ok(g.balls[8].on);
});
test('she finds an easy pot, never plans to touch the wrong ball when she can help it, and whole games end', () => {
  const easy = game(only([0, 0, 0.3], [3, 0.3, 0.68], [10, -0.4, 0.1], [8, 0, -0.8]), { groups: { you: 'solids', her: 'stripes' } }); assert.ok(chances(easy).length); assert.ok(all(easy).sure);
  let shots = 0, pots = 0, fouls = 0; for (let s = 1; s < 6; s++) { const g = new Eight('you', seeded(s * 31)); let n = 0; for (; g.winner === null && n < 160; n++) { const before = g.legal().map(b => b.n), t = all(g), r = g.judge(run(g.balls, t.angle, t.power, 30), before); shots++; pots += r.potted.length; fouls += r.foul; } assert.ok(g.winner, `game ${s} went on for ${n} shots`); }
  console.log(`shots ${shots}, pots ${pots}, fouls ${fouls}`); assert.ok(pots / shots > 0.2 && pots / shots < 0.85); assert.ok(fouls / shots < 0.25);
});
