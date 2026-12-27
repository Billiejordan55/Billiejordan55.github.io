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
