import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { setFloor, isFree, route, clearLine, groundAt, onGround } from '../src/renderer/floor.js';
import { FLOOR, HITCHED, BRIDGE, JETTY, RUIN, GROVE, TAVERN, ground, slope, inTavern, whereabouts, ROADS } from '../src/renderer/land.js';
import { gaitAt, ROOM } from '../src/renderer/horse.js';
import { Quests, QUESTS, heading } from '../web/quests.js';
import { asked, ACTIVITIES } from '../web/activities.js';
import { whereTo, placeRules } from '../web/outings.js';

const world = f => { setFloor(FLOOR); try { return f(); } finally { setFloor(); } }, near = (p, [x, z], d = 0.6) => p.length && Math.hypot(p.at(-1)[0] - x, p.at(-1)[1] - z) < d;
test('everywhere worth going can be walked to, and ridden to outdoors', () => world(() => {
  const spots = { tavern: [0, -15], board: [-3.5, -8.7], bridge: [BRIDGE.x, BRIDGE.z], jetty: [JETTY.end + 1, JETTY.z], ruin: [RUIN.x, RUIN.z], shrine: [GROVE.x, GROVE.z] };
  for (const [name, p] of Object.entries(spots)) { const way = route([0, 0], p, 0.24); assert.ok(near(way, p), name); let a = [0, 0]; for (const b of way) { assert.ok(clearLine(a, b, 0.2), `${name}: ${a} to ${b}`); a = b; } }
  for (const name of ['bridge', 'ruin', 'shrine']) assert.ok(near(route([HITCHED[0].x, HITCHED[0].z + 1], spots[name], ROOM), spots[name]), `on horseback to the ${name}`);
  for (const h of HITCHED) assert.ok(isFree(h.x, h.z, ROOM)); for (const s of FLOOR.seats) assert.ok(near(route([0, 0], [s.x, s.z], 0.24), [s.x, s.z], 0.8), s.id);
}));
test('nobody walks into the lake, and the roads are gentle', () => world(() => {
  assert.ok(!isFree(-84, 44)); assert.ok(isFree(BRIDGE.x, BRIDGE.z, ROOM)); assert.ok(ROADS.length > 2);
  for (const [x, z] of [[0, 0], [0, -17], [-3.5, -9]]) { assert.ok(Math.abs(ground(x, z)) < 0.05); assert.ok(Math.hypot(...slope(x, z)) < 0.05); }
}));
test('a click finds the hill it lands on, and the flat floor at home', () => {
  assert.deepEqual(onGround({ x: 0, y: 2, z: 0 }, { x: 0, y: -1, z: 0 }), { x: 0, y: 0, z: 0 }); assert.equal(onGround({ x: 0, y: 2, z: 0 }, { x: 0, y: 1, z: 0 }), null); assert.equal(groundAt(95, -62), 0);
  world(() => { const p = onGround({ x: 60, y: 14, z: -40 }, { x: 0.82, y: -0.12, z: -0.56 }); assert.ok(p && Math.abs(p.y - groundAt(p.x, p.z)) < 0.05); });
});
test('places have names she can use', () => { assert.ok(inTavern(TAVERN.door, -15)); assert.match(whereabouts(0, -15), /Drowsy Griffin/); assert.match(whereabouts(RUIN.x, RUIN.z), /watchtower/); assert.match(whereabouts(BRIDGE.x, BRIDGE.z), /bridge/); assert.equal(heading({ x: 0, z: 0 }, RUIN), 'north-east'); assert.equal(heading({ x: 0, z: 0 }, JETTY), 'south-west'); assert.equal(heading({ x: 0, z: 0 }, GROVE), 'south'); });
test('the gaits run into each other', () => { for (let p = 0.2, was = gaitAt(0.1); p < 9; p += 0.1) { const g = gaitAt(p); for (const k of ['down', 'beat', 'lift']) assert.ok(g[k] > 0 && Math.abs(g[k] - was[k]) < 0.08, `${k} at ${p}`); was = g; } });

