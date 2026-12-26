import test from 'node:test';
import assert from 'node:assert/strict';
import { track, shapesAt, lines, firstSentence, Voice, Reply, Ears, browserDictation } from '../web/voice.js';

function fakeTts({ fail } = {}) {
  const on = { state: [], pos: [] }, calls = [];
  const take = kind => list => { calls.push([kind, list.map(l => l.text)]); return fail ? Promise.reject({ code: fail }) : new Promise(r => { t.done = r; }); };
  const t = { calls, onState: f => on.state.push(f), onPosition: f => on.pos.push(f), speak: take('speak'), add: take('add'), stop: async () => {}, state: e => on.state.forEach(f => f(e)), pos: e => on.pos.forEach(f => f(e)) };
  return t;
}
function fakeEars() {
  const on = {}, d = { onPartial: f => { on.partial = f; }, onFinal: f => { on.final = f; }, onState: f => { on.state = f; },
    start: async () => on.state({ state: 'listening' }), stop: async () => on.state({ state: 'idle', reason: 'stopped' }), on };
  return d;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('words become mouth shapes in order', () => {
  assert.deepEqual(track('Map').map(s => s.shape), ['PP', 'aa', 'PP']);
  assert.deepEqual(track('the ship, 2').map(s => s.shape), ['TH', 'E', 'CH', 'I', 'PP', null, 'DD', 'U', 'O']);
  assert.equal(track('Hello there.').at(-1).shape !== null, true);
});
test('lips close on the m in "map" and are still once the words end', () => {
  const t = track('map'); assert.ok(shapesAt(t, 35).PP > 0.7); assert.ok(shapesAt(t, 122).aa > 0.7); assert.deepEqual(shapesAt(t, t.total + 500), {});
});
test('lines keep every word, and drop emoji', () => {
  const text = 'Hi! I was thinking about you today. 😊 It rained for 3.5 hours, and I counted. ' + 'word '.repeat(700) + 'end.';
  const out = lines(text); assert.ok(out.every(l => l.length <= 1500));
  assert.equal(out.join(' ').replace(/\s/g, ''), text.replace(/😊/, '').replace(/\s/g, '')); assert.deepEqual(lines('😊 !'), []);
});
test('a first sentence waits until it is finished', () => { assert.equal(firstSentence('I was thinking'), 0); assert.equal(firstSentence('I was thinking.'), 0); assert.equal(firstSentence('I was thinking. So'), 15); });
test('a streamed reply is spoken in two parts, with nothing lost or repeated', async () => {
  const t = fakeTts(), r = new Reply(new Voice(t));
  for (const w of ['That sounds ', 'lovely. Tell me', ' more about it.']) r.feed(w);
  const end = r.end(); await sleep(1); assert.deepEqual(t.calls, [['speak', ['That sounds lovely.']], ['add', ['Tell me more about it.']]]);
  const other = new Reply(new Voice(fakeTts({ fail: 'no_gesture' }))); other.feed('Hi'); assert.equal(await other.end(), 'no_gesture'); void end;
});
test('the mouth follows playback, learns the pace, and stops with the sound', async () => {
  let now = 0; const t = fakeTts(), v = new Voice(t, () => now); let id; const speak = t.speak; t.speak = l => { id = l[0].id; return speak(l); };
  assert.equal(v.lips(), null); const p = v.say('Maybe we could go for a long walk along the river tomorrow.');
  t.state({ state: 'speaking' }); t.pos({ ms: 0, id }); assert.ok(v.lips().PP > 0.3);
  const total = v.tracks.get(id).total; t.pos({ ms: total * 1.4, id }); t.state({ state: 'idle', reason: 'completed' }); t.done(); assert.equal(await p, true);
  assert.equal(v.lips(), null); assert.ok(Math.abs(v.pace - 1.2) < 0.01);
});
test('a spoken turn ends by itself after a pause', async () => {
  const d = fakeEars(), e = new Ears(d, { quiet: 20 }); const got = []; e.onDone = w => got.push(w);
  await e.start(); d.on.partial({ text: 'can you' }); await sleep(10); assert.equal(e.words, 'can you'); d.on.final({ text: 'Can you wave' }); d.on.partial({ text: 'at me' }); assert.equal(e.words, 'Can you wave at me');
  d.on.final({ text: ' at me?' }); await sleep(40); assert.deepEqual(got, ['Can you wave at me?']);
  await e.start(); d.on.final({ text: 'never mind' }); await e.cancel(); await sleep(40); assert.equal(got.length, 1);
});

test('browser recognition: words arrive once, it can start again, and a refusal is reported', async () => {
  let r; class Rec { constructor() { r = this; } start() { queueMicrotask(() => Rec.refuse ? (this.onerror({ error: 'not-allowed' }), this.onend()) : this.onstart()); } stop() { queueMicrotask(() => this.onend()); } abort() { this.onend(); } }
  const say = (text, isFinal, i = 0) => { const all = []; all[i] = Object.assign([{ transcript: text }], { isFinal }); r.onresult({ resultIndex: i, results: all }); };
  const e = new Ears(browserDictation(Rec, 'en-AU'), { quiet: 20 }), got = []; e.onDone = w => got.push(w);
  await e.start(); assert.equal(e.state, 'listening'); say('hello', false); say('Hello Mira.', true); await sleep(40); assert.deepEqual(got, ['Hello Mira.']);
  await e.start(); say('Still', false); r.onend(); assert.deepEqual(got, ['Hello Mira.', 'Still']); // closed by itself, part way through
  await e.start(); r.onerror({ error: 'no-speech' }); r.onend(); assert.equal(got.at(-1), '');
  Rec.refuse = true; await assert.rejects(e.start(), { code: 'not_granted' }); assert.equal(got.length, 3);
});
