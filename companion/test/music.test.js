import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Music, musicCommand, named } from '../web/music.js';
import { TRACKS } from '../web/tracks.js';
import { Mind } from '../web/mind.js';
import { quickMatch } from '../web/moves.js';
import { sway, Groove } from '../src/renderer/groove.js';
import { fakeClaude } from './fake-claude.js';

class Player extends EventTarget {
  currentTime = 0; volume = 1; src = ''; ended = false; paused = true;
  async play() { if (this.refuse) throw Object.assign(new Error('no'), { name: 'NotAllowedError' }); this.paused = false; this.dispatchEvent(new Event('play')); }
  pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
}
const make = (o = {}) => { const audio = new Player(), loads = []; const m = new Music(audio, { load: async id => { loads.push(id); return `blob:${id}`; }, hour: () => 20, ...o }); return { m, audio, loads }; };

test('plain requests for music are understood, and ordinary talk is left alone', () => {
  for (const [t, want] of [['Play some music', { do: 'play' }], ['can you put some music on please?', { do: 'play' }], ['Play something jazzy', { do: 'play', id: 'low-lamp' }], ['put on Rain on Glass', { do: 'play', id: 'rain-on-glass' }], ['play some lo-fi', { do: 'play', id: 'late-noodles' }],
    ['Mira, stop the music', { do: 'stop' }], ['turn the music off', { do: 'stop' }], ['music off', { do: 'stop' }], ['next song', { do: 'next' }], ['play something else', { do: 'next' }], ['turn the music down', { do: 'quieter' }], ['Dance with me!', { do: 'dance' }]]) assert.deepEqual(musicCommand(t), want, t);
  for (const t of ['I play the guitar', 'play Bohemian Rhapsody', 'do you like music?', 'what song is this?', 'stop', 'louder', 'skip this', 'my music teacher was strict', 'play dead', 'play the violin', 'turn it down', 'next']) assert.equal(musicCommand(t), null, t);
  assert.deepEqual(musicCommand('a bit quieter', true), { do: 'quieter' }); assert.deepEqual(musicCommand('next', true), { do: 'next' }); assert.equal(quickMatch('play some music'), null);
});
test('every track is there, is named by its title, and its notes run in order', () => {
  for (const t of TRACKS) {
    const size = fs.statSync(new URL(`../web/music/${t.id}.mp3`, import.meta.url)).size; assert.ok(size > 5e5 && size < 2.5e6, `${t.id} ${size}`);
    assert.equal(named(t.title), t.id); assert.equal(t.parts[0].at, 0); assert.ok(t.parts.every((p, i) => p.energy >= 0 && p.energy <= 1 && p.at < t.seconds && (!i || p.at > t.parts[i - 1].at)), t.id);
  }
});
test('nothing is downloaded until something is played, then the next track is fetched ahead', async () => {
  const { m, audio, loads } = make(); await null; assert.deepEqual(loads, []); assert.equal(m.now(), null);
  assert.equal(await m.play(), true); assert.equal(m.id, 'low-lamp'); assert.equal(audio.src, 'blob:low-lamp'); assert.deepEqual(loads, ['low-lamp', 'salt-air']); m.pause();
});
test('a newer choice wins over one still loading', async () => {
  const waits = {}; const { m, audio } = make({ load: id => new Promise(r => { waits[id] = () => r(`blob:${id}`); }) });
  const a = m.play('salt-air'), b = m.play('low-lamp'); waits['low-lamp'](); assert.equal(await b, true); waits['salt-air'](); assert.equal(await a, false); assert.equal(audio.src, 'blob:low-lamp'); assert.equal(m.playing, true);
  const c = m.play('neon-avenue'); m.pause(); waits['neon-avenue'](); assert.equal(await c, false); assert.equal(m.state, 'paused'); assert.equal(audio.paused, true);
});
test('a browser that wants a click first, or a failed download, is explained and can be tried again', async () => {
  const { m, audio } = make(); audio.refuse = true; assert.equal(await m.play('salt-air'), false); assert.match(m.message, /Press Play/); audio.refuse = false; m.toggle(); await new Promise(r => setTimeout(r)); assert.equal(m.playing, true); assert.equal(m.message, ''); m.pause();
  let bad = true; const two = make({ load: async id => { if (bad) throw new Error('404'); return id; } }); assert.equal(await two.m.play('salt-air'), false); assert.match(two.m.message, /couldn’t be loaded/); bad = false; assert.equal(await two.m.play('salt-air'), true); two.m.pause();
});
test('it gets out of the way of her voice and the microphone, and comes back', async () => {
  let busy = null; const { m, audio } = make({ busy: () => busy }); m.setVolume(1); await m.play('late-noodles'); const run = s => { for (let i = 0; i < s * 20; i++) m.tick(0.05); return audio.volume; };
  assert.equal(run(1), 1); busy = 'speaking'; assert.ok(run(0.4) < 0.3); busy = 'heard'; assert.ok(run(0.6) < 0.12); busy = 'listening'; run(4); assert.ok(audio.volume > 0.3 && audio.volume < 0.4); busy = null; assert.ok(run(0.3) < 0.7); assert.ok(run(4) > 0.99); m.pause();
  busy = 'speaking'; const late = make({ busy: () => 'speaking' }); late.m.setVolume(1); await late.m.play('salt-air'); assert.ok(late.audio.volume <= 0.25); late.m.pause();
});
test('she knows what is playing, who chose it and what is coming, and can change it herself', async () => {
  const f = fakeClaude({ replies: ['Sure. [[music: low-lamp]] Bit of jazz.', 'It does.'] }); globalThis.window = { claude: f.claude }; const mind = new Mind(); await mind.start();
  const { m, audio } = make(); mind.music = () => m.describe(); let said = '';
  await mind.reply('something slow?', d => { said += d; }); assert.match(f.state.prompts[0][0].content, /No music is playing/); m.tag(/\[\[(music:.*?)\]\]/.exec(said)[1]); await new Promise(r => setTimeout(r)); assert.equal(m.id, 'low-lamp');
  audio.currentTime = 70; await mind.reply('sounds good', () => {}); const p = f.state.prompts[1][0].content;
  assert.match(p, /Playing now: “Low Lamp”/); assert.match(p, /1:10 into 2:/); assert.match(p, /the piano goes off on its own/); assert.match(p, /you put it on/); assert.doesNotMatch(m.describe(), /Since your last message/);
  assert.equal(m.tag('music: beethoven'), false); assert.equal(m.id, 'low-lamp'); m.tag('music: stop'); assert.match(m.describe(), /is paused.*you turned it off/);
});
test('one track follows another, and a place can only suggest while music is on', async () => {
  const { m, audio } = make(); m.suggest('beach'); assert.equal(m.on, false); await m.play('late-noodles'); m.suggest('beach'); audio.ended = true; audio.dispatchEvent(new Event('ended')); audio.ended = false; await new Promise(r => setTimeout(r, 1300)); assert.equal(m.id, 'salt-air'); m.pause();
});
test('the beat runs smoothly between the player’s reports', async () => {
  const { m, audio } = make(); await m.play('neon-avenue'); let last = 0, real = 0;
  for (let i = 0; i < 300; i++) { real += 1 / 60; if (i % 6 === 0) audio.currentTime = real; const b = m.now(1 / 60).beat; assert.ok(b >= last && b - last < 0.06, `${i}`); last = b; } assert.ok(Math.abs(last - real * 104 / 60) < 0.12); m.pause();
});
test('the sway stays small, and stops for moves and walking', () => {
  for (const t of TRACKS) for (let b = 0; b < 16; b += 0.05) { const s = sway({ beat: b, bpm: t.bpm, energy: 1, mood: t.mood }); assert.ok(Math.abs(s.tilt) < 3 && Math.abs(s.twist) < 3 && Math.abs(s.nod) < 4); }
  const g = new Groove(), music = { beat: 1, bpm: 76, energy: 0.5, mood: 'warm' }, body = { bones: {}, busy: false, acting: { posture: 'stand', mode: 'rest' } };
  for (let i = 0; i < 200; i++) g.update(body, music, 1 / 60); assert.ok(g.w > 0.95); body.busy = true; for (let i = 0; i < 90; i++) g.update(body, music, 1 / 60); assert.ok(g.w < 0.01);
});
