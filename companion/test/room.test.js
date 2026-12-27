import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { ROOM, SEAT, LIGHTS, setRoom } from '../src/renderer/room.js';
import { LIBRARY } from '../src/moves.js';

test('the room and the baked shapes are the same size', () => {
  const { lo, size } = JSON.parse(fs.readFileSync(new URL('../web/room/room.json', import.meta.url)));
  for (const [i, a, b] of [[0, ROOM.minX, ROOM.maxX], [1, ROOM.minY, ROOM.maxY], [2, ROOM.minZ, ROOM.maxZ]]) { assert.ok(Math.abs(lo[i] - a) < 0.3); assert.ok(Math.abs(lo[i] + size[i] - b) < 0.3); }
});
test('she sits down in front of the sofa back, not through it', () => {
  const z = LIBRARY.sit.steps.flatMap(s => s.joints).find(j => j.joint === 'body.z').value; assert.ok(z > SEAT.back && z < SEAT.front + 0.4);
});
test('each room in the store changes the light, and the first puts it back', () => {
  const rim = new THREE.SpotLight('#ffbd85'), key = new THREE.SpotLight('#e6eef0'), scene = new THREE.Scene(); rim.position.z = -2; key.position.z = 2; scene.add(rim, key);
  const seen = new Set(); for (const id of LIGHTS.toReversed()) { setRoom(scene, id); seen.add(rim.color.getHexString()); assert.equal(key.color.getHexString(), 'e6eef0'); }
  assert.equal(seen.size, LIGHTS.length); assert.equal(rim.color.getHexString(), 'ffbd85');
});
