import test from 'node:test';
import assert from 'node:assert/strict';
import { Achievements, ACHIEVEMENTS, listed, prize } from '../web/achievements.js';
import { Wallet, COIN } from '../web/wallet.js';
import { GOODS } from '../web/goods.js';

const doc = data => ({ data, writes: 0, async set(v) { this.writes++; await 0; this.data = v; } });
const first = async (d, live) => { d.live = live; const s = { exists: !!d.data, data: () => d.data }; live(s); return s; };
const open = async ({ money = doc(), kept = doc(), broken } = {}) => {
  const wallet = new Wallet(), told = [], a = new Achievements({ wallet, earned: l => told.push(...l) });
  await wallet.open(broken ?? money, broken ? async () => null : first); await a.open(kept, first); return { wallet, a, told, money, kept };
};
const settle = async ({ a, wallet }) => { await a.writing; await wallet.writing; };

test('every achievement can be shown, and its reward is coins, something in the store, or marked as coming', () => {
  assert.equal(new Set(ACHIEVEMENTS.map(a => a.id)).size, ACHIEVEMENTS.length);
  for (const a of ACHIEVEMENTS) { assert.ok(a.name && a.how && prize(a), a.id); if (typeof a.gives === 'string') assert.ok(GOODS[a.gives] || a.soon, a.id); }
});
test('doing something once gives its reward once, and nothing is written before that', async () => {
  const s = await open(); assert.equal(s.kept.writes, 0); s.a.did('chat'); s.a.did('chat');
  assert.equal(s.wallet.coins, COIN.start + 100); assert.deepEqual(s.told.map(t => t.name), ['First words']); await settle(s);
  const again = await open(s); again.a.did('chat'); assert.equal(again.wallet.coins, COIN.start + 100); assert.equal(again.told.length, 0);
});
test('what was done while the page was still loading counts', async () => {
  const wallet = new Wallet(), a = new Achievements({ wallet }); a.did('chat'); assert.equal(a.count, 0);
  await a.open(doc(), first); assert.ok(a.has('hello')); assert.equal(wallet.coins, COIN.start); await wallet.open(doc(), first); assert.equal(wallet.coins, COIN.start + 100);
});
test('some need several different things, and repeats do not count', async () => {
  const s = await open(); for (const id of ['tea', 'tea', 'cook']) s.a.did('activity', id); assert.ok(s.a.has('evening')); assert.ok(!s.a.has('regular')); await settle(s);
  const again = await open(s); again.a.did('activity', 'draw'); assert.ok(again.a.has('regular')); assert.ok(again.wallet.owns('holo_planet')); assert.ok(again.wallet.owns('string_lights'));
  for (const id of ['met', 'pet', 'praise', 'treat']) again.a.did('ruby', id); assert.ok(!again.a.has('tricks'), 'petting is not a trick');
});
test('something they already own is replaced by what it costs', async () => {
  const s = await open(); s.wallet.buy('headphones', GOODS.headphones.price); s.a.did('music'); assert.equal(s.wallet.coins, COIN.start); assert.match(s.a.state.paid.music, /coins/);
});
test('a natural blackjack also counts as a win', async () => { const { a } = await open(); a.did('blackjack', 'natural'); assert.ok(a.has('cards') && a.has('natural')); });
test('a reward that does not exist yet is owed, then handed over', async () => {
  const had = GOODS.reward_crop_top; delete GOODS.reward_crop_top;
  try {
    const s = await open(); for (const id of ['home', 'beach', 'cafe']) s.a.did('photo', id); assert.ok(s.a.has('album')); assert.ok(!s.a.state.paid.album); assert.ok(s.told.at(-1).soon); assert.ok(!listed().some(a => a.id === 'outfit')); await settle(s);
    GOODS.reward_crop_top = { id: 'reward_crop_top', name: 'Crop top', price: 0, reward: true };
    const later = await open(s); assert.ok(later.wallet.owns('reward_crop_top')); assert.ok(listed().some(a => a.id === 'outfit'));
  } finally { delete GOODS.reward_crop_top; if (had) GOODS.reward_crop_top = had; }
});
test('rewards wait when the wallet could not be read, and come next time', async () => {
  const s = await open({ broken: doc({ coins: 7 }) }); s.a.did('chat'); assert.ok(s.a.has('hello')); assert.ok(!s.a.state.paid.hello); await settle(s);
  const next = await open({ kept: s.kept }); assert.equal(next.wallet.coins, COIN.start + 100);
});
test('two tabs never lose each other’s progress', async () => {
  const s = await open(); s.a.did('activity', 'tea'); await settle(s); s.kept.live({ exists: true, data: () => ({ done: { hello: 5 }, paid: { hello: '100 coins' }, seen: { regular: ['cook'] } }) });
  assert.ok(s.a.has('hello') && s.a.has('evening')); assert.deepEqual([...s.a.state.seen.regular].sort(), ['cook', 'tea']);
});
test('damaged data is ignored', async () => { const { a, wallet } = await open({ kept: doc({ done: { hello: 'x', nope: 3 }, paid: 4, seen: { regular: 'tea' } }) }); assert.equal(a.count, 0); assert.equal(wallet.coins, COIN.start); });
