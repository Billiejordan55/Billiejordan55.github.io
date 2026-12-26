import test from 'node:test';
import assert from 'node:assert/strict';
import { Mind, opening } from '../web/mind.js';
import { DEFAULTS } from '../web/prompts.js';
import { fakeClaude } from './fake-claude.js';

const P = 'data/users/u1/person', L = 'data/users/u1/lists';
const make = async o => { const f = fakeClaude(o); globalThis.window = { claude: f.claude }; const m = new Mind(); await m.start(); return { m, ...f }; };
const settle = () => new Promise(r => setTimeout(r, 5));

test('someone new is asked who she should be, and her question reaches the reply', async () => {
  const { m, state } = await make(); assert.equal(m.justMet, true); m.opening = opening('Mira');
  await m.reply('a friend', () => {}); const rules = state.prompts[0][0].content;
  assert.match(rules, /what would you like me to be\?/); assert.match(rules, /\[\[be: your whole new personality\]\]/); assert.equal(m.justMet, false);
});
test('someone with chats, memories or their own personality is not asked, and nothing of theirs is written', async () => {
  const chat = { [`${L}/chat/c1`]: { at: 1, messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'Hello. [[wave]]' }] } };
  const old = { name: 'Mira', personality: DEFAULTS.personality, voice: 'glassy', speaks: false };
  for (const docs of [{ ...chat, [P]: old }, { [`${L}/memory/m1`]: { text: 'They live in Hobart.', when: '2026-12-27', at: 1 } }, { [P]: { ...old, personality: 'Blunt.' } }]) {
    const { m, state } = await make({ docs }); assert.equal(m.justMet, false); assert.deepEqual(state.writes, []);
  }
  const { m, state } = await make({ docs: { ...chat, [P]: old } }); await m.savePerson({ personality: 'Playful.' });
  assert.deepEqual(state.store.get(P), { ...old, personality: 'Playful.', before: { name: 'Mira', personality: DEFAULTS.personality } }); assert.equal(m.history.length, 2);
});
test('nobody is asked when their saved data could not be read', async () => { const f = fakeClaude(); globalThis.window = { claude: { use: async n => n === 'db' ? null : f.claude.use(n) } }; const m = new Mind(); await m.start(); assert.equal(m.justMet, false); });
test('a change lasts, and can go back one step or to the start', async () => {
  const { m, state } = await make(); const apply = t => m.savePerson(m.changeFrom(t));
  await apply(['be: You are playful.\nYou are their friend.']); await apply(['be: You are strict.', 'name: Luna']);
  const again = new Mind(); await again.start(); assert.equal(again.person.name, 'Luna'); assert.equal(again.person.personality, 'You are strict.');
  await apply(['be: previous']); assert.equal(m.person.name, 'Mira'); assert.match(m.person.personality, /playful/);
  await apply(['be: Original.']); assert.equal(m.person.personality, DEFAULTS.personality); void state;
  assert.equal(m.changeFrom([]), null); assert.equal(m.changeFrom(['be: original']), null); assert.equal(m.changeFrom(['be:  ']), null);
});
test('the change tag is never kept in the chat', async () => {
  const { m, state } = await make({ replies: ['Deal. [[face_smile]] [[be: You are\nplayful.]]'] }); await m.reply('be playful', () => {}); await m.write;
  assert.equal(m.history[1].content, 'Deal. [[face_smile]]'); assert.doesNotMatch(JSON.stringify([...state.store.values()]), /\[\[be/);
});
test('a change made in another tab is picked up, not overwritten', async () => {
  const { m, state } = await make({ docs: { [P]: { name: 'Mira', personality: 'Old.' } } });
  state.put(P, { name: 'Mira', personality: 'New.' }); await settle(); await m.savePerson({ speaks: false }); assert.equal(state.store.get(P).personality, 'New.');
});
test('a change that cannot be saved is still used now', async () => { const { m } = await make({ failWrites: true }); assert.equal(await m.savePerson({ personality: 'Bold.' }), false); assert.equal(m.person.personality, 'Bold.'); });
test('something typed on the memories page is saved, marked as their own words, and never doubled', async () => {
  const { m, state } = await make(); assert.equal(await m.memoryTag('remember: I love rain: heavy rain', true), 'saved'); await settle();
  assert.equal(m.memory[0].text, 'I love rain: heavy rain'); assert.equal(await m.memoryTag('remember: i love rain: heavy rain', true), 'known');
  await m.reply('hi', () => {}); assert.match(state.prompts[0][0].content, /In their own words: “I love rain: heavy rain”/);
  state.failWrites = true; assert.equal(await m.memoryTag('remember: Tea.', true), 'failed');
});
test('the chosen room is saved without touching who she is', async () => { const { m, state } = await make({ docs: { [P]: { name: 'Luna', personality: 'Dry.' } } }); await m.savePerson({ room: 'ember' }); assert.deepEqual(state.store.get(P), { name: 'Luna', personality: 'Dry.', room: 'ember' }); });
