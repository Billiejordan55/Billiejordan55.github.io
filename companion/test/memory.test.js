import test from 'node:test';
import assert from 'node:assert/strict';
import { Mind } from '../web/mind.js';
import { words, related, about, clip, away, isoDay, nearest, validDay } from '../web/recall.js';
import { fakeClaude } from './fake-claude.js';

const L = 'data/users/u1/lists', H = 36e5, D = 24 * H, ago = ms => Date.now() - ms;
const settle = () => new Promise(r => setTimeout(r, 10));
const make = async o => { const f = fakeClaude(o); globalThis.window = { claude: f.claude }; const m = new Mind(); await m.start(); await m.older; return { m, ...f }; };
const again = async () => { const m = new Mind(); await m.start(); await m.older; return m; };
const talk = (...t) => t.map((content, i) => ({ role: i % 2 ? 'assistant' : 'user', content }));
const chat = (id, at, ...t) => ({ [`${L}/chat/${id}`]: { at, messages: talk(...t) } });
const rules = s => s.prompts.at(-1)[0].content, sent = s => s.prompts.at(-1).slice(1).map(m => m.content);
const filler = (n, tag = 'chat') => Array.from({ length: n }, (_, i) => `${tag} number ${i}`);
const note = o => ({ recap: 'They were nervous about a job interview.', words: ['career'], facts: ['They bake bread.'], ahead: [{ text: 'How the interview at the museum went', on: isoDay(ago(D)) }], settled: [], opening: 'So, how did the interview go?', ...o });

