import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SCENES, REST_POOL, CALM, FIDGETS, LISTEN, TALK, SEATED, SEATED_FIDGETS, STILL_HANDS, TONE } from '../src/scenes.js';
import { quickMatch, cleanMove, LIBRARY, MOVE_NAMES, JOINTS, EXPRESSIONS, unrecorded } from '../src/moves.js';
import { READER_PROMPT, situation, recall } from '../src/prompts.js';
import { Spring, glide, through } from '../src/renderer/motion.js';
import { Clips } from '../src/renderer/clips.js';
import { Acting } from '../src/renderer/acting.js';
import { Mind } from '../web/mind.js';

test('a step can use a ready-made move, change its pace and add to it', () => {
  const m = cleanMove({ steps: [{ use: 'bow', speed: 0.5, poses: [{ slot: 'gaze', value: 'closed' }] }], repeat: 1, after: 'rest' });
  assert.equal(m.steps[0].seconds, LIBRARY.bow.steps[0].seconds * 2); assert.ok(m.steps[0].poses.some(p => p.value === 'closed')); assert.equal(m.after, 'rest');
  assert.equal(cleanMove({ steps: [{ use: 'sit' }], after: 'rest' }).after, 'hold'); // sitting down stays sitting
  assert.equal(LIBRARY.bow.steps[0].seconds, 0.8); // the original is untouched
});
test('one ready-made move finishes before the next starts', () => {
  const m = cleanMove({ steps: [{ use: 'peace' }, { use: 'bow' }], repeat: 1, after: 'rest' }), n = LIBRARY.peace.steps.length;
  assert.equal(m.steps.length, n + 1 + LIBRARY.bow.steps.length); assert.ok(m.steps[n].joints.some(j => j.joint === 'rightArm.out' && j.value === 9));
});
test('a move with a recording keeps its name, and falls back to computed steps without it', () => {
  const m = cleanMove({ steps: [{ use: 'wave', speed: 5, poses: [{ slot: 'gaze', value: 'closed' }] }, { use: 'bow' }], repeat: 1, after: 'rest' });
  assert.equal(m.steps[0].clip, 'wave'); assert.equal(m.steps[0].pace, 2); assert.equal(m.steps.length, 1 + LIBRARY.bow.steps.length);
  const plain = unrecorded(m.steps[0]); assert.ok(plain.length > LIBRARY.wave.steps.length && plain.every(s => !s.clip && s.seconds > 0)); assert.ok(plain[0].poses.some(p => p.value === 'closed'));
});
test('every recording she can be asked for exists, and so does its face', () => {
  const have = JSON.parse(fs.readFileSync(new URL('../web/motions.json', import.meta.url))).clips;
  for (const [n, s] of Object.entries(SCENES)) { for (const c of s.clips) assert.ok(have[c.replace('~', '')], c); for (const [at, look] of s.face ?? []) assert.ok(at >= 0 && at < 1 && EXPRESSIONS[look], `${n} ${look}`); }
  for (const c of [...REST_POOL, ...CALM, ...FIDGETS, ...LISTEN, ...SEATED, ...SEATED_FIDGETS, ...STILL_HANDS, ...Object.values(TALK).flat()]) assert.ok(have[c], c);
  for (const e of Object.keys(TONE)) assert.ok(EXPRESSIONS[e] && TALK[TONE[e]], e);
});
test('gymnastics are known by their usual names, stay inside her limits and end on her feet', () => {
  for (const [t, n] of [['do a handstand', 'handstand'], ['Can you do a hand stand?', 'handstand'], ['do a cartwheel', 'cartwheel'], ['backflip', 'backflip'], ['do the splits', 'splits'], ['do some push ups', 'push_ups'], ['do a somersault', 'forward_roll'], ['do yoga', null]]) assert.equal(quickMatch(t), n, t);
  for (const [n, m] of Object.entries(LIBRARY)) {
    for (const s of m.steps) for (const j of s.joints) assert.ok(JOINTS[j.joint] && j.value >= JOINTS[j.joint][0] && j.value <= JOINTS[j.joint][1], `${n} ${j.joint} ${j.value}`);
    if (m.after === 'rest') for (const k of ['pitch', 'roll']) { const last = m.steps.flatMap(s => s.joints).findLast(j => j.joint === `body.${k}`); assert.ok(!last || last.value % 360 === 0 || ['push_ups', 'sit_ups'].includes(n), n); }
  }
});
test('nonsense in a step is dropped and long moves are capped', () => {
  assert.equal(cleanMove({ steps: [{ use: 'constructor' }, null, { use: 'fly' }] }), null);
  const m = cleanMove({ steps: Array(24).fill({ use: 'dance' }), repeat: 12 }); assert.ok(m.steps.length <= 80); assert.ok(m.steps.length * m.repeat <= 400);
  assert.equal(cleanMove({ steps: [{ seconds: 1, joints: 'x', poses: {} }] }), null);
});
test('new plain commands are recognised', () => {
  for (const [t, n] of [['hug me', 'hug'], ['give me a hug', 'hug'], ['lie down', 'lie_down'], ['Stretch!', 'stretch'], ['stand on one leg', 'stand_on_one_leg'], ['look around', 'look_around']]) assert.equal(quickMatch(t), n, t);
  for (const t of ['give me a', 'give me a minute', 'hug your friends for me sometime', 'I need a kick']) assert.equal(quickMatch(t), null, t);
});
test('the reader is told every joint and move, how she stands and what she last did', async () => {
  for (const j of Object.keys(JOINTS)) if (!j.startsWith('face.')) assert.ok(READER_PROMPT.includes(`${j} (`), j);
  for (const n of MOVE_NAMES) if (!/^(face|look)_/.test(n)) assert.ok(READER_PROMPT.includes(n), n);
  assert.equal(situation('', null), '');
  const m = new Mind(), seen = [], raw = { action: 'move', steps: [{ use: 'bow', speed: 0.5 }], repeat: 1, after: 'rest' };
  m.sample = { json: async p => { seen.push(p); return raw; } }; await m.readCommand('bow slowly', 'standing normally'); await m.readCommand('faster', 'torso.bend 42');
  assert.match(seen[1], /How she is now: torso\.bend 42/); assert.match(seen[1], /last movement you wrote: .*"use":"bow","speed":0\.5/); assert.ok(recall(null) === null);
});
test('motion starts and ends where it should, at the speeds asked for', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ${b}`);
  let [x, v] = glide(2, 3, 10, -4, 0.7, 0); near(x, 2); near(v, 3); [x, v] = glide(2, 3, 10, -4, 0.7, 0.7); near(x, 10); near(v, -4);
  assert.equal(through(1, -1), 0); assert.ok(through(2, 1) > 0);
  for (const dt of [1 / 144, 1 / 60, 0.1]) { const s = new Spring(0); for (let t = 0; t < 3; t += dt) s.to(1, 34, 0.6, dt); assert.ok(Math.abs(s.x - 1) < 0.01); }
});
test('sitting down stays, gestures fade in and out, and a freeze holds the pose', () => {
  const a = new Acting(new Clips(JSON.parse(fs.readFileSync(new URL('../web/motions.json', import.meta.url))))), now = { talking: false, listening: false, tone: 'calm', ahead: 0, moving: 0, still: false, held: false };
  const run = (s, more) => { let worst = 0, last = null; for (let t = 0; t < s; t += 1 / 60) { a.update(1 / 60, { ...now, ...more }); for (const [b, q] of Object.entries(a.main.pose.turns)) { assert.ok(Math.abs(Math.hypot(...q) - 1) < 1e-6, b); if (last) worst = Math.max(worst, 2 * Math.acos(Math.min(1, Math.abs(q.reduce((s, x, i) => s + x * last[b][i], 0))))); } last = structuredClone(a.main.pose.turns); } return worst * 180 / Math.PI; };
  assert.ok(run(2) < 5); const s = a.perform('wave'); assert.ok(s > 2.5 && a.face === 'smile'); assert.ok(run(s + 1) < 30); assert.equal(a.scene, null);
  a.perform('sit_down'); run(6); assert.equal(a.posture, 'sit'); assert.ok(a.main.pose.hips[2] < -0.4); a.perform('wave'); run(1); assert.ok(a.overW > 0.9 && a.main.pose.hips[2] < -0.4);
  a.drop(); a.perform('sit_up'); run(5); assert.equal(a.posture, 'stand'); a.perform('dance'); run(2); assert.ok(run(1, { still: true }) < 1); run(1, { ahead: 1, moving: 1 }); a.drop(); run(1, { ahead: 1, moving: 1 }); assert.equal(a.mode, 'walk');
});

test('a recording that takes her somewhere says how far, and leaves her hips over her own spot', () => {
  const file = JSON.parse(fs.readFileSync(new URL('../web/motions.json', import.meta.url))), a = new Acting(new Clips(file)), now = { talking: false, listening: false, tone: 'calm', ahead: 0, moving: 0, still: false, held: false };
  for (const c of file.travels) assert.ok(file.clips[c], c);
  for (const n of ['cartwheel', 'cartwheel_right']) {
    a.drop(); for (let i = 0; i < 90; i++) a.update(1 / 60, now); assert.equal(a.main.path, null);
    const s = a.perform(n); let path; for (let t = 0; t < s - 0.05; t += 1 / 60) { a.update(1 / 60, now); path = a.main.path; assert.ok(Math.hypot(a.main.pose.hips[0], a.main.pose.hips[2]) < 0.3); }
    assert.ok(path[1] > 2 && path[1] < 3 && Math.abs(path[0]) < 0.4, `${n} ${path}`); for (let i = 0; i < 30; i++) a.update(1 / 60, now); assert.equal(a.main.path, null);
  }
});

test('a dance lands on the beat of the music, whatever its tempo', async () => {
  const { keepTime } = await import('../src/renderer/rhythm.js');
  for (const bpm of [62, 95, 128, 174]) for (const gap of [0.5, 0.8, 1.2]) {
    let at = 3.37, beat = 0; const dt = 1 / 60; let pace; const seen = [];
    for (let i = 0; i < 60 * 12; i++) { beat += bpm / 60 * dt; pace = keepTime({ bpm, beat }, at, gap); at += pace / gap * dt; if (i > 60 * 8) { const r = [0.25, 0.5, 1, 2].map(k => Math.abs((beat * k - at) - Math.round(beat * k - at))); seen.push(Math.min(...r)); } }
    assert.ok(Math.max(...seen) < 0.06, `${bpm} at ${gap}: off by ${Math.max(...seen)}`); assert.ok(pace > 0.6 && pace < 1.6, `${bpm} at ${gap}: pace ${pace}`);
  }
});

test('named dances fill whole beats and come with a way to stop', () => {
  for (const n of ['disco', 'robot', 'salsa', 'waltz', 'twist', 'macarena', 'floss', 'charleston', 'ballet', 'headbang', 'air_guitar', 'ymca']) {
    assert.equal(quickMatch(`do the ${n.replace('_', ' ')}`) ?? n, n); assert.ok(LIBRARY[n].dance && LIBRARY[n].steps.every(s => s.beat), n);
    assert.ok(cleanMove({ steps: [{ use: n }] }).steps.every(s => s.beat || s.clip === n && SCENES[n].dance), n);
  }
});

test('her face follows the feel of what is said, and stays quiet when there is nothing to go on', async () => {
  const { feeling } = await import('../src/feeling.js'), look = t => feeling(t)?.look ?? null;
  for (const [t, want] of [['my dog died yesterday', 'concerned'], ['I got the job!!', 'delighted'], ['hahaha that is so good', 'laugh'], ['I’m not happy', 'concerned'], ["I'm not sad anymore", 'warm'], ['thank you so much', 'touched'], ['where are you from?', 'curious'],
    ['the train is at nine', null], ['', null], [undefined, null], ['estoy triste 😢', 'concerned'], ['no way, that is insane', 'amazed'], ['shut up', 'hurt'], ['Helloooo', null], ['hey', 'warm'], ['I lost my job', 'concerned']]) assert.equal(look(t), want, t);
});
