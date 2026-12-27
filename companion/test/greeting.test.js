import test from 'node:test';
import assert from 'node:assert/strict';
import { Mind, opening, dayPart } from '../web/mind.js';
import { fakeClaude } from './fake-claude.js';

const H = 36e5, U = 'data/users/u1', C = `${U}/lists/chat`, at = h => new Date(2026, 11, 28, h, 15).getTime();
const make = async o => { const f = fakeClaude(o); globalThis.window = { claude: f.claude }; const m = new Mind(); await m.start(); return { m, ...f }; };
const talk = t => [{ role: 'user', content: 'My exam is soon', t }, { role: 'assistant', content: 'Good luck!', t }];

test('the day is split up by their own clock', () => {
  assert.deepEqual([3, 7, 10, 13, 15, 19, 23].map(h => dayPart(at(h))), ['the middle of the night', 'early morning', 'morning', 'around midday', 'afternoon', 'evening', 'late evening']);
  assert.match(opening('Mira', at(8)), /^Good morning, I’m Mira\./); assert.match(opening('Mira', at(19)), /^Good evening/); assert.match(opening('Mira', at(2)), /^Hi, I’m Mira/);
});
test('coming back after a chat: one call, with the time of day and no guilt', async () => {
  const { m, state } = await make({ docs: { [`${C}/c1`]: { at: 1, messages: talk(Date.now() - 9 * H) } }, notes: [{ recap: 'They have an exam soon.', opening: 'Morning! How did the exam go?' }] });
  assert.equal(await m.welcomeBack(), 'Morning! How did the exam go?'); assert.equal(state.asked.length, 1); assert.equal(state.prompts.length, 0);
  assert.ok(state.asked[0].includes(`for them it is ${dayPart()} on`)); assert.match(state.asked[0], /never make them feel bad for having been away/);
});
test('a greeting nobody answered is replaced by the next, not added to', async () => {
  const hello = { role: 'assistant', content: 'Evening. How was it?', t: Date.now() - 10 * H, opener: true };
  const docs = { [`${C}/c1`]: { at: 1, messages: talk(Date.now() - 30 * H) }, [`${C}/c2`]: { at: 2, messages: [hello] }, [`${U}/lists/past/r1`]: { at: 1, text: 'They have an exam soon.', covers: { c1: [0, 2] } } };
  const { m, state } = await make({ docs, replies: ['“Morning, you.”'] }); assert.equal(m.unanswered.m.content, hello.content);
  assert.equal(await m.welcomeBack(), 'Morning, you.'); await m.write;
  assert.equal(state.asked.length, 0); assert.match(state.prompts[0], /exam soon/); assert.match(state.prompts[0], /so that this one is different: “Evening\. How was it\?”/);
  assert.deepEqual(m.history.map(x => x.content), ['My exam is soon', 'Good luck!', 'Morning, you.']); assert.equal(state.store.get(`${C}/c2`).messages.length, 1); assert.equal(m.cameBack, false);
});
test('someone new gets the first question instead, and a short break gets nothing', async () => {
  const a = await make(); assert.equal(a.m.justMet, true); assert.equal(await a.m.welcomeBack(), null); assert.equal(a.state.prompts.length, 0);
  const b = await make({ docs: { [`${C}/c1`]: { at: 1, messages: talk(Date.now() - H) } } }); assert.equal(await b.m.welcomeBack(), null);
});
test('someone who chose her personality but has no chats is greeted, unless they turned it off', async () => {
  const p = { name: 'Mira', personality: 'Blunt.' };
  const a = await make({ docs: { [`${U}/person`]: p }, replies: ['Hey.'] }); assert.equal(await a.m.welcomeBack(), 'Hey.'); assert.match(a.state.prompts[0], /Blunt\./);
  const b = await make({ docs: { [`${U}/person`]: { ...p, opens: false } } }); assert.equal(await b.m.welcomeBack(), null);
});
test('if they speak while she is thinking, her greeting is dropped', async () => {
  const { m } = await make({ docs: { [`${U}/person`]: { name: 'Mira', personality: 'Blunt.' } }, replies: ['Hey.', 'Hi!'] });
  const line = m.welcomeBack(); await m.reply('hello', () => {}); assert.equal(await line, null); assert.ok(!m.history.some(x => x.opener));
});
