import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Wallet } from '../web/wallet.js';
import { GOODS, inKind, slotOf } from '../web/goods.js';
import { clothesRules, hasOutfit, outfitNamed, outfitNow, outfitOf, packFor, putOn } from '../web/clothes.js';

const web = f => new URL(`../web/${f}`, import.meta.url), code = fs.readFileSync(web('renderer/wardrobe.js'), 'utf8');
const outfits = Object.values(GOODS).filter(g => g.kind === 'outfit'), open = async () => { const w = new Wallet({ slotOf }); await w.open(null); return w; };

test('every outfit has its shape, its picture and a line in the wardrobe', () => {
  for (const g of outfits) {
    const m = code.match(new RegExp(`^  ${g.id}: \\{ name: '([^']+)'(?:, file: '(\\w+)')?`, 'm')); assert.ok(m, g.id); assert.equal(m[1], g.name);
    if (g.id !== 'brocade') assert.ok(fs.existsSync(web(`wardrobe/${m[2]}.json`)), g.id); assert.ok(fs.existsSync(web(`shop/${g.id}.webp`)), `${g.id} picture`);
  }
  assert.equal(fs.readFileSync(web('renderer/wardrobe.js'), 'utf8'), fs.readFileSync(new URL('../src/renderer/wardrobe.js', import.meta.url), 'utf8'), 'run build-web.sh');
});
test('she starts in the jacket, free clothes need no coins, and one outfit is worn at a time', async () => {
  const w = await open(), had = w.coins; assert.equal(outfitOf(w.using), 'brocade');
  assert.ok(putOn(w, 'crop_shorts')); assert.ok(putOn(w, 'tee_jeans')); assert.equal(outfitOf(w.using), 'tee_jeans'); assert.equal(w.using.length, 1); assert.equal(w.coins, had);
  assert.ok(putOn(w, 'brocade')); assert.equal(outfitOf(w.using), 'brocade');
});
test('clothes that cost coins, and rewards, have to be got first', async () => {
  const w = await open(); assert.equal(putOn(w, 'dress'), false); assert.equal(putOn(w, 'reward_crop_top'), false);
  w.buy('dress', GOODS.dress.price); assert.ok(putOn(w, 'dress')); w.grant('reward_crop_top'); assert.ok(hasOutfit(w, 'reward_crop_top')); assert.ok(putOn(w, 'reward_crop_top')); assert.equal(outfitOf(w.using), 'reward_crop_top');
  w.refund('dress'); assert.equal(putOn(w, 'dress'), false); assert.ok(inKind('outfit').some(g => g.reward));
});
test('plain requests change her clothes and ordinary talk does not', () => {
  for (const [t, id] of [['wear the dress', 'dress'], ['Put on the crop top', 'crop_shorts'], ['can you put your jacket back on?', 'brocade'], ['Mira, please change into something comfy', 'lounge'], ['put the bomber on', 'bomber'], ['wear your T-shirt and jeans again', 'tee_jeans'], ['try on the black crop top', 'reward_crop_top'], ['Get changed into the sweater please', 'sweater']]) assert.equal(outfitNamed(t), id, t);
  for (const t of ['I wore a dress today', 'should I wear a dress to the wedding?', 'take off your jacket', 'nice dress', 'put on some music', 'wear nothing', 'wear a bikini', 'what are you wearing?', 'put on a movie']) assert.equal(outfitNamed(t), null, t);
});
test('she knows what she has on and is only offered what is theirs', async () => {
  const w = await open(); let r = clothesRules(w); assert.match(r, /wearing your high-collared brocade/); assert.match(r, /\[crop_shorts\]/); assert.doesNotMatch(r, /\[dress\]/); assert.doesNotMatch(r, /neon stripes/);
  w.buy('emerald', 200); w.use('emerald'); assert.match(clothesRules(w), /emerald green/); putOn(w, 'crop_shorts'); r = clothesRules(w); assert.match(r, /wearing a cream crop top/); assert.doesNotMatch(r, /emerald/);
});
test('in Hollowmere she wears travelling clothes until something else is chosen, and nothing is saved', async () => {
  const w = await open(); putOn(w, 'tee_jeans'); packFor('traveller', w.using); assert.equal(outfitNow(w.using), 'traveller'); assert.equal(outfitOf(w.using), 'tee_jeans'); assert.match(clothesRules(w), /wearing travelling clothes/);
  putOn(w, 'crop_shorts'); assert.equal(outfitNow(w.using), 'crop_shorts'); packFor('traveller', w.using); packFor(null); assert.equal(outfitNow(w.using), 'crop_shorts');
});
test('the user’s characters have travelling clothes that fit over their own', () => {
  for (const who of ['man', 'woman']) {
    const j = JSON.parse(fs.readFileSync(web(`wardrobe/traveller-${who}.json`))), g = JSON.parse(fs.readFileSync(web(`you/${who}.json`))), body = g.meshes.flatMap(m => m.primitives).find(p => g.materials[p.material].name === 'body'), faces = g.accessors[body.indices].count / 3, bones = new Set(g.nodes.map(n => n.name));
    assert.ok(j.covers.length > 500 && Math.max(...j.covers) < faces, who); assert.ok(j.bones.every(b => bones.has(b)), who); assert.deepEqual(j.parts.map(p => p.name), ['breeches', 'gaiters', 'tunic', 'jerkin', 'belt', 'cowl']);
  }
});
