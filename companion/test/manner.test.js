import test from 'node:test';
import assert from 'node:assert/strict';
import { manner } from '../web/manner.js';
import { speakable, lines } from '../web/voice.js';
import { Mind } from '../web/mind.js';
import { fakeClaude } from './fake-claude.js';

const say = (list, more) => list.map(content => ({ role: 'user', content, ...more }));
const times = (n, list) => Array.from({ length: n }, (_, i) => list[i % list.length]);

test('nothing is picked up until there are a few messages, and commands do not count', () => {
  assert.equal(manner(say(['hey 😂', 'lol 😂', 'nah 😂'])), ''); assert.equal(manner(say(times(20, ['wave', 'sit down']))), '');
  assert.equal(manner(times(30, ['Haha 😂 lol']).map(content => ({ role: 'assistant', content }))), '');
});
test('emoji, short casual typing and favourite words are noticed, more so over time', () => {
  const chat = ['haha that was so good 😂', 'nah not today', 'lol ok 😂', 'gonna sleep 😴'];
  const early = manner(say(chat)), later = manner(say(times(24, chat)));
  assert.match(early, /often use emoji, mostly 😂\. Use one now and then/); assert.match(early, /just starting/);
  assert.match(later, /one in many of your replies/); assert.match(later, /short messages/); assert.match(later, /type casually/); assert.match(later, /Words they like:.*lol/);
});
test('tidy writers without emoji get the same back, and a change of style is followed', () => {
  const tidy = say(times(20, ['I had a long day at work today, but it went well.', 'What do you think about that film we discussed?']));
  assert.match(manner(tidy), /don’t use emoji/); assert.match(manner(tidy), /tidy, complete sentences/);
  assert.match(manner([...tidy, ...say(times(40, ['so tired 😭', 'yeah lol']))]), /often use emoji, mostly 😭/);
});
test('speech says nothing about typing', () => assert.equal(manner(say(times(20, ['tell me about the ocean and the moon']), { spoken: true })), ''));
test('emoji and typed faces are never spoken, and sentences stay apart', () => {
  for (const [t, out] of [['That’s great 😂 Tell me more.', 'That’s great. Tell me more.'], ['Nice 👍🏽!', 'Nice!'], ['Go 🇦🇺 team 👩‍🚀❤️', 'Go team'], ['Sure :) see you <3', 'Sure see you'], ['Ratio 3:4, at 10:30 (yes)', 'Ratio 3:4, at 10:30 (yes)'], ['Yes! 😊 It is 5️⃣', 'Yes! It is 5']]) assert.equal(speakable(t), out);
  assert.deepEqual(lines('😂👍🏽 <3'), []);
});
test('her replies get the notes, from saved chats too, and nothing extra is stored', async () => {
  const old = times(12, ['lol yes 😂', 'nah']).flatMap(content => [{ role: 'user', content }, { role: 'assistant', content: 'Ha.' }]);
  const f = fakeClaude({ docs: { 'data/users/u1/lists/chat/c1': { at: 1, messages: old } } }); globalThis.window = { claude: f.claude };
  const m = new Mind(); await m.start(); m.aloud = true; await m.reply('hello there', () => {}, { spoken: true }); await m.write;
  const rules = f.state.prompts[0][0].content; assert.match(rules, /often use emoji, mostly 😂/); assert.match(rules, /shown but not spoken/); assert.match(rules, /Your personality comes first/);
  assert.equal(f.state.writes.every(p => p.includes('/chat/')), true); assert.equal([...f.state.store.values()].at(-1).messages[0].spoken, true);
  await m.clear(); await m.reply('hi', () => {}); assert.doesNotMatch(f.state.prompts[1][0].content, /How they write/);
});
