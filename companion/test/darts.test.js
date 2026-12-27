import test from 'node:test';
import assert from 'node:assert/strict';
import { Count, NUMBERS, aimed, bed, hit, sway, target } from '../web/darts.js';
const seeded = (s = 7) => () => (s = (s * 16807) % 2147483647) / 2147483647;

test('every bed scores what it says', () => {
  for (const n of NUMBERS) for (const t of [1, 2, 3]) assert.equal(hit(...bed(n, t)).points, n * t, `${n} x${t}`); assert.equal(hit(0, 0).points, 50); assert.equal(hit(0, 0.01).points, 25); assert.equal(hit(0.18, 0).points, 0);
  assert.equal(hit(0.05, 0).value, 6); assert.equal(hit(-0.05, 0).value, 11); assert.equal(hit(0, -0.05).value, 3); assert.equal(hit(-0.001, 0.05).value, 20);
});
test('three darts a turn, going below puts the turn back, and exactly nothing wins', () => {
  const g = new Count(); for (let i = 0; i < 3; i++) g.throw(...bed(20, 3)); assert.deepEqual([g.left.you, g.turn], [121, 'her']); g.turn = 'you'; g.left.you = 30; g.throw(...bed(20)); const r = g.throw(...bed(11)); assert.ok(r.bust && r.over); assert.deepEqual([g.left.you, g.turn], [30, 'her']);
  g.left.her = 5; assert.ok(g.throw(...bed(5)).over); assert.equal(g.winner, 'her');
});
test('she aims at something that never goes below, and her games end in a fair number of turns', () => {
  for (let n = 1; n <= 301; n++) { const [v, t] = target(n); assert.ok(v * t <= n && hit(...bed(v, t)).points === v * t, String(n)); }
  let most = 0, all = 0; for (let s = 1; s < 40; s++) { const g = new Count('her'), r = seeded(s * 97); let turns = 0; while (!g.winner && turns < 80) { g.turn = 'her'; turns++; let o; do o = g.throw(...aimed(g.left.her, 0.021, r)); while (!o.over); } most = Math.max(most, turns); all += turns; }
  console.log('turns on average', all / 39, 'at most', most); assert.ok(most < 60 && all / 39 > 5 && all / 39 < 14);
});
test('a hand settles before it tires', () => { const far = t => { let m = 0; for (let s = 0; s < 40; s++) m = Math.max(m, Math.hypot(...sway(t, s))); return m; }; assert.ok(far(0) > 0.03 && far(2.5) < 0.016 && far(8) > far(3)); });
