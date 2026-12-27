import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Walker, askedToWalk, from, EMOTES } from '../src/renderer/you.js';
import { LIBRARY, isRecorded, quickMatch } from '../src/moves.js';
import { isFree, setFloor, SEATS, BLOCKS } from '../src/renderer/floor.js';

const stand = (x, z, turn) => ({ base: { 'body.x': x, 'body.z': z, 'body.turn': turn }, busy: false, unwind() {} });
const walk = (w, seconds, others = [], each = () => {}) => { for (let t = 0; t < seconds; t += 1 / 60) { w.update(1 / 60, others); each(); } };
test('a walk across the room arrives, faces the right way and never enters the furniture', () => {
  const w = new Walker(stand(0, 0, 0)); let done = 0; w.goTo(-2.55, 2.6, { face: 90, then: () => { done++; } });
  let last = [w.x, w.z]; walk(w, 8, [], () => { assert.ok(isFree(w.x, w.z, 0.2)); assert.ok(Math.hypot(w.x - last[0], w.z - last[1]) < 0.06); last = [w.x, w.z]; });
  assert.equal(done, 1); assert.ok(Math.hypot(w.x + 2.55, w.z - 2.6) < 0.1);
});
test('two people never stand inside each other, and a blocked walk ends', () => {
  const w = new Walker(stand(0, 2, 180)), her = { x: 0, z: 0, r: 0.22 }; let done = 0; w.goTo(0, 0, { then: () => { done++; } });
  walk(w, 6, [her], () => assert.ok(Math.hypot(w.x, w.z) > 0.4)); assert.equal(done, 1); assert.equal(w.going, false);
});
test('someone standing halfway is walked round, not taken for the end of the way', () => {
  const w = new Walker(stand(0, 2, 180)), other = { x: 0, z: 0.8, r: 0.22 }; let done = 0; w.goTo(0, -0.4, { then: () => { done++; } });
  walk(w, 12, [other]); assert.equal(done, 1); assert.ok(Math.hypot(w.x, w.z + 0.4) < 0.1, `${w.x} ${w.z}`);
});
test('steering against a wall stops there', () => { const w = new Walker(stand(3, 4.3, 90)); w.steer = { turn: 90, speed: 2.9 }; walk(w, 3); assert.ok(w.x < 3.77 && w.x > 3.7); });
test('a move written for the middle of the room starts from where she is, and ends there', () => {
  const at = stand(2, 1, 90), hug = from(at, LIBRARY.hug), end = hug.steps.at(-1).joints, get = (s, j) => s.joints.find(x => x.joint === j)?.value;
  assert.ok(Math.abs(get(hug.steps[0], 'body.x') - 2.5) < 1e-9 && Math.abs(get(hug.steps[0], 'body.z') - 1) < 1e-9); // she faces +x, so half a metre ahead is +x
  assert.equal(end.find(j => j.joint === 'body.x').value, 2); const spin = from(at, LIBRARY.spin); assert.equal(get(spin.steps[0], 'body.turn'), 450); assert.equal(get(spin.steps.at(-1), 'body.turn'), 450);
  assert.equal(from(at, LIBRARY.bow), LIBRARY.bow); assert.equal(get(from(at, LIBRARY.turn_around).steps[0], 'body.turn'), 270);
});
test('asking her to follow, wait or come over is understood, and ordinary talk is not', () => {
  for (const [t, n] of [['follow me', 'follow'], ['Hey, follow me please', 'follow'], ['stay here', 'stay'], ['stop following me', 'stay'], ['come here!', 'come_closer'], ['wave', null], ['come here often?', null], ['do they follow me', null], ['stay happy', null]]) assert.equal(askedToWalk(t), n, t);
  assert.equal(quickMatch('stop'), 'STOP');
});
test('both characters have every recording that has to be there', () => {
  for (const who of ['man', 'woman']) {
    const f = JSON.parse(fs.readFileSync(new URL(`../web/you/${who}-motions.json`, import.meta.url))), g = JSON.parse(fs.readFileSync(new URL(`../web/you/${who}.json`, import.meta.url)));
    for (const n of ['walk_neutral_01', 'run_neutral_01', 'sit_down_chair_01', 'sit_stand_up_chair_01', 'sit_chair_idle_relaxed_01', 'idle_neutral_01', 'idle_breathe_02', 'gestic_talk_neutral_01', 'gestic_listen_neutral_01']) assert.ok(f.clips[n], `${who} ${n}`);
    assert.ok(f.clips.run_neutral_01[3] > 1.5); for (const b of [...f.bones, 'LeftEye', 'RightEye']) assert.ok(g.nodes.some(n => n.name === b), `${who} ${b}`);
  }
  for (const e of Object.keys(EMOTES)) assert.ok(LIBRARY[e] || isRecorded(e), e);
});
test('another place brings its own floor and seats, and the apartment comes back', () => {
  setFloor({ blocks: { table: [-1, 1, -1, 1] }, bounds: [-10, 10, -10, 10], seats: [] }); assert.ok(isFree(8, 8) && !isFree(0, 0)); assert.equal(SEATS.length, 0);
  const w = new Walker(stand(-3, 0, 0)); w.goTo(3, 0); walk(w, 8, [], () => assert.ok(isFree(w.x, w.z, 0.2))); assert.ok(Math.abs(w.x - 3) < 0.1);
  setFloor(); assert.ok(BLOCKS.sofa && SEATS.some(s => s.id === 'bed-left') && !isFree(9, 9));
});
