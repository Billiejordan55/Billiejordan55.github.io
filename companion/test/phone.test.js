import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { LEVELS, levelFor } from '../src/renderer/quality.js';
import { unpack, unpackMotions } from '../src/renderer/unpack.js';
import { Clips } from '../src/renderer/clips.js';
const web = new URL('../web/', import.meta.url), read = f => fs.readFileSync(new URL(f, web)), json = f => JSON.parse(read(f));
const FILES = ['character', 'motions', 'you/man', 'you/woman', ...['astrid', 'naomi', 'elena', 'vivian', 'rowan'].map(n => `companions/${n}`), 'you/man-motions', 'you/woman-motions'];

test('the phone copies were made from the current files (if not: python avatar/pack-phone.py)', () => {
  for (const f of FILES) assert.equal(json(`${f}-phone.json`).of, createHash('sha256').update(read(`${f}.json`)).digest('hex').slice(0, 16), f);
});
test('the download size in app.js is the real one', () => {
  const [, small, full] = read('app.js').toString().match(/CHARACTER_BYTES = small \? (\d+) : (\d+)/); assert.equal(+small, read('character-phone.json').length); assert.equal(+full, read('character.json').length);
});
test('a phone gets the same shapes, to within a twentieth of a millimetre', async () => {
  for (const f of ['character', 'you/man', 'you/woman']) {
    const full = json(`${f}.json`), raw = Buffer.from(full.buffers[0].uri.split(',')[1], 'base64'), { gltf, data } = await unpack(json(`${f}-phone.json`)); let checked = 0;
    assert.deepEqual(gltf.meshes, full.meshes); assert.deepEqual(gltf.materials, full.materials);
    const hair = full.materials.findIndex(m => m.name === 'hair'), where = (g, a) => g.bufferViews[a.bufferView].byteOffset ?? 0, small = Buffer.from(data.buffer);
    for (const m of full.meshes) for (const p of m.primitives) {
      if (p.material === hair) { const [a, b] = [full, gltf].map(g => g.accessors[p.indices].count); assert.ok(b > a * 0.5 && b < a * 0.85, 'some strands are left out'); continue; }
      const pos = full.accessors[p.attributes.POSITION]; for (let i = 0; i < pos.count * 3; i++) { const a = raw.readFloatLE(where(full, pos) + i * 4), b = small.readFloatLE(where(gltf, pos) + i * 4); if (Math.abs(a - b) > 5e-5) assert.fail(`${f} ${m.name} ${a} ${b}`); checked++; }
      const idx = full.accessors[p.indices], size = idx.count * 2; if (idx.componentType === 5123) assert.ok(raw.subarray(where(full, idx), where(full, idx) + size).equals(small.subarray(where(gltf, idx), where(gltf, idx) + size)), m.name);
    }
    assert.ok(checked > 1000);
  }
});
test('recorded movement on a phone is exactly the same', async () => {
  for (const f of ['motions', 'you/man-motions', 'you/woman-motions']) { const a = new Clips(json(`${f}.json`)), b = new Clips(await unpackMotions(json(`${f}-phone.json`))); assert.deepEqual(b.list, a.list); assert.ok(Buffer.from(a.data.buffer).equals(Buffer.from(b.data.buffer)), f); }
});
test('computers always get the full picture', () => {
  assert.equal(levelFor({ finger: false, memory: 2 }), 'full'); assert.equal(levelFor({ finger: true }), 'phone'); assert.equal(levelFor({ finger: true, memory: 2 }), 'low'); assert.equal(levelFor({ asked: 'low' }), 'low');
  assert.deepEqual({ ...LEVELS.full }, { ratio: 2, least: 0.75, slow: 1 / 45, fps: 0, shadow: 1, every: 1, samples: 4, folds: 14, discs: 28, contact: true, small: false });
});

import { phoneVoice, pickVoice } from '../web/phonevoice.js';
import { Voice } from '../web/voice.js';
const wait = ms => new Promise(r => setTimeout(r, ms));
function fakeSynth({ refuse } = {}) {
  const s = { said: [], voices: [{ name: 'Daniel', lang: 'en-GB' }, { name: 'Karen', lang: 'en-AU' }, { name: 'Samantha', lang: 'en-US' }, { name: 'Amélie', lang: 'fr-CA' }], speaking: false, getVoices: () => s.voices,
    speak(u) { s.said.push(u); s.speaking = true; setTimeout(() => { if (refuse) { u.onerror({ error: 'not-allowed' }); return; } if (s.gone === u) return; u.onstart(); setTimeout(() => { if (s.gone === u) return; s.speaking = false; u.onend(); }, 40); }, 2); }, cancel() { s.gone = s.said.at(-1); s.speaking = false; } };
  return s;
}
class Utterance { constructor(text) { this.text = text; } }
test('the phone voice is a woman’s, in the right language and near accent', () => {
  const v = fakeSynth().voices; assert.equal(pickVoice(v, 'en', 'en-AU').name, 'Karen'); assert.equal(pickVoice(v, 'fr', 'en-AU').name, 'Amélie'); assert.equal(pickVoice(v, null, 'en-US').name, 'Samantha'); assert.equal(pickVoice(v, 'ja', 'en-AU'), null);
});
test('the phone voice speaks lines in order, moves her lips, and can be stopped or refused', async () => {
  const s = fakeSynth(), v = new Voice(phoneVoice(s, Utterance, { home: 'en-AU' })), states = []; v.onState = x => states.push(x);
  const first = v.say('Hello there.'), second = v.say('How are you?', true); await wait(12); assert.ok(v.lips()); assert.equal(await first, true); assert.equal(await second, true);
  assert.deepEqual(s.said.map(u => u.text), ['Hello there.', 'How are you?']); assert.deepEqual(states, ['speaking', 'idle']); assert.equal(v.lips(), null);
  const cut = v.say('One more thing.'); await wait(10); await v.stop(); assert.equal(await cut, 'stopped'); assert.equal(v.state, 'idle');
  assert.equal(await new Voice(phoneVoice(fakeSynth({ refuse: true }), Utterance)).say('Hi.'), 'no_gesture');
});
