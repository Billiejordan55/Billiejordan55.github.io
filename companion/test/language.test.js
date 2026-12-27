import test from 'node:test';
import assert from 'node:assert/strict';
import { code, hearing, nameOf } from '../web/language.js';
import { words, related } from '../web/recall.js';
import { manner } from '../web/manner.js';
import { firstSentence, lines, Voice, Reply, Ears } from '../web/voice.js';
import { Talk } from '../web/talk.js';
import { Mind } from '../web/mind.js';
import { fakeClaude } from './fake-claude.js';

const P = 'data/users/u1/person', make = async o => { const f = fakeClaude(o); globalThis.window = { claude: f.claude }; const m = new Mind(); await m.start(); return { m, ...f }; };
const rules = s => s.prompts.at(-1)[0].content;

test('language codes are checked, and the microphone keeps the viewer’s own region', () => {
  assert.deepEqual([' es ', 'pt-br', 'zh-Hans', 'auto', 'not a language', '', 'qqq'].map(code), ['es', 'pt-BR', 'zh-Hans', null, null, null, null]); assert.equal(nameOf('es'), 'Spanish');
  assert.equal(hearing(null, ['en-AU']), null); assert.equal(hearing('en', ['en-AU']), null); assert.equal(hearing('es', ['en-AU', 'es-MX']), 'es-MX'); assert.equal(hearing('ja', ['en-AU']), 'ja');
});
test('she follows their language: it is tagged, hidden, kept with the message and used next time', async () => {
  const { m, state } = await make({ replies: ['[[in: es]] ¡Hola! ¿Cómo estás?', '[[in: es]] Claro.', 'Sure.'] });
  await m.reply('hola', () => {}); await m.write; assert.match(rules(state), /language of their latest message/); assert.equal(m.history[1].content, '¡Hola! ¿Cómo estás?'); assert.equal(m.language, 'es');
  await m.reply('bien', () => {}); assert.equal(state.prompts[1][2].content, '[[in: es]] ¡Hola! ¿Cómo estás?'); await m.write;
  const again = new Mind(); await again.start(); assert.equal(again.language, 'es'); assert.doesNotMatch(JSON.stringify([...state.store.values()]), /\[\[in/);
});
test('told to keep a language she does, across visits, until told to follow them again', async () => {
  const me = { name: 'Mira', personality: 'Blunt.', voice: 'airy' };
  const { m, state } = await make({ docs: { [P]: me }, replies: ['[[in: fr]] D’accord. [[language: fr]]', '[[in: fr]] Oui.', '[[in: en]] Okay. [[language: auto]]', '[[in: en]] Hm. [[language: nonsense!]]'] });
  await m.reply('speak French from now on', () => {}); await m.personWrite; assert.deepEqual(state.store.get(P), { ...me, language: 'fr' });
  await m.reply('hello', () => {}); assert.match(rules(state), /speak French \[fr\]\. Keep to it/); assert.match(rules(state), /Blunt\./);
  await m.reply('follow me again', () => {}); await m.personWrite; assert.equal(state.store.get(P).language, null); assert.equal(m.language, 'en');
  await m.reply('hm', () => {}); assert.equal(m.person.language, null);
});
test('her greeting is in the language they use', async () => {
  const { m, state } = await make({ docs: { [P]: { name: 'Mira', personality: 'Blunt.', language: 'de' } }, replies: ['Guten Abend.'] });
  assert.equal(await m.welcomeBack(), 'Guten Abend.'); assert.match(state.prompts[0], /Write in German\./);
});
test('old chats are found in languages without spaces or with accents', () => {
  const past = [{ text: '来月、京都で妹の結婚式があります。' }, { text: '昨日はラーメンを食べました。' }, { text: 'मेरी बहन दिल्ली में रहती है' }, { text: 'Mañana tengo un examen de conducción' }];
  assert.equal(related('結婚式の話、覚えてる？', past)[0], past[0]); assert.equal(related('दिल्ली कैसी है', past)[0], past[2]); assert.equal(related('el examen de manana', past)[0], past[3]);
  assert.deepEqual(words('My sister was hiking in Kyoto'), ['sister', 'hik', 'kyoto']);
});
test('writing without spaces or capitals is not taken for short or casual', () => {
  const n = manner(Array.from({ length: 12 }, () => ({ role: 'user', content: '今日は仕事が長くて本当に疲れたけど、友達と会えて楽しかったです。' }))); assert.doesNotMatch(n, /short messages|lower case|tidy/);
});
test('sentences end in other scripts too', () => {
  assert.equal(firstSentence('今日はとても楽しかったですね。明日も'), 15); assert.deepEqual(lines('مرحبا! كيف حالك اليوم؟').join(' '), 'مرحبا! كيف حالك اليوم؟');
  assert.equal(lines('今日は楽しかった。'.repeat(20)).join(''), '今日は楽しかった。'.repeat(20));
});
test('her voice and the microphone are told the language', async () => {
  const said = [], tts = { onState() {}, onPosition() {}, speak: async l => said.push(...l), add: async l => said.push(...l) }, v = new Voice(tts);
  const r = new Reply(v); r.language = 'es'; r.feed('¡Qué buena noticia! Cuéntame más.'); await r.end(); await v.say('Hello.'); assert.deepEqual(said.map(l => l.language), ['es', 'es', undefined]);
  const on = {}, asked = [], d = { onPartial() {}, onFinal() {}, onState: f => { on.state = f; }, start: async o => { asked.push(o?.language); if (o) { on.state({ state: 'idle', reason: 'unavailable' }); throw { code: 'unavailable' }; } on.state({ state: 'listening' }); }, stop: async () => {} };
  const talk = new Talk([new Ears(d, { language: () => 'ja' })], { voice: () => null, blocked: () => false, send() {}, draft() {}, show() {} });
  talk.press(); await new Promise(r => setTimeout(r, 5)); assert.equal(talk.on, false); assert.match(talk.message, /can’t listen in Japanese/); assert.equal(talk.engines.length, 1);
  talk.press(); await new Promise(r => setTimeout(r, 5)); assert.equal(talk.on, true); assert.deepEqual(asked, ['ja', undefined]); talk.off(); clearTimeout(talk.ears.timer);
});
