import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fakeClaude } from './fake-claude.js';
import { Mind } from '../web/mind.js';
import { Vault, PARTS } from '../web/vault.js';
import { COMPANIONS, FREE, OTHERS, isOpen, isPaid } from '../web/companions.js';
import { surroundings } from '../web/goods.js';
const web = new URL('../web/', import.meta.url), ME = 'data/users/u1', settle = () => new Promise(r => setTimeout(r, 20));
const visit = async (claude, who) => { globalThis.window = { claude }; const m = new Mind(); await m.start(who); await settle(); return m; };
const MIRA = { [`${ME}/person`]: { name: 'Mimi', personality: 'Loud.', voice: 'glassy', you: 'woman', room: 'rose' }, [`${ME}/lists/chat/c1`]: { at: Date.now(), messages: [{ role: 'user', content: 'My cat is Pim', t: Date.now() }, { role: 'assistant', content: 'Hello Pim', t: Date.now() }] }, [`${ME}/lists/memory/m1`]: { at: 1, text: 'Has a cat called Pim.', when: '2026-12-01' } };

test('the first two are free and the rest are locked until unlocked', () => {
  const ids = Object.keys(COMPANIONS); assert.equal(FREE, 2); assert.equal(ids[0], 'mira'); assert.deepEqual(ids.filter(id => !isPaid(id)), ids.slice(0, 2));
  assert.ok(!isOpen(ids[2])); assert.ok(isOpen(ids[2], [ids[2]])); assert.ok(!isOpen(ids[3], [ids[2]])); assert.ok(!isOpen('nobody', ['nobody']));
});
test('everyone has a model of the size it says, a picture and an adult age', () => {
  for (const id of OTHERS) {
    const { bytes, looks, hello, name } = COMPANIONS[id]; assert.equal(fs.statSync(new URL(`companions/${id}.json`, web)).size, bytes[0], id); assert.equal(fs.statSync(new URL(`companions/${id}-phone.json`, web)).size, bytes[1], id);
    assert.ok(+looks.match(/woman of (\d+)/)[1] >= 25); assert.ok(hello.startsWith(`I’m ${name}.`));
  }
  for (const id in COMPANIONS) assert.ok(fs.existsSync(new URL(`select/${id}.webp`, web)), id);
});
test('what was saved with Mira stays hers, and nobody else sees it', async () => {
  const { claude, state } = fakeClaude({ docs: structuredClone(MIRA) }), a = await visit(claude, 'astrid');
  assert.equal(a.person.name, 'Astrid'); assert.equal(a.person.personality, COMPANIONS.astrid.personality); assert.equal(a.person.voice, undefined); assert.equal(a.person.you, 'woman', 'the user’s own choices come along'); assert.equal(a.history.length, 0); assert.equal(a.memory.length, 0); assert.ok(a.justMet);
  await a.reply('I live in Hobart', () => {}); await a.savePerson({ name: 'Asta', room: 'city' }); await a.learn('Lives in Hobart.'); await a.write;
  assert.match(state.prompts[0][0].content, /a woman of 31/); assert.doesNotMatch(state.prompts[0][0].content, /Pim|Loud/);
  const m = await visit(claude, 'mira'); assert.equal(m.person.name, 'Mimi'); assert.equal(m.person.personality, 'Loud.'); assert.equal(m.person.voice, 'glassy'); assert.equal(m.person.room, 'city'); assert.equal(m.history.length, 2); assert.deepEqual(m.memory.map(x => x.text), ['Has a cat called Pim.']);
  await m.savePerson({ voice: 'airy' }); const again = await visit(claude, 'astrid'); assert.equal(again.person.name, 'Asta'); assert.equal(again.person.voice, undefined); assert.deepEqual(again.memory.map(x => x.text), ['Lives in Hobart.']); assert.equal(again.history.length, 2);
});
test('without a choice on this device, the saved one is used, and Mira if there is none', async () => {
  const { claude } = fakeClaude({ docs: structuredClone(MIRA) }); let m = await visit(claude, null); assert.equal(m.who, 'mira'); assert.equal(m.person.name, 'Mimi'); assert.equal(m.history.length, 2);
  await m.savePerson({ companion: 'rowan', unlocked: ['rowan'] }); m = await visit(claude, null); assert.equal(m.who, 'rowan'); assert.equal(await m.known, 'rowan'); assert.deepEqual(m.person.unlocked, ['rowan']);
  globalThis.window = {}; m = new Mind(); await m.start(null); assert.equal(await m.known, 'mira');
});
test('“go back to how you first were” means that companion', async () => {
  const { claude } = fakeClaude(), m = await visit(claude, 'naomi'); await m.savePerson({ personality: 'A pirate.' }); assert.equal(m.changeFrom(['be: original']).personality, COMPANIONS.naomi.personality);
});
test('a backup and a reset cover every companion', async () => {
  const { claude, state } = fakeClaude({ docs: structuredClone(MIRA) }), a = await visit(claude, 'vivian'); await a.reply('Hi', () => {}); await a.savePerson({ name: 'Viv' }); await a.learn('Likes tea.'); await a.write;
  const db = await claude.use('db'), v = new Vault({ db, id: 'u1' }), docs = (await v.backup()).docs; assert.ok(docs['person-vivian'] && docs['memory-vivian/m1'] && Object.keys(docs).some(p => p.startsWith('chat-vivian/')));
  Vault.read(JSON.stringify(await v.backup())); assert.equal(v.count(docs).chats, '4 messages'); assert.equal(v.count(docs).memories, '2 memories'); assert.equal(v.count(docs).other, 'Nothing saved');
  assert.ok((await v.erase(['chats', 'memories'])).ok); assert.deepEqual([...state.store.keys()].filter(k => /\/(chat|memory|past|ahead)/.test(k)), []); assert.ok(state.store.has(`${ME}/person-vivian`));
  assert.ok((await new Vault({ db, id: 'u1' }).erase(Object.keys(PARTS))).ok); assert.deepEqual([...state.store.keys()].filter(k => !k.includes('/trash/')), []);
});
test('a gift belongs to whoever it was given to', () => {
  const w = { using: ['round_glasses', 'lanterns'], gifts: [{ id: 'coffee', at: Date.now() }, { id: 'book', at: Date.now(), to: 'elena' }] };
  assert.match(surroundings(w), /coffee/); assert.doesNotMatch(surroundings(w), /secondhand/); const hers = surroundings(w, Date.now(), true, 'elena'); assert.match(hers, /secondhand/); assert.match(hers, /lanterns/); assert.doesNotMatch(hers, /coffee|glasses/);
});
