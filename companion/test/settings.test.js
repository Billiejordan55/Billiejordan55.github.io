import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Settings, ALL, OPTIONS, SECTIONS, PRESETS, fits } from '../web/settings.js';
import { Keys } from '../web/keys.js';

const disk = (v = null) => ({ v, getItem() { return this.v; }, setItem(k, x) { this.v = x; } });
const store = data => ({ data, writes: 0, async set(d) { this.writes++; this.data = structuredClone(d); } });
const first = async (d, live) => { d.live = live; const s = { exists: !!d.data, data: () => d.data }; live(s); return s; };

test('every setting has a section, a sound starting value and a place in every preset', () => {
  for (const s of Object.keys(OPTIONS)) assert.ok(SECTIONS[s]);
  for (const o of Object.values(ALL)) { assert.ok(o.label); if (!o.bound) assert.equal(fits(o, o.start), o.start, o.id); }
  for (const p of Object.values(PRESETS)) for (const o of OPTIONS.graphics.filter(o => o.part)) assert.equal(fits(ALL[o.id], p[o.id]), p[o.id], o.id);
});
test('every setting is used somewhere on the page', () => {
  const code = ['wiring.js', 'app.js'].map(f => fs.readFileSync(new URL(`../web/${f}`, import.meta.url), 'utf8')).join('');
  for (const o of Object.values(ALL)) if (!o.offered) assert.ok(code.includes(`'${o.id}'`) || (o.part && code.includes(`g.${o.id.slice(4)}`)) || (/^cam\./.test(o.id) && code.includes(`'${o.id.slice(4)}'`)), o.id);
});
test('graphics stay on the device, the rest follows the user', async () => {
  const d = store(), here = disk(), s = new Settings(here); await s.open(d, first); assert.equal(d.writes, 0, 'nothing is written on opening');
  s.set('a11y.text', 1.2); s.set('gfx.light', 1.3); s.set('gfx.preset', 'low'); await s.writing;
  assert.deepEqual(d.data, { values: { 'a11y.text': 1.2 }, extra: {} }); assert.equal(d.writes, 1);
  const phone = new Settings(disk()); await phone.open(d, first); assert.equal(phone.get('a11y.text'), 1.2); assert.equal(phone.get('gfx.preset'), 'auto');
  const same = new Settings(here); assert.equal(same.get('gfx.light'), 1.3, 'at once, before anything is read');
});
test('someone else on this browser does not get the last person’s settings', async () => {
  const here = disk(), a = new Settings(here); await a.open(store(), first); a.set('chat.times', true); await a.writing;
  const b = new Settings(here); await b.open(store(), first); assert.equal(b.get('chat.times'), false);
});
test('a preset sets the details, and changing one makes it custom', () => {
  const s = new Settings(disk()); assert.equal(s.graphics, null); s.set('gfx.preset', 'medium'); assert.equal(s.graphics.blur, false); assert.equal(s.graphics.scale, 0.85);
  s.set('gfx.blur', true); assert.equal(s.get('gfx.preset'), 'custom'); assert.deepEqual([s.graphics.blur, s.graphics.scale, s.graphics.shadows], [true, 0.85, 'low']);
  s.restore('graphics'); assert.equal(s.graphics, null);
});
test('nonsense is ignored', () => {
  const s = new Settings(disk('{"values":{"a11y.text":99,"chat.times":"yes","gfx.preset":"mega","nope":1}}')); assert.equal(s.get('a11y.text'), 1.5); assert.equal(s.get('chat.times'), false); assert.equal(s.get('gfx.preset'), 'auto');
  assert.equal(s.set('chat.length', 'epic'), false); assert.ok(new Settings(disk('{broken'))); assert.ok(new Settings(undefined)); assert.equal(fits(ALL['chat.length'], 'toString'), undefined);
});
test('volumes include the master volume', () => { const s = new Settings(disk()); let heard; s.watch('sound.effects', () => { heard = s.level('sound.effects'); }); s.set('sound.master', 0.5); assert.equal(heard, 0.25); });

const press = (code, more = {}) => ({ code, target: { tagName: 'BODY' }, preventDefault() { this.used = true; }, ...more });
const make = () => { let kept = {}; const ran = [], k = new Keys({ saved: () => kept, save: v => { kept = v; }, blocked: () => k.off }); k.add({ id: 'talk', label: 'Talk', group: 'a', key: 'KeyT', run: () => ran.push('talk') }); k.add({ id: 'view', label: 'View', group: 'a', key: 'KeyR', run: () => ran.push('view') }); k.add({ id: 'walk', label: 'Walk', group: 'b', key: 'KeyW' }); return { k, ran, kept: () => kept }; };
test('shortcuts rest while typing, in dialogs and with other keys held', () => {
  const { k, ran } = make(); assert.ok(k.press(press('KeyT')));
  for (const e of [press('KeyT', { target: { tagName: 'TEXTAREA' } }), press('KeyT', { target: { tagName: 'INPUT', type: 'text' } }), press('KeyT', { target: { tagName: 'INPUT', type: 'range' } }), press('KeyT', { target: { tagName: 'SELECT' } }), press('KeyT', { target: { tagName: 'DIV', isContentEditable: true } }), press('KeyT', { ctrlKey: true }), press('KeyT', { metaKey: true }), press('KeyT', { altKey: true }), press('KeyT', { repeat: true }), press('KeyW'), press('KeyQ')]) assert.equal(k.press(e), false);
  k.off = true; assert.equal(k.press(press('KeyT')), false); assert.deepEqual(ran, ['talk']);
});
test('a key can be moved, taken over, cleared and put back', () => {
  const { k, ran, kept } = make(); assert.equal(k.change('talk', 'KeyR').took.id, 'view'); k.press(press('KeyR')); assert.deepEqual(ran, ['talk']); assert.equal(k.key('view'), '');
  assert.equal(k.change('talk', 'Escape').ok, false); k.change('talk', 'KeyT'); assert.deepEqual(kept(), { view: '' }); k.change('walk', 'KeyZ'); assert.equal(k.idFor('KeyZ'), 'walk'); k.change('walk', ''); assert.equal(k.idFor('KeyZ'), null); k.reset(); assert.equal(k.moved, false); assert.equal(k.key('view'), 'KeyR');
});
