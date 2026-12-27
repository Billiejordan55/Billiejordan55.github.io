import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fakeClaude } from './fake-claude.js';
import { Mind } from '../web/mind.js';
import { Vault, PARTS } from '../web/vault.js';
import { Wallet } from '../web/wallet.js';
import { COMPANIONS, FREE, SLOTS, ageOf, bring, character, emptySlot, isOpen, isPaid, madeOnes } from '../web/companions.js';
import { outfitOf, putOn, clothesRules } from '../web/clothes.js';
import { GOODS, slotOf, surroundings } from '../web/goods.js';
import { tidy } from '../web/looks.js';
const web = new URL('../web/', import.meta.url), ME = 'data/users/u1', settle = () => new Promise(r => setTimeout(r, 20));
const visit = async (claude, who) => { globalThis.window = { claude }; const m = new Mind(); await m.start(who); await settle(); return m; };
const JUNO = { name: 'Juno', age: 31, personality: 'You are an explorer.', look: { start: 5, hair: 'copper', style: 'bob', jawWidth: -0.4 } }, IRIS = { name: 'Iris', age: 44, personality: 'You are a singer.', look: {} };
const MIRA = { [`${ME}/person`]: { name: 'Mimi', personality: 'Loud.', voice: 'glassy', you: 'woman', room: 'rose' }, [`${ME}/lists/chat/c1`]: { at: Date.now(), messages: [{ role: 'user', content: 'My cat is Pim', t: Date.now() }, { role: 'assistant', content: 'Hello Pim', t: Date.now() }] }, [`${ME}/lists/memory/m1`]: { at: 1, text: 'Has a cat called Pim.', when: '2026-12-01' } };
const withThem = (more = {}) => { const docs = structuredClone(MIRA); docs[`${ME}/person`].made = { own1: JUNO, own2: IRIS }; return { docs: { ...docs, ...more } }; };
test.beforeEach(() => bring({}));