test('every quest can be finished once, and pays once', () => {
  const paid = [], q = new Quests({ earn: (n, id) => paid.push([id, n]) });
  for (const id of Object.keys(QUESTS)) { assert.ok(q.take(id)); assert.match(q.describe({ x: 0, z: 0 }), new RegExp(QUESTS[id].name)); for (let n = 0; q.on && n < 20; n++) { const t = q.things[0], got = q.do(t.i); assert.ok(got.line); assert.equal(q.do(99), null); } assert.ok(!q.take(id)); }
  assert.deepEqual(paid, Object.entries(QUESTS).map(([id, k]) => [id, k.coins])); assert.ok(q.finished); assert.match(q.describe({ x: 0, z: 0 }), /every quest/);
});
test('what quests ask for can be reached', () => world(() => { for (const [id, q] of Object.entries(QUESTS)) for (const s of q.steps) for (const t of s.things) { const e = route([0, 0], [t.x, t.z], 0.24).at(-1); assert.ok(Math.hypot(e[0] - t.x, e[1] - t.z) < 2.4, `${id}: ${s.goal}`); } }));
test('quests are kept, and a damaged one is put right', async () => {
  let kept = { on: 'petals', step: 0, got: [1], done: ['letter', 'gone'] }; const doc = { set: async v => { kept = v; } }, first = async () => ({ exists: true, data: () => structuredClone(kept) });
  const q = new Quests(); await q.open(doc, first); assert.equal(q.things.length, 2); assert.deepEqual(q.state.done, ['letter']); q.do(0); assert.deepEqual(kept.got, [1, 0]);
  kept = { on: 'dragon', step: 4 }; const r = new Quests(); await r.open(doc, first); assert.equal(r.on, null); assert.equal(r.left.length, 3);
  const lost = new Quests(); await lost.open(doc, async () => { throw new Error('offline'); }); assert.ok(lost.ready); lost.take('letter'); assert.equal(kept.on, 'dragon');
});

test('plain requests in chat start things here', () => {
  for (const [t, id] of [["let's ride", 'ride'], ['can we ride the horses?', 'ride'], ["Let's go for a ride", 'ride'], ['saddle up', 'ride'], ["let's go to the tavern", 'tavern'], ['read the notice board', 'board'], ["let's find a quest", 'board'], ["let's watch a movie", 'movie']]) assert.equal(asked(t)?.id, id, t);
  for (const t of ['I rode a horse yesterday', 'do you like horses', 'the tavern was nice', 'my ride is here']) assert.equal(asked(t), null, t);
  assert.equal(whereTo("let's go to Hollowmere"), 'adventure'); assert.equal(whereTo("let's go to the adventure world"), 'adventure');
  const rules = placeRules('adventure'); for (const id of ['ride', 'tavern', 'board']) { assert.ok(ACTIVITIES[id].place === 'adventure'); assert.ok(rules.includes(`[[do: ${id}]]`)); } assert.ok(!/Mira/.test(rules)); assert.ok(!placeRules('home').includes('[[do: ride]]'));
});
test('every file of the world is there', () => { for (const f of ['village.json', 'village-light.webp', 'village-sun.webp', 'ground-light.webp', 'ground-sun.webp', 'surfaces.webp', 'surfaces-phone.webp', 'surfaces-bumps.webp', 'surfaces-bumps-phone.webp', 'sky.webp', 'leaves.webp', 'horse.json', 'horse-phone.json', 'coat.webp', 'coat-normal.webp', 'strands.webp', 'run.json']) assert.ok(existsSync(new URL(`../web/adventure/${f}`, import.meta.url)), f); const run = JSON.parse(readFileSync(new URL('../web/adventure/run.json', import.meta.url))); assert.equal(Buffer.from(run.data, 'base64').length, run.clip[0] * 159 * 2); });
