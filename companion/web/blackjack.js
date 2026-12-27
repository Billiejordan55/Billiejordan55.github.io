// The rules of blackjack and nothing else: no screen, no 3D, no money kept here. Cards are two letters, rank then suit: 'AS', 'TD'.
// Six decks. The dealer stands on every 17. Blackjack pays 3 to 2. Double on any first two cards. Split a pair into up to three hands.
const RANKS = 'A23456789TJQK', SUITS = 'SHDC', DECKS = 6, CUT = 78, MOST = 3; // CUT: reshuffles between hands once this few are left

// A fair number from 0 to n - 1.
export function chance(n) { const a = new Uint32Array(1), top = Math.floor(2 ** 32 / n) * n; do crypto.getRandomValues(a); while (a[0] >= top); return a[0] % n; }
export function shoe(pick = chance) {
  const s = []; for (let d = 0; d < DECKS; d++) for (const r of RANKS) for (const u of SUITS) s.push(r + u);
  for (let i = s.length - 1; i > 0; i--) { const j = pick(i + 1); [s[i], s[j]] = [s[j], s[i]]; }
  return s;
}
export const worth = c => c[0] === 'A' ? 11 : 'TJQK'.includes(c[0]) ? 10 : +c[0];
// The best total, and whether an ace is still counting as 11.
export function total(cards) {
  let sum = 0, aces = 0; for (const c of cards) { sum += worth(c); if (c[0] === 'A') aces++; }
  while (sum > 21 && aces) { sum -= 10; aces--; }
  return { sum, soft: aces > 0 };
}
const natural = cards => cards.length === 2 && total(cards).sum === 21;

// Each action returns what happened, in order, for the table to act out:
// {type: 'shuffle'}, {type: 'card', to: 'player' | 'dealer', hand, card, down}, {type: 'split', hand}, {type: 'reveal', card}, {type: 'settle', results, back}
export class Blackjack {
  constructor(saved, pick = chance) {
    this.pick = pick; this.cards = []; this.phase = 'bet'; this.dealer = []; this.hands = []; this.at = 0;
    if (saved) Object.assign(this, JSON.parse(JSON.stringify(saved)));
  }
  toJSON() { const { cards, phase, dealer, hands, at } = this; return { cards, phase, dealer, hands, at }; }
  get hand() { return this.phase === 'play' ? this.hands[this.at] : null; }
  // What the player may do now. Doubling and splitting each cost the hand's bet again.
  get choices() {
    const h = this.hand; if (!h) return [];
    const two = h.cards.length === 2;
    return ['hit', 'stand', ...(two ? ['double'] : []), ...(two && worth(h.cards[0]) === worth(h.cards[1]) && this.hands.length < MOST ? ['split'] : [])];
  }

  draw(out, to, hand = 0, down = false) { const card = this.cards.pop(); (to === 'dealer' ? this.dealer : this.hands[hand].cards).push(card); out.push({ type: 'card', to, hand, card, down }); }

  deal(bet) {
    if (this.phase === 'play' || !(bet > 0)) return null;
    const out = []; if (this.cards.length < CUT) { this.cards = shoe(this.pick); out.push({ type: 'shuffle' }); }
    this.dealer = []; this.hands = [{ cards: [], bet, doubled: false, split: false, done: false }]; this.at = 0; this.phase = 'play';
    this.draw(out, 'player'); this.draw(out, 'dealer'); this.draw(out, 'player'); this.draw(out, 'dealer', 0, true);
    if (natural(this.hands[0].cards) || natural(this.dealer)) { this.hands[0].done = true; this.finish(out); }
    return out;
  }
  act(what) {
    if (!this.choices.includes(what)) return null;
    const out = [], h = this.hand, i = this.at;
    if (what === 'stand') h.done = true;
    if (what === 'hit' || what === 'double') {
      if (what === 'double') { h.bet *= 2; h.doubled = true; }
      this.draw(out, 'player', i); if (h.doubled || total(h.cards).sum >= 21) h.done = true;
    }
    if (what === 'split') {
      const aces = h.cards[0][0] === 'A', other = { cards: [h.cards.pop()], bet: h.bet, doubled: false, split: true, done: false }; h.split = true;
      this.hands.splice(i + 1, 0, other); out.push({ type: 'split', hand: i }); this.draw(out, 'player', i); this.draw(out, 'player', i + 1);
      for (const x of [h, other]) if (aces || total(x.cards).sum === 21) x.done = true; // split aces take one card each
    }
    while (this.hands[this.at]?.done) this.at++;
    if (this.at >= this.hands.length) this.finish(out);
    return out;
  }
  finish(out) {
    out.push({ type: 'reveal', card: this.dealer[1] });
    const alive = this.hands.some(h => total(h.cards).sum <= 21 && !(natural(h.cards) && !h.split));
    if (alive) while (total(this.dealer).sum < 17) this.draw(out, 'dealer');
    const d = total(this.dealer).sum, theirs = natural(this.dealer);
    const results = this.hands.map(h => {
      const p = total(h.cards).sum, mine = natural(h.cards) && !h.split;
      const how = p > 21 ? 'bust' : mine && !theirs ? 'blackjack' : theirs && !mine ? 'lose' : d > 21 || p > d ? 'win' : p === d ? 'push' : 'lose';
      return { how, bet: h.bet, back: { blackjack: Math.floor(h.bet * 2.5), win: h.bet * 2, push: h.bet }[how] ?? 0 };
    });
    this.phase = 'over'; this.at = 0;
    out.push({ type: 'settle', results, back: results.reduce((a, r) => a + r.back, 0), staked: results.reduce((a, r) => a + r.bet, 0) });
  }
}
const NAMES = { A: 'ace', T: 'ten', J: 'jack', Q: 'queen', K: 'king' }, SUIT = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
export const say = c => `${NAMES[c[0]] ?? c[0]} of ${SUIT[c[1]]}`;
