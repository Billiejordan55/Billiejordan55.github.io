import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { setFloor, isFree, keepOut, route, SEATS } from '../src/renderer/floor.js';
import { FLOOR as BEACH } from '../src/renderer/beach.js';
import { FLOOR as CAFE } from '../src/renderer/cafe.js';
import { whereTo, placeRules, OUT } from '../web/outings.js';

for (const [id, floor] of Object.entries({ beach: BEACH, cafe: CAFE })) test(`people can stand, walk and sit at the ${id}`, () => {
  setFloor(floor);
  try {
    assert.ok(isFree(0, 0, 0.3), 'where Mira arrives'); assert.ok(isFree(-0.55, 1.7, 0.25), 'where the user arrives');
    const [x0, x1, z0, z1] = floor.bounds; for (let x = x0 - 1; x < x1 + 1; x += 0.37) for (let z = z0 - 1; z < z1 + 1; z += 0.37) { const [a, b] = keepOut(x, z); assert.ok(isFree(a, b, 0.249), `${x},${z} -> ${a},${b}`); }
    assert.equal(SEATS.length, floor.seats.length);
    for (const s of SEATS) { const t = s.turn * Math.PI / 180; assert.ok(route([-0.55, 1.7], [s.x + Math.sin(t) * 0.55, s.z + Math.cos(t) * 0.55]).length, s.id); }
  } finally { setFloor(); }
  assert.ok(!isFree(0, -2.2), 'the sofa is back');
});
test('every picture a place asks for is there', () => {
  for (const id of ['beach', 'cafe']) for (const [, file] of readFileSync(new URL(`../src/renderer/${id}.js`, import.meta.url), 'utf8').matchAll(/get\('([\w-]+\.webp)'/g)) assert.ok(existsSync(new URL(`../web/${id}/${file}`, import.meta.url)), `${id}/${file}`);
});
test('plain requests to go somewhere are understood', () => {
  for (const [text, id] of [["let's go to the beach", 'beach'], ['Take me to the beach!', 'beach'], ['can we go to the rooftop café?', 'cafe'], ['go to the cafe', 'cafe'], ["Let's go home", 'home'], ['go home', 'home'], ['ok Mira, let’s head back to the apartment', 'home'], ['wanna go to the seaside together?', 'beach'], ['the beach please', 'beach'], ['beach', 'beach']]) assert.equal(whereTo(text), id, text);
});
test('talk about places is left to her', () => {
  for (const text of ['I went to the beach yesterday', 'do you like the beach', "let's not go to the beach", 'my home is far away', "let's go to the beach tomorrow", 'the cafe was closed', "I'm going home from work", 'go to sleep']) assert.equal(whereTo(text), null, text);
});
test('she knows where she is, and where she is going', () => {
  assert.match(placeRules('home'), /in your apartment/); assert.match(placeRules('beach'), /beach, a few minutes before sunset/); assert.match(placeRules('home', 'cafe'), /on your way there/);
  for (const id in OUT) assert.ok(placeRules('home').includes(`[[go: ${id}]]`));
});