test('words meet across endings, and small talk matches nothing', () => {
  for (const [a, b] of [['hiking', 'hikes'], ['running', 'run'], ['stories', 'story'], ['baked', 'baking']]) assert.deepEqual(words(a), words(b));
  assert.deepEqual(related('how are you today?', [{ text: 'how are you' }]), []);
  assert.deepEqual(related('did I tell you about my violin?', [{ text: 'rain again' }, { text: 'I play the violin' }]).map(i => i.text), ['I play the violin']);
  assert.match(clip(`${'x '.repeat(400)}violin ${'y '.repeat(400)}`, 80, 'violin'), /violin/);
  assert.equal(away(ago(D)), 'yesterday'); assert.equal(away(ago(-3 * D)), 'in 3 days');
  const anna = about('They have a sister named Anna who lives in Perth.'); assert.ok(anna('Anna rang')); assert.ok(!anna('I live alone'));
});
test('someone with chats from before keeps all of them, and nothing is written until something happens', async () => {
  const docs = { ...chat('c1', ago(H), 'hi', 'Hello.'), [`${L}/memory/m1`]: { text: 'They live in Hobart.', when: '2026-12-27', at: 1 } };
  const { m, state } = await make({ docs }); assert.equal(m.history.length, 2); assert.equal(m.cameBack, false); assert.equal(await m.welcomeBack(), null);
  await m.reply('hello again', () => {}); assert.deepEqual(state.store.get(`${L}/chat/c1`).messages, talk('hi', 'Hello.'));
  assert.match(rules(state), /\[m1\] They live in Hobart/); assert.deepEqual(sent(state), ['hi', 'Hello.', 'hello again']);
});
test('coming back: one call writes the note and her opening line, and it is not repeated', async () => {
  const { m, state } = await make({ docs: chat('c1', ago(2 * D), 'My interview is tomorrow', 'Good luck!'), notes: [note()] });
  assert.equal(await m.welcomeBack(), 'So, how did the interview go?'); await m.write; await settle(); assert.equal(state.asked.length, 1);
  assert.match(state.asked[0], /My interview is tomorrow/); assert.equal(m.past[0].text, note().recap); assert.deepEqual(m.past[0].covers, { c1: [0, 2] });
  assert.deepEqual(m.memory.map(f => f.text), ['They bake bread.']); assert.equal(m.coming.length, 1);
  const next = await again(); assert.equal(next.history.at(-1).content, 'So, how did the interview go?'); assert.equal(next.cameBack, false);
  await next.reply('It went well!', () => {}); assert.match(rules(state), /interview at the museum went .*yesterday/); assert.match(rules(state), /nervous about a job/); assert.equal(sent(state).at(-2), 'So, how did the interview go?');
});
test('she stays quiet when told to, when they speak first, and when the call fails', async () => {
  const docs = () => chat('c1', ago(D), 'a', 'b');
  const off = await make({ docs: docs(), notes: [note()] }); await off.m.savePerson({ opens: false }); assert.equal(await off.m.welcomeBack(), null); assert.equal(off.state.asked.length, 0); assert.equal((await again()).person.opens, false);
  const first = await make({ docs: docs(), notes: [note()] }); const line = first.m.welcomeBack(); await first.m.reply('hi!', () => {}); assert.equal(await line, null); assert.ok(!first.m.history.some(x => x.opener));
  const bad = await make({ docs: docs(), notes: [{ nope: 1 }] }); assert.equal(await bad.m.welcomeBack(), null); assert.equal(bad.m.past.length, 0); await bad.m.reply('hi', () => {}); assert.equal(bad.state.asked.length, 1);
});
test('an old chat is found when it comes up, and only then', async () => {
  const docs = { ...chat('c0', ago(90 * D), 'I left my violin in Prague', 'Oh no, the violin!') }; for (let i = 0; i < 30; i++) Object.assign(docs, chat(`d${i}`, ago((60 - i) * D), ...filler(4, `day${i}`)));
  const { m, state } = await make({ docs, notes: Array(9).fill(note({ facts: [], ahead: [] })) }); await m.reply('Remember when I lost my violin?', () => {}); assert.match(rules(state), /they said “I left my violin in Prague” and you said “Oh no, the violin!”/);
  await m.reply('nice weather', () => {}); assert.doesNotMatch(rules(state), /Prague/);
});
test('a long chat is noted in the background, and replies get shorter for it', async () => {
  const { m, state } = await make({ notes: [note({ facts: [], ahead: [] })] });
  for (let i = 0; i < 26; i++) await m.reply(`message ${i}`, () => {});
  await m.looking; await m.write; assert.equal(state.asked.length, 1); assert.equal(m.past.length, 1);
  await m.reply('and now', () => {}); assert.ok(sent(state).length <= 24, `${sent(state).length} messages`); assert.match(rules(state), /nervous about a job/); assert.equal(m.history.length, 54);
});
test('what is done is crossed off, and a corrected fact is replaced without losing the chat', async () => {
  const docs = { ...chat('c1', ago(H), 'I work at the museum in Hobart', 'Nice.'), [`${L}/ahead/a1`]: { text: 'How the trip went', on: null, at: ago(H) }, [`${L}/memory/m1`]: { text: 'They work at the Hobart museum.', when: 'x', at: 1 } };
  const { m, state } = await make({ docs, replies: ['Glad! [[done: a1]] [[forget: m1]] [[remember: They work at a library.]]'] });
  await m.reply('Trip was great, and I work at a library now', () => {}); await m.write; await settle();
  assert.equal(m.coming.filter(a => !a.asked).length, 0); assert.deepEqual([...state.store].filter(([k]) => /memory/.test(k)).map(([, v]) => v.text), ['They work at a library.']); assert.ok(!m.history.some(x => x.off)); assert.doesNotMatch(JSON.stringify(m.history), /\[\[/);
});
for (const how of ['button', 'chat']) test(`forgetting by ${how} reaches old chats, notes and plans, and lasts`, async () => {
  const docs = { ...chat('c1', ago(9 * D), 'My sister Anna is ill', 'I hope Anna feels better.', 'I like tea', 'Me too.'), [`${L}/memory/m1`]: { text: 'They have a sister, Anna.', when: 'x', at: 1 },
    [`${L}/past/r1`]: { at: ago(9 * D), until: ago(9 * D), text: 'They worried about Anna.', words: [], covers: { c1: [0, 4] } }, [`${L}/ahead/a1`]: { text: 'How Anna is doing', on: null, at: ago(D) } };
  const { m, state } = await make({ docs, replies: how === 'chat' ? ['Done. [[forget: m1]]', 'Okay.'] : [] });
  if (how === 'button') await m.forget('m1'); else { await m.reply('Forget about Anna', () => {}); }
  await settle(); await m.write; assert.deepEqual([m.memory, m.past, m.ahead], [[], [], []]);
  const next = await again(); assert.equal(next.history[0].content, 'My sister Anna is ill'); await next.reply('Do you remember Anna, my sister?', () => {});
  assert.doesNotMatch(rules(state), /Anna/); assert.ok(sent(state).slice(0, -1).every(t => !/Anna/.test(t))); assert.ok(sent(state).includes('I like tea'));
});
test('forgetting a past chat deletes its words, and erasing deletes everything', async () => {
  const docs = { ...chat('c1', ago(9 * D), 'secret plan', 'Shh.'), ...chat('c2', ago(8 * D), 'tea', 'Yum.'), [`${L}/past/r1`]: { at: ago(9 * D), until: 1, text: 'A plan.', words: [], covers: { c1: [0, 2] } } };
  const { m, state } = await make({ docs }); await m.forgetPast('r1'); assert.deepEqual([...state.store.keys()], [`${L}/chat/c2`]); assert.deepEqual(m.history.map(x => x.content), ['tea', 'Yum.']);
  await m.memoryTag('remember: Tea.'); assert.equal(await m.clear(), true); assert.deepEqual([...state.store.keys()].filter(k => k.startsWith(L)), []); assert.equal(m.history.length, 0); assert.equal(m.justMet, true);
});
test('two facts in one reply are both kept', async () => { const { m } = await make({ replies: ['Ok [[remember: One.]] [[remember: Two.]]'] }); await m.reply('x', () => {}); await settle(); assert.deepEqual(m.memory.map(f => f.text), ['One.', 'Two.']); });

// ---- dates and following up ----
const md = t => isoDay(t).slice(5), fact = (id, o) => ({ [`${L}/memory/${id}`]: { text: 'Their birthday.', when: 'x', at: 1, ...o } }), plan = (id, text, on, o) => ({ [`${L}/ahead/${id}`]: { text, on, at: ago(D), ...o } });
test('a yearly date finds its nearest day, across new year and in leap years', () => {
  const at = (y, m, d) => new Date(y, m - 1, d, 12).getTime();
  assert.equal(isoDay(nearest('01-02', at(2026, 12, 30))), '2027-01-02'); assert.equal(isoDay(nearest('12-30', at(2027, 1, 2))), '2026-12-30'); assert.equal(isoDay(nearest('02-29', at(2027, 2, 20))), '2027-02-28');
  assert.ok(validDay('02-29')); for (const d of ['02-30', '13-01', '00-10', '1-1', null, '']) assert.ok(!validDay(d));
});
test('a birthday told in chat is kept with its day, and a bad day is not', async () => {
  const { m, state } = await make({ replies: ['Noted! [[remember: Their birthday is 14 March. | 03-14]] [[remember: Odd. | 02-31]]'] }); await m.reply('x', () => {}); await settle();
  assert.deepEqual(m.memory.map(f => [f.text, f.day]), [['Their birthday is 14 March.', '03-14'], ['Odd.', undefined]]); assert.equal([...state.store].filter(([k]) => /memory/.test(k)).length, 2);
  assert.equal(await m.learn('Their birthday is 14 March.', { day: '03-14' }), 'known'); assert.equal(await m.learn('Odd.', { day: '05-05', typed: true }), 'saved'); await m.reply('y', () => {}); assert.match(rules(state), /every year on 14 March/);
});
test('on the day she is told to bring it up, once, and again next year', async () => {
  const { m, state } = await make({ docs: { ...fact('m1', { day: md(Date.now()) }), ...fact('m2', { text: 'Far off.', day: md(ago(-60 * D)) }) }, replies: ['Happy birthday! [[done: m1]]', 'ok'] });
  await m.reply('hi', () => {}); assert.match(rules(state), /\[m1\] Their birthday\.: .*today\n/); assert.doesNotMatch(rules(state), /Far off\.: /);
  await m.reply('thanks', () => {}); assert.match(rules(state), /today \(you have already mentioned it/); assert.equal((await again()).days[0].marked, true);
  await m.change('memory', 'm1', { marked: isoDay(ago(365 * D)) }); assert.equal(m.days[0].marked, false);
});
test('a birthday in a greeting nobody answered is raised again, but a question is not', async () => {
  const docs = { ...chat('c1', ago(D), 'a', 'b'), ...fact('m1', { day: md(Date.now()) }), ...plan('a1', 'The exam', isoDay(ago(D))) };
  const { m, state } = await make({ docs, notes: [note({ facts: [], ahead: [], opening: 'Happy birthday! And the exam? [[done: m1]] [[done: a1]]' })] });
  assert.equal(await m.welcomeBack(), 'Happy birthday! And the exam?'); await m.write; assert.match(state.asked[0], /\[m1\] Their birthday\.: today/);
  const next = await again(); assert.equal(next.days[0].marked, false); assert.equal(next.ready.length, 0);
  await next.reply('aw thanks', () => {}); assert.equal(next.days[0].marked, true); assert.equal((await again()).days[0].marked, true);
});
test('if they speak first, nothing counts as raised', async () => {
  const { m } = await make({ docs: { ...chat('c1', ago(D), 'a', 'b'), ...plan('a1', 'The exam', isoDay(ago(D))) }, notes: [note({ facts: [], ahead: [], opening: 'The exam? [[done: a1]]' })] });
  const line = m.welcomeBack(); await m.reply('hi', () => {}); assert.equal(await line, null); assert.equal(m.ahead[0].asked, undefined);
});
test('plans wait for their day, one is raised per visit, and one still to come is asked about after', async () => {
  const docs = { ...plan('a1', 'The rough day at work', isoDay(ago(D))), ...plan('a2', 'The trip', isoDay(ago(-9 * D))), ...plan('a3', 'The exam', isoDay(ago(-D))), ...plan('a4', 'The flat', null) };
  const { m, state } = await make({ docs, replies: ['Good luck! [[done: a3]]', 'How was it? [[done: a1]]', 'ok'] });
  await m.reply('hi', () => {}); assert.match(rules(state), /need to raise these yet:\n\[a2\] The trip/); assert.match(rules(state), /You don't have to raise any/);
  await m.reply('hm', () => {}); assert.ok(m.ready.some(a => a.id === 'a3')); assert.match(rules(state), /already brought something up on this visit/);
  await m.reply('k', () => {}); assert.doesNotMatch(rules(state), /rough day/); const next = await again(); await next.reply('back', () => {}); assert.match(rules(state), /already brought something up/); assert.ok(next.ready.some(a => a.id === 'a4'));
});
test('everything she keeps can be edited, and a failed edit says so', async () => {
  const docs = { ...fact('m1', { day: '03-14', marked: '2026-03-14' }), ...plan('a1', 'The exam', null), [`${L}/past/r1`]: { at: ago(9 * D), until: 1, text: 'A plan.', words: ['x'], covers: { c1: [0, 2] } } };
  const { m, state } = await make({ docs }); assert.equal(await m.edit('memory', 'm1', 'My birthday', '04-15'), true); assert.equal(await m.edit('ahead', 'a1', 'The maths exam'), true); assert.equal(await m.edit('past', 'r1', 'A better plan.'), true); assert.equal(await m.edit('past', 'r1', '  '), false);
  const n = await again(); assert.deepEqual([n.memory[0].text, n.memory[0].day, n.memory[0].marked, n.ahead[0].text, n.past[0].text, n.past[0].covers], ['My birthday', '04-15', null, 'The maths exam', 'A better plan.', { c1: [0, 2] }]);
  state.failWrites = true; assert.equal(await m.edit('ahead', 'a1', 'No'), false);
});
