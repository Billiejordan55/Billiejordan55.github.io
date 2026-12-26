import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { quickMatch, cleanMove, LIBRARY, JOINTS } from '../src/moves.js';
import { Brain, explain } from '../src/brain.js';
import { fakeApi } from './fake-api.mjs';

const make = async o => { const api = await fakeApi(o); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'comp-')); const b = new Brain(dir, { clientOptions: { baseURL: api.url, maxRetries: 0 } }); b.setKey('k'); return { api, dir, b }; };

test('plain commands are recognised and ordinary talk is not', () => {
  for (const [t, n] of [['Wave!', 'wave'], ['please raise your left hand', 'raise_left_hand'], ['Can you cross your arms?', 'cross_arms'], ['stop', 'STOP'], ['stand up', 'REST'], ['look sad', 'face_sad'], ['look up please', 'look_up'], ['sit down', 'sit']]) assert.equal(quickMatch(t), n, t);
  for (const t of ['I waved at a dog', 'the wave was huge', 'jump scares are cheap', 'can you wave with both hands slowly', 'should I dance at the wedding']) assert.equal(quickMatch(t), null, t);
});
test('every built-in move is valid', () => {
  for (const [n, m] of Object.entries(LIBRARY)) { const c = cleanMove(m); assert.equal(c.steps.length, m.steps.length, n); c.steps.forEach((s, i) => { assert.deepEqual(s.joints, m.steps[i].joints, n); assert.deepEqual(s.poses, m.steps[i].poses, n); }); }
});
test('bad movement data is made safe', () => {
  const c = cleanMove({ steps: [{ seconds: 'x', hold: 999, joints: [{ joint: 'head.turn', value: 900 }, { joint: 'nope', value: 1 }, { joint: 'head.nod', value: NaN }], poses: [{ slot: 'gaze', value: 'fist' }] }], repeat: 1e9, after: '?' });
  assert.deepEqual(c, { steps: [{ seconds: 0.6, hold: 20, joints: [{ joint: 'head.turn', value: JOINTS['head.turn'][1] }, { joint: 'head.nod', value: 0 }], poses: [] }], repeat: 12, after: 'rest' });
  assert.equal(cleanMove({ steps: [] }), null); assert.equal(cleanMove(null), null);
});
test('chat, memory and history survive a restart', async () => {
  const { api, dir, b } = await make({ facts: { add: ['Their dog is called Biscuit.'], remove: [] } });
  let got = ''; await b.reply('My dog is called Biscuit', d => got += d);
  assert.match(got, /How was your day/); assert.equal(await b.remember(), true); api.close();
  const again = new Brain(dir); assert.equal(again.history.length, 2); assert.equal(again.memory[0].text, 'Their dog is called Biscuit.');
  again.forget('m1'); assert.equal(new Brain(dir).memory.length, 0);
});
test('memories reach the next reply', async () => {
  const { api, b } = await make(); b.memory = [{ id: 'm1', text: 'They live in Hobart.', when: '2026-12-27' }];
  await b.reply('hi', () => {}); api.close(); assert.match(JSON.stringify(api.seen[0].body.system), /Hobart/);
});
test('commands become moves', async () => {
  const { api, b } = await make({ move: { action: 'move', repeat: 1, after: 'hold', steps: [{ seconds: 2, hold: 0, joints: [{ joint: 'leftArm.out', value: 90 }], poses: [] }] } });
  const c = await b.readCommand('slowly lift your left arm to the side'); api.close();
  assert.equal(c.move.steps[0].joints[0].value, 90); assert.equal(c.move.after, 'hold');
});
test('a failed message is not kept, and the reason is readable', async () => {
  const { api, b } = await make({ status: 401 });
  await assert.rejects(b.reply('hi', () => {}), e => { assert.match(explain(e), /key was not accepted/); return true; }); api.close(); assert.equal(b.history.length, 0);
});
test('long chats are trimmed and still start with the user', async () => {
  const { api, b } = await make(); for (let i = 0; i < 45; i++) await b.reply(`m${i}`, () => {}); api.close();
  for (const s of api.seen) { assert.equal(s.body.messages[0].role, 'user'); assert.ok(s.body.messages.length <= 60); }
  assert.equal(b.history.length, 90);
});
