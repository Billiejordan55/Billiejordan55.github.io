// The Windows app's own parts: asking Claude with a key, keeping things on the PC, the window's place, and speech.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fakeApi } from './fake-api.mjs';
import { Claude } from '../src/claude.js';
import { Store } from '../src/store.js';
import { fit, inside, START } from '../src/place.js';
import { localClaude, explain } from '../src/page/local.js';
import { localVoice, localEars } from '../src/page/sound.js';
import { Pace } from '../src/page/pace.js';
import { Mind } from '../web/mind.js';

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mira-'));
// The app without its windows: the page's side wired straight to the PC's side.
async function app({ dir = folder(), api: o, key = 'k' } = {}) {
  const api = await fakeApi(o), store = new Store(dir), claude = new Claude({ baseURL: api.url, maxRetries: 0 }); claude.setKey(key); let delta = () => {};
  const desk = { onDoc() {}, onDelta: f => { delta = f; }, put: async (d, v) => store.put(d, v === null ? null : structuredClone(v)), sample: (id, input, quick) => claude.sample(input, { quick, onText: d => delta(id, d) }) };
  globalThis.window = { claude: localClaude(desk, { docs: [...store.docs], hasKey: () => !!claude.client }) };
  const mind = new Mind(); await mind.start(); return { api, dir, store, claude, mind };
}

