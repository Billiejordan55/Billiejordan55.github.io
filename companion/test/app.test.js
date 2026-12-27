import test from 'node:test';
import assert from 'node:assert/strict';
import { quickMatch, cleanMove, LIBRARY, JOINTS } from '../src/moves.js';

test('plain commands are recognised and ordinary talk is not', () => {
  for (const [t, n] of [['Wave!', 'wave'], ['please raise your left hand', 'raise_left_hand'], ['Can you cross your arms?', 'cross_arms'], ['stop', 'STOP'], ['stand up', 'REST'], ['look sad', 'face_sad'], ['look up please', 'look_up'], ['sit down', 'sit']]) assert.equal(quickMatch(t), n, t);
  for (const t of ['I waved at a dog', 'the wave was huge', 'jump scares are cheap', 'can you wave with both hands slowly', 'should I dance at the wedding']) assert.equal(quickMatch(t), null, t);
});
test('every built-in move is valid', () => {
  for (const [n, m] of Object.entries(LIBRARY)) { const c = cleanMove(m); assert.equal(c.steps.length, m.steps.length, n); c.steps.forEach((s, i) => { assert.deepEqual(s.joints, m.steps[i].joints, n); assert.deepEqual(s.poses, m.steps[i].poses, n); }); }
});
test('bad movement data is made safe', () => {
  const c = cleanMove({ steps: [{ seconds: 'x', hold: 999, joints: [{ joint: 'head.turn', value: 900 }, { joint: 'nope', value: 1 }, { joint: 'head.nod', value: NaN }], poses: [{ slot: 'gaze', value: 'fist' }] }], repeat: 1e9, after: '?' });
  assert.deepEqual(c, { steps: [{ seconds: 0.6, hold: 20, joints: [{ joint: 'head.turn', value: JOINTS['head.turn'][1] }, { joint: 'head.nod', value: 0 }], poses: [] }], repeat: 12, after: 'rest' });
  assert.equal(cleanMove({ steps: [] }), null); assert.equal(cleanMove(null), null);
});
