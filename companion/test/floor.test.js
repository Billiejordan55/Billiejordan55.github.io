import test from 'node:test';
import assert from 'node:assert/strict';
import { isFree, keepOut, route, clearLine } from '../src/renderer/floor.js';

test('nobody can stand in the furniture or leave the room', () => {
  for (let x = -5; x <= 5; x += 0.23) for (let z = -5; z <= 6; z += 0.23) { const [a, b] = keepOut(x, z); assert.ok(isFree(a, b, 0.249), `${x},${z} -> ${a},${b}`); }
});
test('people are kept apart', () => { const [x, z] = keepOut(0.1, 0, 0.25, [{ x: 0, z: 0, r: 0.3 }]); assert.ok(Math.hypot(x, z) > 0.549); });
test('a walk goes round the furniture', () => {
  for (const [from, to] of [[[0, 0], [-2.55, 2.5]], [[2, 1], [3.5, -2]], [[-1.5, -1], [-2.2, -3]], [[-3.1, 1], [3.4, 3]], [[0, 0], [2.9, -0.7]]]) {
    let at = keepOut(...from); const path = route(from, to); assert.ok(path.length, `${from} to ${to}`);
    for (const p of path) { assert.ok(clearLine(at, p, 0.24), `${from} to ${to} at ${p}`); at = p; }
    const end = keepOut(...to); assert.ok(Math.hypot(at[0] - end[0], at[1] - end[1]) < 0.01);
  }
});
test('something that covers ground starts where it stays clear of furniture and people', async () => {
  const { runUp, clearLine } = await import('../src/renderer/floor.js'), RAD = Math.PI / 180, goes = [0, 2.5];
  const end = p => [p.x + Math.sin(p.turn * RAD) * 2.5, p.z + Math.cos(p.turn * RAD) * 2.5];
  const a = runUp({ x: 0, z: 0, turn: 0 }, goes, 1); assert.ok(Math.abs(a.x + 1.25) < 1e-9 && Math.abs(a.z) < 1e-9 && a.turn === 90);
  for (const at of [{ x: 0, z: -1.4, turn: 0 }, { x: 3, z: 0, turn: -90 }, { x: -2, z: 3, turn: 180 }]) { const p = runUp(at, goes, 1); assert.ok(p, JSON.stringify(at)); assert.ok(clearLine([p.x, p.z], end(p), 0.35)); assert.ok(Math.abs(p.turn - at.turn) <= 180); }
  const viewer = { x: 1.2, z: 0, r: 0.25 }, p = runUp({ x: 0, z: 0, turn: 90 }, goes, 0, [viewer]), [ex, ez] = end(p); for (let k = 0; k <= 1; k += 0.05) assert.ok(Math.hypot(p.x + (ex - p.x) * k - viewer.x, p.z + (ez - p.z) * k - viewer.z) > 0.7);
});

test('there is clear floor to lie on, from beside every seat', async () => {
  const { SEATS, clearFor, isFree } = await import('../src/renderer/floor.js');
  for (const box of [[-0.6, 0.6, -1.55, 0.35], [-0.45, 1.55, -0.35, 0.35], [-0.45, 0.45, -0.35, 1.5], [-0.7, 0.7, -1.05, 1.05]]) for (const s of SEATS) {
    const p = clearFor(s, box, [{ x: s.x + 0.6, z: s.z }]); assert.ok(p, s.id); const a = p.turn * Math.PI / 180;
    for (const l of [box[0] + 0.1, 0, box[1] - 0.1]) for (const f of [box[2] + 0.12, 0, box[3] - 0.12]) assert.ok(isFree(p.x + l * Math.cos(a) + f * Math.sin(a), p.z - l * Math.sin(a) + f * Math.cos(a), 0), `${s.id} ${box}`);
  }
});