test('a chat and what she learned survive a restart', async () => {
  const a = await app({ api: { reply: 'A dog! [[remember: Their dog is called Biscuit.]]' } }); let got = '';
  await a.mind.reply('My dog is called Biscuit', d => { got += d; }); await a.mind.write; await new Promise(r => setTimeout(r, 20)); a.api.close(); assert.match(got, /A dog!/);
  const b = await app({ dir: a.dir }); b.api.close(); assert.deepEqual(b.mind.history.map(m => m.content), ['My dog is called Biscuit', 'A dog!']); assert.equal(b.mind.memory[0].text, 'Their dog is called Biscuit.');
  await b.mind.forget(b.mind.memory[0].id); assert.equal((await app({ dir: a.dir }).then(c => { c.api.close(); return c; })).mind.memory.length, 0);
});
test('memories and where she stands reach the next reply', async () => {
  const { api, mind } = await app(); await mind.memoryTag('remember: They live in Hobart.'); await mind.reply('hi', () => {}); api.close();
  const { body } = api.seen.find(s => s.body.stream); assert.match(body.messages[0].content, /Hobart/); assert.match(body.system, /can't see their screen/); assert.equal(body.model, 'claude-opus-5-6');
});
test('a described movement becomes a move, read by the quick model', async () => {
  const { api, mind } = await app({ api: { move: { action: 'move', repeat: 1, after: 'hold', steps: [{ seconds: 2, hold: 0, joints: [{ joint: 'leftArm.out', value: 90 }], poses: [] }] } } });
  const c = await mind.readCommand('slowly lift your left arm to the side'); api.close(); assert.equal(c.move.steps[0].joints[0].value, 90); assert.match(api.seen[0].body.model, /haiku/);
});
test('failures have a readable reason and nothing is saved', async () => {
  const { api, mind } = await app({ api: { status: 401 } }); await assert.rejects(mind.reply('hi', () => {}), e => { assert.match(explain(e), /key was not accepted/); return true; }); api.close(); assert.equal(mind.history.length, 0);
  const none = await app({ key: '' }); none.api.close(); await assert.rejects(none.mind.reply('hi', () => {}), e => /API key/.test(explain(e)));
});
test('files stay inside the folder, and a damaged one is set aside', () => {
  const dir = folder(), s = new Store(dir); for (const bad of ['../x', 'a/../../b', 'a', 'C:\\x/y']) assert.throws(() => s.put(bad, {}), bad);
  s.put('data/users/me/person', { name: 'Nova' }); const f = path.join(dir, 'docs', 'data~users~me~person.json'); assert.ok(fs.existsSync(f)); fs.writeFileSync(f, '{oops');
  assert.equal(new Store(dir).docs.size, 0); assert.ok(fs.readdirSync(path.join(dir, 'docs')).some(n => n.includes('damaged')));
});
test('she stands on the taskbar, keeps her feet when resized and never leaves the screen', () => {
  const a = { x: 0, y: 0, width: 1920, height: 1040 }, b = START(a); assert.equal(b.y + b.height, 1040);
  const c = fit(b, b.height * 1.3, a); assert.equal(c.y + c.height, 1040); assert.ok(fit(b, 9999, a).height <= 1040); assert.ok(fit(b, 5, a).height >= 340);
  for (const far of [-9999, 9999]) { const d = inside({ ...b, x: far, y: far }, a), mid = d.x + d.width / 2; assert.ok(mid > 0 && mid < 1920); assert.ok(d.y > -100 && d.y + d.height <= 1040); }
});
test('she is drawn half as often while nothing happens', () => {
  const count = (busy, hz) => { const p = new Pace({ linger: 0 }); let n = 0; for (let t = 0; t < 2000; t += 1000 / hz) if (p.step(t, busy)) n++; return n / 2; };
  for (const hz of [60, 144]) { assert.ok(count(true, hz) >= 45 && count(true, hz) <= 72, `${count(true, hz)}`); assert.ok(count(false, hz) >= 28 && count(false, hz) <= 36, `${count(false, hz)}`); }
});

// A sound card that plays instantly, and a speech process that answers at once.
function speechDesk(answer) { const fs = []; return { asked: [], onSpeech: f => fs.push(f), speech(m) { this.asked.push(m); queueMicrotask(() => { const r = answer(m); if (r) fs.forEach(f => f(r)); }); } }; }
const context = () => ({ currentTime: 0, resume() {}, createBuffer: (_, n, rate) => ({ duration: n / rate, copyToChannel() {} }), createBufferSource: () => ({ connect() {}, start() { setTimeout(() => this.onended?.(), 5); }, stop() {} }) });
const said = m => m.kind === 'say' && { kind: 'said', id: m.id, rate: 100, samples: new Float32Array(200) };
test('lines are spoken in order, and stopping ends them', async () => {
  const desk = speechDesk(said), v = localVoice(desk, { context }), states = [], heard = []; v.onState(s => states.push(s.state)); v.onPosition(p => heard.push(p.id));
  await v.speak([{ id: 'a', text: 'One.', voice: '4' }, { id: 'b', text: 'Two.', voice: '4' }]); assert.deepEqual([...new Set(heard)], ['a', 'b']); assert.deepEqual(desk.asked.map(m => [m.text, m.voice]), [['One.', 4], ['Two.', 4]]);
  await new Promise(r => setTimeout(r, 5)); assert.equal(states.at(-1), 'idle'); const p = v.speak([{ id: 'c', text: 'Three.' }]); const failed = assert.rejects(p, { code: 'stopped' }); await v.stop(); await failed;
});
test('a speech process that dies is reported, and the next line works', async () => {
  let dead = true; const v = localVoice(speechDesk(m => dead ? { kind: 'gone' } : said(m)), { context }); await assert.rejects(v.speak([{ id: 'a', text: 'Hi.' }]), { code: 'upstream_error' }); dead = false; await new Promise(r => setTimeout(r, 5)); await v.speak([{ id: 'b', text: 'Hi.' }]);
});
test('a blocked microphone says so', async () => {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: async () => { throw Object.assign(new Error(), { name: 'NotAllowedError' }); } } } });
  await assert.rejects(localEars(speechDesk(m => m.kind === 'listen' && { kind: 'ready' })).start(), { code: 'not_granted' });
});
test('a reply is shown whole even when it overtakes its last pieces', async () => {
  let piece = null; const desk = { onDoc() {}, onDelta: f => { piece = f; }, sample: async id => { piece(id, 'There you '); piece(id, 'are.'); setTimeout(() => piece(id, ' How did today go?'), 5); return { text: 'There you are. How did today go?' }; } };
  const sample = await localClaude(desk, { docs: [], hasKey: () => true }).use('sample'); let shown = '';
  await sample('hi', { onText: ({ delta }) => { shown += delta; } }); await new Promise(r => setTimeout(r, 15));
  assert.equal(shown, 'There you are. How did today go?');
});
