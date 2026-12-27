import test from 'node:test';
import assert from 'node:assert/strict';
import { Vault, guard, EVERYTHING, PARTS } from '../web/vault.js';
import { Mind } from '../web/mind.js';
import { DEFAULTS } from '../web/prompts.js';
import { fakeClaude } from './fake-claude.js';

const me = 'data/users/u1', DAY = 864e5;
const disk = (all = {}) => { const m = new Map(Object.entries(all)); return { m, getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const life = () => ({
  [`${me}/person`]: { name: 'Vera', personality: 'Blunt.', room: 'rose', voice: 'glassy', you: 'woman', opens: false },
  [`${me}/wallet`]: { coins: 4200, owned: { lamp: 200 } }, [`${me}/achievements`]: { done: ['first'] }, [`${me}/settings`]: { values: { 'chat.times': true }, extra: {} }, [`${me}/garden`]: { plants: 3 },
  [`${me}/lists/chat/c1`]: { at: 1, messages: [{ role: 'user', content: 'My dog is Biscuit', t: 1 }, { role: 'assistant', content: 'Good name.', t: 2 }] },
  [`${me}/lists/chat/c2`]: { at: 5, messages: [{ role: 'user', content: 'x'.repeat(90000), t: 5 }, { role: 'assistant', content: 'Long “one”.', t: 6 }] },
  [`${me}/lists/past/r1`]: { at: 1, text: 'Talked about Biscuit.', covers: { c1: [0, 2] } }, [`${me}/lists/memory/m1`]: { at: 1, text: 'Dog called Biscuit.' }, [`${me}/lists/ahead/a1`]: { at: 1, text: 'Vet visit' },
  'data/users/u2/person': { name: 'Someone else' }, 'data/users/u2/lists/chat/c1': { at: 1, messages: [] }, 'shared/notice': { text: 'For everyone' },
});
const make = async (docs = life(), local = { folded: '1', blackjack: '{}', 'music-volume': '0.2', theirs: 'keep' }, more = {}) => {
  const f = fakeClaude({ docs }), db = await f.claude.use('db'), g = guard(db), storage = disk(local);
  return { ...f, ...g, raw: db, storage, vault: new Vault({ db, id: 'u1', gate: g.gate, storage, wait: async () => {}, ...more }) };
};
const live = s => Object.fromEntries([...s.store].filter(([k]) => !k.includes('/trash/')));
const quiet = async go => { const w = console.warn; console.warn = () => {}; try { return await go(); } finally { console.warn = w; } };

test('a full reset empties only this user, and undo brings back every bit of it', async () => {
  const { state, vault, storage, gate } = await make(), before = structuredClone(live(state));
  assert.deepEqual(await vault.erase(EVERYTHING), { ok: true, count: 10 });
  assert.deepEqual(Object.keys(live(state)).sort(), ['data/users/u2/lists/chat/c1', 'data/users/u2/person', 'shared/notice']);
  assert.deepEqual([...storage.m], [['theirs', 'keep']]); assert.equal(gate.closed, true, 'nothing may write until the page reloads');
  const again = new Vault({ db: vault.db, id: 'u1', storage, wait: async () => {} }), head = await again.undoable();
  assert.equal(head.why, 'reset'); assert.deepEqual(await again.undo(head), { ok: true });
  assert.deepEqual(live(state), before); assert.equal(storage.m.get('music-volume'), '0.2'); assert.equal(await again.undoable(), null); assert.equal([...state.store.keys()].some(k => k.includes('/trash/')), false);
});
test('after a full reset she has never met them', async () => {
  const { claude, state, vault } = await make(); await vault.erase(EVERYTHING); globalThis.window = { claude };
  const m = new Mind(); await m.start(); assert.equal(m.justMet, true); assert.equal(m.person.name, DEFAULTS.name); assert.equal(m.person.voice, undefined); assert.equal(state.store.has(`${me}/person`), false);
});
test('each part erases only itself', async () => {
  const left = async parts => { const { state, vault } = await make(); assert.ok((await vault.erase(parts)).ok); return live(state); };
  const has = (s, ...paths) => paths.map(p => `${me}/${p}` in s);
  let s = await left(['chats']); assert.deepEqual(has(s, 'lists/chat/c1', 'lists/past/r1', 'lists/memory/m1', 'lists/ahead/a1', 'wallet', 'person'), [false, false, true, true, true, true]);
  s = await left(['play']); assert.deepEqual(has(s, 'wallet', 'achievements', 'lists/chat/c1', 'settings', 'garden'), [false, false, true, true, true]);
  s = await left(['her']); assert.deepEqual(s[`${me}/person`], { voice: 'glassy', you: 'woman', opens: false });
  s = await left(['settings']); assert.deepEqual(s[`${me}/person`], { name: 'Vera', personality: 'Blunt.', room: 'rose' }); assert.equal(`${me}/settings` in s, false);
  s = await left(['other']); assert.deepEqual(has(s, 'garden', 'wallet', 'person', 'settings'), [false, true, true, true]);
});
test('erasing memories alone keeps chats readable but out of her reach', async () => {
  const { claude, vault } = await make(); await vault.erase(['memories']); globalThis.window = { claude };
  const m = new Mind(); await m.start(); await m.older; assert.equal(m.memory.length + m.past.length + m.ahead.length, 0); assert.equal(m.history[0].content, 'My dog is Biscuit'); assert.equal(m.recent().length, 0); assert.equal(m.loose().length, 0, 'and she would not learn it again');
});
test('if the copy can’t be made, nothing is erased', () => quiet(async () => {
  const { state, vault, gate } = await make(), before = structuredClone(live(state)); state.failWrites = true;
  const r = await vault.erase(EVERYTHING); assert.equal(r.ok, false); assert.equal(r.state, 'untouched'); assert.deepEqual(live(state), before); assert.equal(gate.closed, false);
}));
test('if erasing fails part way, everything is put back', () => quiet(async () => {
  const { state, vault } = await make(), before = structuredClone(live(state)); state.failDeletes = p => p.endsWith('/wallet');
  const r = await vault.erase(EVERYTHING); assert.equal(r.state, 'put back'); assert.deepEqual(live(state), before);
}));
test('if even that fails, the copy is still there to undo with', () => quiet(async () => {
  const { state, vault } = await make(), before = structuredClone(live(state)); state.failDeletes = p => { if (p.endsWith('/wallet')) { state.failWrites = true; return true; } };
  assert.equal((await vault.erase(EVERYTHING)).state, 'part way'); state.failWrites = false; state.failDeletes = null;
  const later = new Vault({ db: vault.db, id: 'u1', wait: async () => {} }); assert.ok((await later.undo(await later.undoable())).ok); assert.deepEqual(live(state), before);
}));
test('nothing else on the page can write while and after it erases', async () => {
  const { db, vault, state } = await make(), wallet = db.collection(me).doc('wallet');
  await wallet.set({ coins: 1 }); await vault.erase(['play']);
  await assert.rejects(wallet.set({ coins: 9 }), { code: 'closed' }); await assert.rejects(db.doc(`${me}/wallet`).delete(), { code: 'closed' }); assert.equal(state.store.has(`${me}/wallet`), false);
});
test('undo keeps what was made since, giving a new memory its own id', async () => {
  const { state, vault } = await make(); await vault.erase(['memories']);
  state.put(`${me}/lists/memory/m1`, { at: 9, text: 'Likes tea.' }); await vault.undo(await vault.undoable());
  assert.equal(state.store.get(`${me}/lists/memory/m1`).text, 'Dog called Biscuit.'); assert.equal(state.store.get(`${me}/lists/memory/m2`).text, 'Likes tea.');
});
test('the copy goes after its time, or at once when asked', async () => {
  let t = Date.now(); const { state, vault } = await make(undefined, undefined, { now: () => t }); await vault.erase(['play']);
  t += 6 * DAY; assert.ok(await vault.undoable()); t += 2 * DAY; assert.equal(await vault.undoable(), null); await new Promise(r => setTimeout(r, 20)); assert.equal([...state.store.keys()].some(k => k.includes('/trash/')), false);
  await vault.erase(['her']); await vault.discard((await vault.undoable()).batch); assert.equal(await vault.undoable(), null);
});
test('a backup file restores everything, and that can be undone too', async () => {
  const one = await make(), file = Vault.read(JSON.stringify(await one.vault.backup())); assert.equal(Object.keys(file.docs).some(k => k.startsWith('trash')), false);
  const two = await make({ [`${me}/wallet`]: { coins: 5 }, [`${me}/lists/memory/m9`]: { at: 1, text: 'New life' } }, {}), start = structuredClone(live(two.state));
  assert.ok((await two.vault.restore(file)).ok); const mine = s => Object.fromEntries(Object.entries(live(s)).filter(([k]) => k.startsWith(me))); assert.deepEqual(mine(two.state), mine(one.state)); assert.equal(two.storage.m.get('folded'), '1');
  assert.ok((await two.vault.undo(await two.vault.undoable())).ok); assert.deepEqual(live(two.state), start); assert.equal(two.storage.m.has('folded'), false);
});
test('files that are not a backup, or reach outside, are refused', () => {
  const ok = { kind: 'companion-backup', version: 1, at: '2026-12-27T00:00:00Z', docs: {}, local: {} };
  assert.ok(Vault.read(JSON.stringify(ok)));
  for (const bad of ['', 'hello', '[]', '{}', { ...ok, version: 2 }, { ...ok, docs: [] }, { ...ok, docs: { '../u2/person': {} } }, { ...ok, docs: { 'trash/x': {} } }, { ...ok, docs: { 'chat/a/b': {} } }, { ...ok, docs: { person: 'x' } }, { ...ok, docs: { 'chat/c1': { messages: 'x' } } }, { ...ok, docs: { '..': {} } }]) assert.throws(() => Vault.read(typeof bad === 'string' ? bad : JSON.stringify(bad)), { code: 'not_backup' });
  assert.deepEqual(Vault.read(JSON.stringify({ ...ok, local: { theirs: 'x', folded: '1' } })).local, { folded: '1' });
  for (const id of ['', null, undefined, '..', 'u1/x']) assert.throws(() => new Vault({ db: { collection: () => {} }, id }));
});
test('what is there is counted in words people know', async () => {
  const { vault } = await make(), n = vault.count(await vault.collect()); assert.deepEqual(n, { chats: '4 messages', memories: '1 memory, 1 thing to ask', her: 'Now: Vera', play: '4,200 coins, 1 thing owned', settings: 'Changed from the start', other: '1 thing' });
  const empty = await make({}, {}); assert.equal(empty.vault.count(await empty.vault.collect()).chats, 'Nothing saved'); assert.deepEqual(Object.keys(PARTS), EVERYTHING);
});
