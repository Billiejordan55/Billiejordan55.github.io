import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Dog, askOfDog, DOG_ACTS, WIDE } from '../src/renderer/dog.js';
import { isFree } from '../src/renderer/floor.js';
import { system, DEFAULTS } from '../src/prompts.js';

const data = JSON.parse(fs.readFileSync(new URL('../web/dog/dog.json', import.meta.url)));
const dice = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const make = seed => new Dog(data, null, dice(seed)), mira = { x: 0, z: 0, y: 1.6, turn: 0 }, caller = { x: 0, z: 3, y: 1.5 };
const run = (d, seconds, world = { mira, caller }, each) => { for (let t = 0; t < seconds; t += 1 / 30) { d.update(1 / 30, world); each?.(t); } };

test('words meant for the dog reach her, and talk about her does not', () => {
  for (const [say, act] of Object.entries({ 'Ruby, sit!': 'sit', 'Ruby come here': 'here', 'here girl': 'here', 'lie down Ruby': 'lie', 'Ruby, give me your paw': 'paw', 'good girl Ruby': 'praise', 'can you pet Ruby?': 'pet', 'go pat the dog': 'pet', 'call Ruby over please': 'here', 'Ruby go to sleep': 'sleep', 'Ruby': 'look' })) assert.equal(askOfDog(say), act, say);
  for (const say of ['sit down', 'come here', 'is Ruby asleep?', 'I love Ruby', 'my dog used to sit on the couch', 'what breed is Ruby', "don't let Ruby sit there"]) assert.equal(askOfDog(say), null, say);
});
test('left to herself for ten minutes she stays off the furniture and out of Mira, and keeps finite', () => {
  for (const seed of [3, 11]) { const d = make(seed), poses = new Set(); let far = 0; run(d, 600, undefined, () => { poses.add(d.pose); far = Math.max(far, Math.hypot(d.x - 0.82, d.z - 0.2)); assert.ok(isFree(d.x, d.z, WIDE - 0.09), `${d.x} ${d.z}`); assert.ok(Math.hypot(d.x, d.z) > 0.4); });
    assert.ok(far > 1.5 && poses.size >= 4, `${far} ${[...poses]}`); for (const b of Object.values(d.w)) assert.ok(Number.isFinite(b.p.x + b.p.y + b.p.z + b.q.w)); }
});
test('she comes when called, sits facing them, and keeps to it', () => {
  const d = make(5); d.x = -3; d.z = 2.5; d.do('here'); run(d, 9); assert.equal(d.pose, 'sit'); assert.ok(Math.hypot(d.x - caller.x, d.z - caller.z) < 1.3);
  const off = Math.atan2(caller.x - d.x, caller.z - d.z) - d.turn; assert.ok(Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < 0.35, `${off}`);
});
test('a foot on the ground does not slide as she walks', () => {
  const d = make(7); run(d, 1); d.do('free'); run(d, 2.5); d.plan = []; d.walkTo([-2, 2.6], 0.75); let slid = 0, last = {};
  run(d, 4, undefined, () => { for (const [k, f] of Object.entries(d.feet)) { if (!f.going && last[k] && !last[k].going && d.pose === 'stand' && d.p.y.x > -0.04) slid = Math.max(slid, Math.hypot(f.x - last[k].x, f.z - last[k].z)); last[k] = { x: f.x, z: f.z, going: !!f.going }; } }); assert.ok(slid < 0.012, `${slid}`);
});
test('her paws rest on the floor and nothing of her goes under it, in every way of holding herself', () => {
  for (const pose of ['stand', 'sit', 'lie', 'sleep', 'bow']) { const d = make(2); d.decide = () => {}; d.pose = pose; run(d, 6); for (const k of ['finger_L', 'finger_R', 'toe_L', 'toe_R']) assert.ok(d.w[k].p.y > 0.015 && d.w[k].p.y < 0.085, `${pose} ${k} ${d.w[k].p.y}`); for (const [n, b] of Object.entries(d.w)) assert.ok(b.p.y > 0.004, `${pose} ${n} ${b.p.y}`); }
});
test('Mira is told about her only once she is there', () => {
  const s = { ...DEFAULTS }; assert.ok(!system(s, null).includes('Ruby')); const d = make(4); run(d, 1); assert.match(system(s, d.describe()), /Right now she is sitting, right beside you/); for (const a of DOG_ACTS) assert.match(a, /^[a-z]+$/);
});
