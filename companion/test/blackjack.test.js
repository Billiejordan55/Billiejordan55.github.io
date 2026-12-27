import test from 'node:test';
import assert from 'node:assert/strict';
import { Blackjack, shoe, total } from '../web/blackjack.js';

// Deals these cards in order: player, dealer, player, dealer's hidden card, then the rest.
const game = order => { const g = new Blackjack(); g.cards = [...Array(100).fill('2C'), ...order.split(' ').reverse()]; return g; };
const end = out => out.at(-1);

test('the shoe holds six whole decks, and shuffles differ', () => {
  const a = shoe(), n = {}; for (const c of a) n[c] = (n[c] ?? 0) + 1;
  assert.equal(a.length, 312); assert.equal(Object.keys(n).length, 52); assert.ok(Object.values(n).every(x => x === 6)); assert.notDeepEqual(a, shoe());
});
test('aces count as 11 until that would go over', () => {
  assert.deepEqual(total(['AS', '6D']), { sum: 17, soft: true }); assert.deepEqual(total(['AS', '6D', 'KH']), { sum: 17, soft: false }); assert.deepEqual(total(['AS', 'AD', '9H']), { sum: 21, soft: true });
});
test('blackjack pays 3 to 2 at once, and ties with the dealer’s', () => {
  let g = game('AS 9D KH 7C'), r = end(g.deal(10)); assert.equal(r.results[0].how, 'blackjack'); assert.equal(r.back, 25); assert.equal(g.dealer.length, 2);
  g = game('AS AD KH KC'); r = end(g.deal(10)); assert.equal(r.results[0].how, 'push'); assert.equal(r.back, 10);
  g = game('9S AD KH KC'); r = end(g.deal(10)); assert.equal(r.results[0].how, 'lose'); assert.equal(g.phase, 'over');
});
test('going over loses at once and the dealer draws nothing', () => {
  const g = game('TS 6D 6H TC KD'); g.deal(20); const r = end(g.act('hit')); assert.equal(r.results[0].how, 'bust'); assert.equal(r.back, 0); assert.equal(g.dealer.length, 2); assert.equal(g.act('hit'), null);
});
test('the dealer draws to 17 and stands on a soft one', () => {
  let g = game('TS 6D 9H TC 5D'); g.deal(20); let r = end(g.act('stand')); assert.equal(total(g.dealer).sum, 21); assert.equal(r.results[0].how, 'lose');
  g = game('TS AD 8H 6C 5D'); g.deal(20); r = end(g.act('stand')); assert.equal(g.dealer.length, 2); assert.equal(r.results[0].how, 'win'); assert.equal(r.back, 40);
});
test('doubling takes one card and twice the bet', () => {
  const g = game('6S 6D 5H TC KD TH'); g.deal(20); assert.ok(g.choices.includes('double')); const r = end(g.act('double')); assert.equal(r.staked, 40); assert.equal(r.back, 80);
});
test('a pair splits into hands played one after the other, and 21 on a split is not blackjack', () => {
  const g = game('8S 6D 8H TC KD 3S TH 5C'); g.deal(10); g.act('split'); assert.equal(g.hands.length, 2); assert.equal(g.at, 0); assert.deepEqual(g.hands.map(h => h.cards.join()), ['8S,KD', '8H,3S']);
  g.act('stand'); assert.equal(g.at, 1); const r = end(g.act('double')); assert.equal(r.staked, 30); assert.deepEqual(r.results.map(x => x.how), ['lose', 'push']);
  const a = game('AS 6D AH TC KD QS 9C'); a.deal(10); const s = end(a.act('split')); assert.deepEqual(s.results.map(x => x.how), ['win', 'win']); assert.equal(s.back, 40);
});
test('a hand in progress can be saved and picked up again', () => {
  const g = game('TS 6D 5H TC 6S 2D'); g.deal(10); const h = new Blackjack(JSON.parse(JSON.stringify(g))); assert.deepEqual(h.choices, g.choices); h.act('hit'); assert.equal(h.phase, 'over'); assert.equal(h.deal(0), null);
});
test('over many hands of simple play the house keeps a small edge', () => {
  const g = new Blackjack(); let staked = 0, back = 0;
  for (let i = 0; i < 40000; i++) { let out = g.deal(10); while (g.phase === 'play') out = g.act(total(g.hand.cards).sum < 17 ? 'hit' : 'stand'); staked += end(out).staked; back += end(out).back; }
  const edge = 1 - back / staked; assert.ok(edge > 0.02 && edge < 0.09, `${edge}`); // copying the dealer costs about 5.5%
});
test('moves at the table are understood when typed or spoken, and ordinary talk is left to her', async () => {
  const { heard } = await import('../web/table.js');
  for (const [t, w] of [['Hit me!', 'hit'], ['okay, one more card please', 'hit'], ['I’ll stand', 'stand'], ['stay', 'stay'], ['double down', 'double'], ['Split them.', 'split'], ['deal me in', 'deal'], ['another hand', 'deal'], ['let’s stop playing', 'leave'], ['cash out', 'leave']]) assert.equal(heard(t, true), w === 'stay' ? 'stand' : w, t);
  assert.deepEqual(heard('bet 50', true), { bet: 50 }); assert.deepEqual(heard("I'm all in", true), { bet: Infinity });
  for (const t of ['stand up', 'what would you do?', 'I hit my head today', 'should I hit or stand?', 'deal with it', 'hold my hand']) assert.equal(heard(t, true), null, t);
  for (const t of ['Let’s play blackjack', 'can we play cards?', 'do you want to play a game of blackjack with me', 'Play blackjack']) assert.equal(heard(t, false), 'open', t);
  for (const t of ['hit me', 'stand', 'I lost at blackjack once', 'who plays cards these days']) assert.equal(heard(t, false), null, t);
});
