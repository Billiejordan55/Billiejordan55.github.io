import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { ALL, EYES, HAIRS, LIPS, SKINS, SLIDERS, START, STARTS, STYLES, YOUNGEST, describe, grown, surprise, tidy } from '../web/looks.js';
import { OUTFITS } from '../src/renderer/wardrobe.js';
const web = new URL('../web/', import.meta.url), maker = new URL('maker/', web), F = JSON.parse(fs.readFileSync(new URL('face.json', maker))), raw = zlib.inflateRawSync(Buffer.from(F.data, 'base64')), all = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length);
const KIND = { float32: Float32Array, uint16: Uint16Array, uint8: Uint8Array, int8: Int8Array, uint32: Uint32Array }, get = ([at, n, kind]) => new KIND[kind](all, at, n);
const field = f => { const on = get(f.at), b = get(f.by), n = on.length, by = new Float32Array(n * 3); for (let c = 0; c < 3; c++) for (let i = 0, was = 0, q = c * n; i < n; i++, q++) { was = (was + (b[q] | b[q + n * 3] << 8)) & 65535; by[i * 3 + c] = (was << 16 >> 16) * f.size / 32767; } return { on, by }; };
const face = F.pieces.face, BASE = get(face.position), SHAPES = Object.fromEntries(Object.entries(face.shape).map(([n, f]) => [n, field(f)]));
const shaped = asked => { const look = grown(asked), P = BASE.slice(), mix = look.start ? [[`start${look.start}`, 1]] : []; for (const n in F.sliders) if (look[n]) mix.push([n, look[n] > 0 ? look[n] * F.sliders[n][1] : -look[n] * F.sliders[n][0]]); for (const [n, w] of mix) { const { on, by } = SHAPES[n]; for (let i = 0; i < on.length; i++) for (let c = 0; c < 3; c++) P[on[i] * 3 + c] += by[i * 3 + c] * w; } return P; };

test('a look read from storage is always one that can be drawn', () => {
  assert.deepEqual(tidy(null), START); const odd = tidy({ start: 99, skin: 'green', hair: '__proto__', eyes: 7, jawWidth: 40, blush: -3, chinLength: 'long', evil: 1, outfit: 'x'.repeat(99) });
  assert.equal(odd.start, 0); assert.equal(odd.skin, START.skin); assert.equal(odd.hair, START.hair); assert.equal(odd.jawWidth, 1); assert.ok(!('blush' in odd)); assert.ok(!('evil' in odd) && !('chinLength' in odd)); assert.equal(odd.outfit.length, 40); assert.deepEqual(tidy(odd), odd);
});
test('a surprise is always a whole, valid look', () => { let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647; const seen = new Set(); for (let i = 0; i < 300; i++) { const l = surprise(r); assert.deepEqual(tidy(l), l); seen.add(l.start + l.skin + l.hair + l.style); assert.match(describe(l, 30), /^a woman of 30 with /); assert.doesNotMatch(describe(l, 30), /undefined/); } assert.ok(seen.size > 200); });
test('every choice has what it needs to be drawn', () => {
  for (const s in STYLES) assert.ok(fs.existsSync(new URL(`hair-${s}.json`, maker)), s); for (let i = 0; i < STARTS; i++) { assert.ok(fs.existsSync(new URL(`start-${i}.webp`, maker))); for (const s of ['', '-phone']) assert.ok(fs.existsSync(new URL(`face-${i}${s}.webp`, maker)), `face ${i}${s}`); if (i) assert.ok(SHAPES[`start${i}`]); }
  for (const p of ['marks', 'fine', 'strands', 'iris']) for (const s of ['', '-phone']) assert.ok(fs.existsSync(new URL(`${p}${s}.webp`, maker)), p + s); for (const o of Object.values(OUTFITS)) if (o.file) assert.ok(fs.existsSync(new URL(`wardrobe/${o.file}.json`, maker)), o.file);
  for (const g of ['Face', 'Eyes', 'Nose', 'Mouth']) for (const [n] of SLIDERS[g]) assert.ok(SHAPES[n] && F.sliders[n], n); assert.equal(new Set(ALL.map(a => a.id)).size, ALL.length); for (const list of [SKINS, HAIRS, EYES, LIPS]) for (const c of Object.values(list)) assert.ok(c === null || /^#[0-9a-f]{6}$/.test(c)); assert.ok(YOUNGEST >= 21);
  const app = fs.readFileSync(new URL('app.js', web), 'utf8'), [, small, full] = app.match(/MADE_BYTES = small \? (\d+) : (\d+)/); assert.equal(fs.statSync(new URL('body.json', maker)).size, +full); assert.equal(fs.statSync(new URL('body-phone.json', maker)).size, +small);
});
// A child's face is short below the eyes, with big eyes and a small nose and chin. Whatever the sliders say, these stay on the grown-up side.
test('the sliders can’t make a face with a child’s proportions', () => {
  const M = F.measures, at = (P, i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], d = (P, [a, b]) => Math.hypot(...at(P, a).map((v, k) => v - at(P, b)[k])), of = P => { const wide = d(P, [M[1], M[15]]); return { lower: d(P, [M[27], M[8]]) / wide, eyes: d(P, [M[36], M[39]]) / wide, nose: d(P, [M[27], M[33]]) / wide }; };
  const worst = { faceWidth: 1, chinLength: -1, chinWidth: -1, cheeks: 1, eyeSize: 1, eyeHeight: -1, noseLength: -1, mouthHeight: -1, jawWidth: -1 }; let s = 3; const r = () => (s = s * 16807 % 2147483647) / 2147483647, names = Object.keys(F.sliders);
  for (let start = 0; start < STARTS; start++) { const was = of(shaped({ start })); for (const l of [worst, ...Array.from({ length: 30 }, () => Object.fromEntries(names.map(n => [n, r() < .5 ? -1 : 1])))]) { const m = of(shaped({ start, ...l })); assert.ok(m.lower > was.lower * 0.93 && m.eyes < was.eyes * 1.12 && m.nose > was.nose * 0.92, JSON.stringify({ start, l, was, m })); } }
});
