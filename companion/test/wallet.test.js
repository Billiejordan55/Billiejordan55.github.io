import test from 'node:test';
import assert from 'node:assert/strict';
import { Wallet, COIN } from '../web/wallet.js';

const doc = (data, { broken } = {}) => ({ data, writes: 0, async set(v) { this.writes++; if (broken) throw { code: 'nope' }; await 0; this.data = v; } });
const first = async (d, live) => { d.live = live; const s = { exists: !!d.data, data: () => d.data }; live(s); return s; };
const open = async (data, opts) => { const d = doc(data), w = new Wallet(opts); await w.open(d, first); return { w, d }; };

test('a new wallet starts with play coins and writes nothing until something changes', async () => {
  const { w, d } = await open(); assert.equal(w.coins, COIN.start); assert.equal(d.writes, 0);
  assert.equal(new Wallet().spend(1), false, 'not before it has loaded');
});
test('nothing can be bought twice, or without enough coins', async () => {
  const { w } = await open({ coins: 300 });
  assert.equal(w.buy('lamp', 301), false); assert.equal(w.buy('lamp', 200), true); assert.equal(w.buy('lamp', 50), false); assert.equal(w.coins, 100);
  for (const n of [101, -5, 0, 1.5, NaN, '5']) assert.equal(w.spend(n), false); assert.equal(w.coins, 100);
});
test('returning gives back what was paid and puts the thing away', async () => {
  const { w } = await open(); w.buy('lamp', 250); w.use('lamp'); assert.ok(w.uses('lamp'));
  assert.ok(w.grant('gift')); assert.ok(!w.grant('gift')); assert.ok(w.refund('gift')); assert.equal(w.coins, COIN.start - 250);
  assert.equal(w.refund('lamp'), true); assert.equal(w.refund('lamp'), false); assert.equal(w.coins, COIN.start); assert.ok(!w.uses('lamp'));
});
test('things in the same place swap, others stay', async () => {
  const { w } = await open(null, { slotOf: id => ({ glasses: 'eyes', visor: 'eyes' })[id] }); for (const id of ['glasses', 'visor', 'lamp']) w.buy(id, 10);
  w.use('glasses'); w.use('lamp'); w.use('visor'); assert.deepEqual(w.using, ['lamp', 'visor']); w.use('visor', false); assert.deepEqual(w.using, ['lamp']); assert.equal(w.use('hat'), false);
});
test('the daily coins come once a day, and chat pays up to its limit', async () => {
  let t = new Date(2026, 11, 27, 12).getTime(); const { w } = await open(null, { now: () => t });
  assert.ok(w.daily()); assert.ok(!w.daily()); let paid = 0; for (let i = 0; i < 15; i++) paid += w.chatted(); assert.equal(paid, COIN.messages);
  assert.equal(w.coins, COIN.start + COIN.daily + COIN.message * COIN.messages); t += 864e5; assert.ok(w.daily()); assert.ok(w.chatted());
});
test('every seventh check-in pays a bonus, even with days missed in between', async () => {
  let t = new Date(2026, 0, 1, 12).getTime(); const { w } = await open({ coins: 0 }, { now: () => t });
  for (let i = 1; i <= 7; i++) { assert.equal(w.untilBonus, 8 - i); const had = w.coins; assert.ok(w.daily()); assert.equal(w.coins - had, i === 7 ? COIN.daily + COIN.bonus : COIN.daily); t += i * 864e5; }
  assert.equal(w.untilBonus, 7);
});
test('everything is saved and comes back, and other tabs keep in step', async () => {
  const { w, d } = await open(); w.buy('lamp', 250); w.use('lamp'); w.give('tea', 20); await w.writing; assert.ok(d.writes <= 2);
  const again = await open(d.data); assert.equal(again.w.coins, COIN.start - 270); assert.ok(again.w.uses('lamp')); assert.equal(again.w.gifts[0].id, 'tea');
  let told = 0; again.w.watch(() => told++); again.d.live({ exists: true, data: () => ({ coins: 5 }) }); assert.equal(again.w.coins, 5); assert.equal(told, 1);
});
test('a wallet that could not be read works for the visit and is never written over', async () => {
  const d = doc({ coins: 9 }), w = new Wallet(); assert.equal(await w.open(d, async () => null), false); assert.ok(w.buy('lamp', 100)); assert.equal(d.writes, 0);
});
test('damaged numbers can not make coins out of nothing', async () => {
  const { w } = await open({ coins: -40, owned: { lamp: 'x' }, using: ['lamp', 'ghost'] }); assert.equal(w.coins, 0); assert.deepEqual(w.using, ['lamp']); w.refund('lamp'); assert.equal(w.coins, 0);
});