test('Mira and the first slot are free, and the slots after that are locked until unlocked', () => {
  assert.equal(FREE, 2); assert.ok(!isPaid('mira')); assert.ok(!isPaid('own1')); assert.ok(isOpen('own1')); assert.ok(SLOTS.slice(1).every(isPaid));
  assert.ok(!isOpen('own2')); assert.ok(isOpen('own2', ['own2'])); assert.ok(!isOpen('own3', ['own2'])); assert.ok(!isOpen('nobody', ['nobody'])); assert.equal(emptySlot(), 'own1'); assert.ok(fs.existsSync(new URL('select/mira.webp', web))); assert.ok(fs.existsSync(new URL('select/new.webp', web)));
});
test('every character is an adult, whatever was typed or saved', () => {
  for (const age of [3, 17, 20, -5, 'nine', null, undefined, NaN, 20.9]) assert.ok(character({ ...JUNO, age }).age >= 21, String(age)); assert.equal(ageOf(900), 70); assert.equal(ageOf(34), 34);
  bring({ own1: { ...JUNO, age: 12 } }); assert.match(COMPANIONS.own1.looks, /^a woman of 21 /); assert.equal(character({ name: '  ' }), null); assert.equal(character('x'), null);
});
test('a character comes back as she was saved', () => {
  bring({ own1: JUNO, own3: IRIS, own9: IRIS, mira: IRIS }); assert.deepEqual(Object.keys(COMPANIONS), ['mira', 'own1', 'own3']); assert.equal(COMPANIONS.mira.name, 'Mira'); assert.equal(emptySlot(), 'own2');
  assert.match(COMPANIONS.own1.looks, /a woman of 31 with a copper bob, hazel eyes/); const saved = madeOnes(); bring(JSON.parse(JSON.stringify(saved))); assert.deepEqual(madeOnes(), saved); assert.deepEqual(saved.own1.look, tidy(JUNO.look));
});
test('making someone saves her, and she starts with chats and memories of her own', async () => {
  const { claude, state } = fakeClaude({ docs: structuredClone(MIRA) }), m = await visit(claude, 'mira'); assert.ok(await m.create('own1', JUNO, 'data:image/webp;base64,AAAA')); assert.equal(await m.create('mira', JUNO), false); assert.equal(await m.create('own2', { name: '' }), false);
  assert.equal(state.store.get(`${ME}/person`).name, 'Mimi'); assert.equal(state.store.get(`${ME}/person`).made.own1.name, 'Juno'); assert.ok(state.store.has(`${ME}/picture-own1`));
  const a = await visit(claude, 'own1'); assert.equal(await a.known, 'own1'); assert.equal(a.person.name, 'Juno'); assert.equal(a.person.personality, JUNO.personality); assert.equal(a.person.voice, undefined); assert.equal(a.person.you, 'woman', 'the user’s own choices come along'); assert.equal(a.history.length, 0); assert.equal(a.memory.length, 0); assert.ok(a.justMet); assert.ok((await a.portraits()).own1);
  await a.reply('I live in Hobart', () => {}); await a.savePerson({ name: 'June', room: 'city' }); await a.learn('Lives in Hobart.'); await a.write;
  assert.match(state.prompts[0][0].content, /a woman of 31/); assert.match(state.prompts[0][0].content, /anyone under 18/); assert.doesNotMatch(state.prompts[0][0].content, /Pim|Loud/); assert.equal(state.store.get(`${ME}/person`).made.own1.name, 'June', 'a new name shows on the select screen');
  const back = await visit(claude, 'mira'); assert.equal(back.person.name, 'Mimi'); assert.equal(back.person.personality, 'Loud.'); assert.equal(back.person.room, 'city'); assert.equal(back.history.length, 2); assert.deepEqual(back.memory.map(x => x.text), ['Has a cat called Pim.']);
  await back.savePerson({ voice: 'airy' }); const again = await visit(claude, 'own1'); assert.equal(again.person.name, 'June'); assert.equal(again.person.voice, undefined); assert.deepEqual(again.memory.map(x => x.text), ['Lives in Hobart.']); assert.equal(again.history.length, 2);
});
test('changing someone keeps her chats, and what she has become shows in the creator', async () => {
  const { claude, state } = fakeClaude(withThem()), a = await visit(claude, 'own1'); await a.savePerson({ personality: 'You are a pirate.' }); assert.equal(state.store.get(`${ME}/person`).made.own1.now, 'You are a pirate.'); assert.equal(state.store.get(`${ME}/person`).made.own1.personality, JUNO.personality);
  const m = await visit(claude, 'mira'); assert.ok(await m.create('own1', { ...JUNO, name: 'Jo', age: 40, personality: 'You are a baker.' })); assert.equal(state.store.get(`${ME}/person`).personality, 'Loud.');
  const b = await visit(claude, 'own1'); assert.equal(b.person.name, 'Jo'); assert.equal(b.person.personality, 'You are a baker.'); assert.match(b.person.looks, /of 40/); assert.equal(b.changeFrom(['be: original']), null);
});
test('without a choice on this device the saved one is used, and Mira if she is gone', async () => {
  const { claude } = fakeClaude(withThem()); let m = await visit(claude, null); assert.equal(m.who, 'mira'); assert.equal(m.history.length, 2);
  await m.savePerson({ companion: 'own2', unlocked: ['own2'] }); m = await visit(claude, null); assert.equal(m.who, 'own2'); assert.equal(await m.known, 'own2'); assert.deepEqual(m.person.unlocked, ['own2']);
  bring({ own4: JUNO }); m = await visit(claude, 'own4'); assert.equal(await m.known, 'mira', 'deleted on another device'); assert.equal(m.person.name, 'Mimi'); globalThis.window = {}; m = new Mind(); await m.start(null); assert.equal(await m.known, 'mira');
});
test('deleting one character takes everything of hers and nothing else, and can be undone', async () => {
  const { claude, state } = fakeClaude(withThem({ [`${ME}/wallet`]: { coins: 5, owned: { lounge: 1 }, using: [], outfits: { own1: 'lounge', own2: 'lounge' }, gifts: [{ id: 'book', at: 1, to: 'own1' }, { id: 'coffee', at: 1 }] } })), a = await visit(claude, 'own1'); await a.reply('Hi', () => {}); await a.learn('Likes tea.'); await a.savePerson({ companion: 'own1' }); await a.write;
  const kept = new Map([['made', JSON.stringify(madeOnes())], ['companion', 'own1']]), storage = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: k => kept.delete(k) }, v = new Vault({ db: await claude.use('db'), id: 'u1', storage }), live = () => [...state.store.keys()].filter(k => !k.includes('/trash/')); const before = structuredClone(Object.fromEntries(live().map(k => [k, state.store.get(k)])));
  assert.ok((await v.forget('own1')).ok); assert.deepEqual(live().filter(k => k.includes('own1')), []); assert.deepEqual(Object.keys(state.store.get(`${ME}/person`).made), ['own2']); assert.equal(state.store.get(`${ME}/person`).companion, undefined); assert.ok(state.store.has(`${ME}/lists/memory/m1`)); assert.deepEqual(state.store.get(`${ME}/wallet`).outfits, { own2: 'lounge' }); assert.deepEqual(state.store.get(`${ME}/wallet`).gifts.map(g => g.id), ['coffee']); assert.deepEqual(Object.keys(JSON.parse(kept.get('made'))), ['own2']); assert.equal(kept.get('companion'), 'mira');
  assert.ok((await v.undo(await v.undoable())).ok); assert.deepEqual(Object.fromEntries(live().map(k => [k, state.store.get(k)])), before); assert.equal(kept.get('companion'), 'own1');
});
test('a backup and a reset cover everyone', async () => {
  const { claude, state } = fakeClaude(withThem()), a = await visit(claude, 'own2'); await a.reply('Hi', () => {}); await a.savePerson({ name: 'Viv' }); await a.learn('Likes tea.'); await a.create('own2', IRIS, 'data:image/webp;base64,AAAA'); await a.write;
  const db = await claude.use('db'), v = new Vault({ db, id: 'u1' }), docs = (await v.backup()).docs; assert.ok(docs['person-own2'] && docs['picture-own2'] && docs['memory-own2/m1'] && Object.keys(docs).some(p => p.startsWith('chat-own2/')));
  Vault.read(JSON.stringify(await v.backup())); assert.equal(v.count(docs).chats, '4 messages'); assert.equal(v.count(docs).memories, '2 memories'); assert.equal(v.count(docs).other, 'Nothing saved');
  assert.ok((await v.erase(['chats', 'memories'])).ok); assert.deepEqual([...state.store.keys()].filter(k => /\/(chat|memory|past|ahead)/.test(k)), []); assert.ok(state.store.has(`${ME}/person-own2`));
  assert.ok((await new Vault({ db, id: 'u1' }).erase(Object.keys(PARTS))).ok); assert.deepEqual([...state.store.keys()].filter(k => !k.includes('/trash/')), []);
});
test('each character has an outfit of her own, and the rest of the store is shared', async () => {
  const w = new Wallet({ slotOf }); await w.open(null); assert.ok(putOn(w, 'tee_jeans')); assert.equal(outfitOf(w.using), 'tee_jeans');
  w.who = 'own1'; assert.equal(outfitOf(w.using), 'brocade'); assert.ok(putOn(w, 'crop_shorts')); assert.equal(outfitOf(w.using), 'crop_shorts'); assert.match(clothesRules(w), /you are wearing a cream crop top/); w.buy('lanterns', 0); w.use('lanterns'); assert.ok(w.uses('lanterns')); assert.ok(putOn(w, 'brocade')); assert.equal(outfitOf(w.using), 'brocade'); assert.ok(putOn(w, 'crop_shorts'));
  w.who = null; assert.equal(outfitOf(w.using), 'tee_jeans'); assert.ok(w.uses('lanterns')); const again = new Wallet({ slotOf }); again.take(structuredClone(w.state)); again.who = 'own1'; assert.equal(outfitOf(again.using), 'crop_shorts'); again.ready = true; again.refund('crop_shorts'); assert.equal(outfitOf(again.using), 'brocade'); assert.ok(!w.dressUp('own1', 'dress'), 'only what is theirs');
});
test('a gift belongs to whoever it was given to, and glasses stay with Mira', () => {
  const w = { using: ['round_glasses', 'lanterns'], gifts: [{ id: 'coffee', at: Date.now() }, { id: 'book', at: Date.now(), to: 'own1' }] };
  assert.match(surroundings(w), /coffee/); assert.doesNotMatch(surroundings(w), /secondhand/); const hers = surroundings(w, Date.now(), true, 'own1'); assert.match(hers, /secondhand/); assert.match(hers, /lanterns/); assert.doesNotMatch(hers, /coffee|glasses/);
});
