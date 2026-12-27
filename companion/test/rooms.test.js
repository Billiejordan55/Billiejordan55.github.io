import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ROOMS, BOUNDS, roomAt } from '../src/renderer/room.js';
import { SEATS, isFree, route, routeRound, seatIn } from '../src/renderer/floor.js';
import { SPOTS, whichRoom, roomRules } from '../web/rooms.js';
import { PLACES } from '../web/touchables.js';

test('every room has its shapes and its pictures, inside its own walls', () => {
  for (const id in ROOMS) {
    const file = id === 'living' ? 'room' : id, [a, b, c, d] = ROOMS[id].box, { lo, size } = JSON.parse(fs.readFileSync(new URL(`../web/room/${file}.json`, import.meta.url)));
    assert.ok(lo[0] > a - 0.4 && lo[0] + size[0] < b + 0.4 && lo[2] > c - 0.4 && lo[2] + size[2] < d + 0.4, id); assert.ok(fs.existsSync(new URL(`../web/room/${file}.webp`, import.meta.url)), id);
  }
});
test('you can both walk from any room to any other, and stand clear of each other there', () => {
  for (const [id, s] of Object.entries(SPOTS)) {
    assert.equal(roomAt(s.her[0], s.her[1]), id); assert.equal(roomAt(s.you[0], s.you[1]), id); assert.ok(Math.hypot(s.her[0] - s.you[0], s.her[1] - s.you[1]) > 0.7, id);
    for (const who of ['her', 'you']) { assert.ok(isFree(s[who][0], s[who][1]), `${id} ${who}`); for (const o of Object.values(SPOTS)) { const way = route(o[who].slice(0, 2), s[who].slice(0, 2)), end = way.at(-1); assert.ok(end && Math.hypot(end[0] - s[who][0], end[1] - s[who][1]) < 0.15, `${o.to} to ${s.to}`); } }
  }
});
test('every seat is in a room and can be walked to', () => {
  for (const s of SEATS) { const front = [s.x + Math.sin(s.turn * Math.PI / 180) * 0.6, s.z + Math.cos(s.turn * Math.PI / 180) * 0.6]; assert.ok(roomAt(s.x, s.z), s.id); const end = route([0, 0], front).at(-1); assert.ok(Math.hypot(end[0] - s.x, end[1] - s.z) < 1.15, `${s.id} ${end}`); }
  for (const id in ROOMS) assert.ok(seatIn(id, { x: 0, z: 0 }), id);
  for (const it of PLACES.home) for (const id of it.sit ?? []) assert.ok(SEATS.some(s => s.id === id), id);
});
test('nobody walks out of the flat', () => { for (const [x, z] of [[BOUNDS[0] - 1, 0], [BOUNDS[1] + 1, 0], [-6, 7], [6, 7], [0, 9.5]]) assert.ok(!isFree(x, z)); });
test('asking to go to a room is understood, and talking about one is not', () => {
  for (const [t, id] of [["let's go to the kitchen", 'kitchen'], ['go to the bedroom', 'bedroom'], ['Mira, come out on the balcony with me', 'balcony'], ['Can we go to the games room?', 'games'], ['back to the living room', 'living'], ['show me the kitchen', 'kitchen'], ['meet me in the kitchen', 'kitchen'], ['I love the balcony', null], ['the kitchen', null], ['who cleans the kitchen', null], ['go to the beach', null], ["let's play pool", null]]) assert.equal(whichRoom(t), id, t);
});
test('she knows which room each of you is in', () => { assert.match(roomRules('kitchen', 'bedroom'), /You are in the kitchen.*The user is in the bedroom/s); assert.doesNotMatch(roomRules('living'), /The user is in/); });
test('somebody standing in a narrow way is walked round', () => {
  const way = routeRound([6.95, -2.95], [0, 0], 0.25, [{ x: 6.26, z: -2.95 }]), end = way.at(-1); assert.ok(Math.hypot(end[0], end[1]) < 0.1); assert.ok(isFree(6.26, -2.95));
});
