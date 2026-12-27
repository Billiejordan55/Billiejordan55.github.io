import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window ??= {};
const { POSES, STYLES, SHAPES, poseStep, fit, sizeOf, fileName } = await import('../web/photo.js');
const { cleanMove } = await import('../src/moves.js');

test('every pose uses joints and hand shapes she has, within their limits', () => {
  for (const id of Object.keys(POSES)) {
    const step = poseStep(id, 0, 1), safe = cleanMove({ steps: [step], after: 'hold' }).steps[0];
    assert.deepEqual(safe.joints, step.joints, id); assert.deepEqual(safe.poses, step.poses, id);
  }
});
test('a pose puts back whatever the last one moved', () => {
  const natural = Object.fromEntries(poseStep('natural').joints.map(j => [j.joint, j.value]));
  for (const id of Object.keys(POSES)) for (const j of Object.keys(POSES[id][1] ?? {})) assert.ok(j in natural, `${id}: ${j}`);
});
test('the frame keeps its shape inside the clear part of the window, and so does the file', () => {
  for (const [, ratio] of Object.values(SHAPES)) {
    const area = { left: 18, top: 18, width: 354, height: 500 }, r = fit(ratio, area), [w, h] = sizeOf(ratio, 2400);
    assert.ok(r.left >= 17.99 && r.top >= 17.99 && r.width <= 354.01 && r.height <= 500.01); assert.ok(Math.abs(r.width / r.height - ratio) < 1e-9); assert.ok(Math.abs(w / h - ratio) < 0.002); assert.equal(Math.max(w, h), 2400);
  }
});
test('file names are safe whatever she is called', () => {
  const at = new Date(2026, 11, 27, 9, 5, 3);
  assert.equal(fileName('Mira', at), 'mira-2026-12-27-090503.jpg'); assert.equal(fileName('../Zoë / K', at), 'zoë-k-2026-12-27-090503.jpg'); assert.equal(fileName('💫', at), 'photo-2026-12-27-090503.jpg');
});
test('the natural style changes nothing', () => assert.deepEqual(STYLES.natural[1], {}));
