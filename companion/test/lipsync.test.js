import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { track, timed, mouthAt, english, encode, learnWords, sayNumber, fitToSound, Reader } from '../src/lipsync.js';
import { Lips } from '../src/renderer/lips.js';

const sounds = (t, l) => track(t, l).filter(s => s.sound).map(s => s.sound).join(' ');
learnWords(fs.readFileSync(new URL('../web/words.txt', import.meta.url), 'utf8'));

test('English words are said as they sound, not as they are spelled', () => {
  assert.equal(sounds('though'), 'DH OW'); assert.equal(sounds('women'), 'W IH M AH N'); assert.equal(sounds("You'd love Mira's photos."), 'Y UW D L AH V M IH R AH Z F OW T OW Z');
  assert.equal(english('blorfing').at(-1), 'NG'); assert.ok(sounds('Zorble').startsWith('Z')); assert.equal(encode(['M', 'AA1']).length, 2);
});
test('numbers are read out', () => {
  assert.equal(sayNumber(20), 'twenty'); assert.equal(sayNumber(1234), 'one thousand two hundred and thirty four');
  assert.equal(sounds('20'), sounds('twenty')); assert.equal(sounds('2026'), sounds('twenty twenty six')); assert.equal(sounds('3.5%'), sounds('three point five percent')); assert.equal(sounds('$1,500'), sounds('one thousand five hundred dollars'));
});
test('other languages move her lips too', () => {
  assert.equal(sounds('mañana', 'es'), 'M AA N Y AA N AA'); assert.equal(sounds('また明日ね').slice(0, 9), 'M AA T AA'); assert.equal(sounds('사랑해', 'ko'), 'S AA R AA NG HH EH');
  assert.equal(sounds('Привет', 'ru'), 'P R IY V Y EH T'); assert.equal(sounds('über', 'de'), 'UE B EH R'); assert.equal(sounds('नमस्ते', 'hi'), 'N AH M AH S T EY'); assert.ok(track('你好，今天怎么样？', 'zh').filter(s => s.sound).length >= 11); assert.ok(sounds('مرحبا', 'ar').startsWith('M'));
});
test('lips meet on every m, b and p, and the lip reaches the teeth on f and v', () => {
  for (const text of ['Maybe my baby bumped a big purple pumpkin.', 'Five of us drove over.', 'Remember, Bob promised me!']) {
    const t = track(text); for (const s of t) { const m = mouthAt(t, s.at + s.ms / 2); if (/^[MBP]$/.test(s.sound)) assert.ok(m.press > 0.99 && m.gap < 0.01, `${text} ${s.sound}`); if (/^[FV]$/.test(s.sound)) assert.ok(m.tuck > 0.99); }
  }
});
test('vowels look different, neighbours blend, and nothing jumps', () => {
  const mid = (w, v) => { const t = track(w), s = t.find(x => x.sound === v); return mouthAt(t, s.at + s.ms / 2); };
  assert.ok(mid('hot', 'AA').gap > mid('hit', 'IH').gap + 2); assert.ok(mid('see', 'IY').wide > 1.5); assert.ok(mid('blue', 'UW').out > 4.5 && mid('blue', 'UW').wide < -3);
  const at = w => { const t = track(w); return mouthAt(t, t[0].at + t[0].ms / 2).out; }; assert.ok(at('stew') > at('stay') + 0.3, 'lips round early for "oo"');
  const t = track('Would you like to move the blue sofa, or shall we keep it?'); let was = mouthAt(t, -500);
  for (let ms = -490; ms < t.total + 500; ms += 10) { const m = mouthAt(t, ms); for (const k in m) assert.ok(Number.isFinite(m[k]) && Math.abs(m[k] - was[k]) < (/press|tuck|tongue/.test(k) ? 0.45 : 3), `${k} at ${ms}`); was = m; }
  assert.ok(was.gap < 1 && was.jaw < 1); assert.ok(mouthAt([], 0).gap < 1);
});
test('timing can come from the voice itself, or be found in its sound', () => {
  const t = timed([{ sound: 'M', at: 0, ms: 100 }, { sound: 'AA', at: 100, ms: 200 }]); assert.equal(t.total, 300); assert.ok(mouthAt(t, 50).press > 0.99);
  // "Sam", much slower than expected and after a long silence: hiss, then a loud hum, then a quieter one.
  const rate = 16000, out = new Float32Array(rate * 1.5), fill = (a, b, f) => { for (let i = a * rate; i < b * rate; i++) out[i] = f(i / rate); };
  let r = 1; const noise = () => { r = r * 16807 % 2147483647; return r / 2147483647 - 0.5; };
  fill(0.5, 0.7, () => 0.25 * noise()); fill(0.7, 1.05, x => 0.5 * Math.sin(x * 1200)); fill(1.05, 1.2, x => 0.12 * Math.sin(x * 900));
  const f = fitToSound(track('Sam'), out, rate); assert.deepEqual(f.map(s => s.sound), ['S', 'AE', 'M']);
  for (const [i, at] of [[0, 500], [1, 700], [2, 1050]]) assert.ok(Math.abs(f[i].at - at) <= 40, `${f[i].sound} at ${f[i].at}`);
});
test('text without sound moves her mouth word by word, then it stops', () => {
  const r = new Reader(); assert.equal(r.step(0.1), null); r.add('Hel'); r.add('lo the'); assert.ok(r.busy); let shut = 0, n = 0; r.add('re, Bob.');
  while (r.step(0.02) ?? r.busy) if (++n > 500) break; assert.ok(n > 30 && n < 120, `${n}`); assert.equal(r.busy, false); void shut;
});
test('a face is measured, and its lips land where they should', () => {
  // A tiny face: upper lip, lower lip, corners and chin, 2 mm apart at rest.
  const pos = [0, 0.001, 0, 0, -0.001, 0, 0.02, 0, 0, -0.02, 0, 0, 0, -0.05, 0], attr = a => ({ count: a.length / 3, getX: i => a[i * 3], getY: i => a[i * 3 + 1], getZ: i => a[i * 3 + 2] }), y = (u, l, c = 0) => attr([0, u, 0, 0, l, 0, 0, 0, 0, 0, 0, 0, 0, c, 0]);
  const shapes = { mouthClose: y(-0.003, 0.018), jawOpen: y(0, -0.017, -0.02), mouthLowerDownLeft: y(0, -0.004), mouthLowerDownRight: y(0, -0.004), mouthUpperUpLeft: y(0.004, 0), mouthUpperUpRight: y(0.004, 0) }, names = Object.keys(shapes);
  const l = new Lips([{ morphTargetDictionary: Object.fromEntries(names.map((n, i) => [n, i])), geometry: { morphTargetsRelative: true, attributes: { position: attr(pos) }, morphAttributes: { position: names.map(n => shapes[n]) } } }]);
  const gap = o => names.reduce((g, n) => g + (o[n] ?? 0) * l.shapes[n].gap, l.rest), mouth = m => ({ jaw: 0, gap: 0, wide: 0, out: 0, tongue: 0, teeth: 0, press: 0, tuck: 0, ...m });
  for (const m of [{ jaw: 8, gap: 11 }, { jaw: 4, gap: 1 }, { jaw: 0, gap: 5 }]) { const o = {}; l.apply(o, mouth(m)); assert.ok(Math.abs(gap(o) - m.gap) < 0.01, JSON.stringify(o)); assert.ok(Math.abs(o.jawOpen * 20 - m.jaw) < 0.01); }
  const smile = { jawOpen: 0.2 }; l.apply(smile, mouth({ jaw: 3, press: 1 })); assert.ok(gap(smile) < 0); // m still closes with the jaw held open by an expression
  assert.doesNotThrow(() => new Lips([]).apply({}, mouth({})));
});
