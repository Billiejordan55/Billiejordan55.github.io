import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PLACES, PIECES, THINGS, PEOPLE } from '../web/touchables.js';
import { OTHER, FLOORS, boxAt, dissolved } from '../web/renderer/reach.js';
import { LIBRARY } from '../web/moves.js';
import { ACTIVITIES } from '../web/activities.js';
import { openSides } from '../web/renderer/room.js';
import { VISIBLE } from '../web/renderer/props.js';

const all = [...Object.values(PLACES).flat(), ...Object.entries(PIECES).map(([id, i]) => ({ id, ...i })), ...Object.values(PEOPLE), ...Object.values(OTHER), ...Object.values(FLOORS)];
test('everything that can be clicked has something to do and something to say', () => {
  for (const i of [...all, ...Object.values(THINGS)]) {
    assert.ok(i.what, i.id); if (i.start) { assert.ok(ACTIVITIES[i.start], `${i.id} starts ${i.start}`); continue; } if (i.record) continue;
    assert.ok(i.lines.length >= 2, i.id); assert.ok(i.moves.length, i.id); for (const l of i.lines) assert.ok(l.length < 100, l);
    for (const m of [...i.moves, ...(i.enoughMoves ?? [])]) assert.ok(LIBRARY[m], `${i.id}: ${m}`);
  }
  for (const id of VISIBLE.pieces) assert.ok(PIECES[id], `${id} from the store can't be clicked`);
  for (const l of Object.values(PLACES)) assert.equal(new Set(l.map(i => i.id)).size, l.length);
});
test('every box still has part of the scenery in it', () => {
  const bytes = s => Uint8Array.from(Buffer.from(s, 'base64')).buffer, FAR = ['window', 'neon', 'globe', 'lock', 'sea', 'sun', 'sky', 'city', 'bulbs', 'bedroom-window', 'moon', 'bed-neon', 'balcony-bulbs', 'games-neon', 'pendants', 'hills'];
  for (const [id, files, get] of [['home', ['room/room.json', 'room/kitchen.json', 'room/bedroom.json', 'room/balcony.json', 'room/games.json'], d => d], ['beach', ['beach/beach.json'], d => d.things], ['cafe', ['cafe/cafe.json'], d => d.things], ['adventure', ['adventure/village.json'], d => d]]) {
    const found = new Map(); for (const file of files) {
    const d = get(JSON.parse(fs.readFileSync(new URL(`../web/${file}`, import.meta.url)))), q = new Uint16Array(bytes(d.position)), index = new Uint32Array(bytes(d.index)), at = (i, k) => d.lo[k] + q[i * 3 + k] / 65535 * d.size[k];
    for (let t = 0; t < index.length; t += 3) { const m = [0, 1, 2].map(k => (at(index[t], k) + at(index[t + 1], k) + at(index[t + 2], k)) / 3), i = boxAt(PLACES[id], ...m); found.set(i, (found.get(i) ?? 0) + 1); }
    }
    PLACES[id].forEach((it, i) => { if (!FAR.includes(it.id)) assert.ok(found.get(i) > 5, `${id}: nothing in the box of ${it.id}`); });
  }
});
test('a wall that has dissolved can’t be clicked, and one that shows can', () => {
  const look = c => openSides({ x: 0, y: 1.5, z: 2, ...c }, { x: 0, y: 0, z: 0 }), back = { x: -1, y: 1, z: 4.86 };
  look({ z: 6 }); assert.ok(dissolved('home', back, null)); assert.ok(!dissolved('home', { x: 0, y: 0.5, z: -2.4 }, null)); look({}); assert.ok(!dissolved('home', back, null));
  assert.ok(dissolved('cafe', { x: 0, y: 1, z: 4.5 }, { x: 0, y: 1.5, z: 6 })); assert.ok(!dissolved('beach', { x: 0, y: 1, z: 4.5 }, { x: 0, y: 1.5, z: 6 }));
});
