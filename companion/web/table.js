// A game of blackjack with Mira dealing. The rules are in blackjack.js and the table itself in renderer/cards.js; this file runs the
// game: it sits her down, moves her hands, takes and pays play money, and shows the buttons. The page's code deals and scores, never her chat.
import { Vector3 } from 'three';
import { Blackjack, total, say as named } from './blackjack.js';
import { CardTable, PLACE, SHOE } from './renderer/cards.js';
import { rest } from './moves.js';

const BETS = [10, 20, 50, 100, 200, 500], STAKE = 200, TOP = PLACE.table.top;
const $ = id => document.getElementById(id), pick = l => l[Math.floor(Math.random() * l.length)];
const ease = t => t * t * t * (10 - 15 * t + 6 * t * t);
const SIDE = { left: 1, right: -1 };

// What the player says or types, turned into a move at the table. Null when it is just talk.
const HEARD = [
  [/^(hit( me)?|(another|one more|next)( card)?|card|give me (a|another|one more) card)$/, 'hit'], [/^(i('ll| will)? )?(stand|stay|stick|hold)( there| here)?$|^(no more( cards)?|i'?m (good|done|staying|standing))$/, 'stand'],
  [/^(i('ll| will)? )?double( down| it)?$/, 'double'], [/^(i('ll| will)? )?split( them| it| the pair)?$/, 'split'],
  [/^(deal( me in| again| the cards| a hand)?|(play )?again|(another|next|one more) (hand|round|game)|play on|same (again|bet))$/, 'deal'],
  [/^(leave( the table| the game)?|(stop|quit|end|finish) (the game|playing( blackjack| cards)?)|(i'?m )?(cashing|cash) out|i want to stop( playing)?|let'?s stop( playing)?|no more games?)$/, 'leave'],
  [/^(i('ll| will)? )?(bet|make it) (\d+)( chips| credits)?$/, m => ({ bet: +m[4] })], [/^(i('m| am) )?all in$/, () => ({ bet: Infinity })],
];
const OPENS = /^((do you |d'you )?(want to|wanna)|let'?s|let us|i want to|i'd like to|can we|could we|shall we|will you)?( you)? ?(have|play)( a| some| me at)?( quick)?( hand| game| round)?( of| at)? ?(blackjack|black jack|twenty ?one|21|cards)( with (me|you))?$|^blackjack$|^deal me in$/;
export function heard(text, open) {
  const t = text.toLowerCase().replace(/[’]/g, "'").replace(/[.!?,]+/g, '').replace(/\s+/g, ' ').trim().replace(/^(hey |ok |okay |yeah |yes |now |please |mira )+/, '').replace(/( please| mira| now| then)+$/, '');
  if (!open) return OPENS.test(t) ? 'open' : null;
  for (const [re, what] of HEARD) { const m = t.match(re); if (m) return typeof what === 'function' ? what(m) : what; }
  return OPENS.test(t) ? 'deal' : null;
}

export class Table {
  // wallet: the one Wallet the whole app shares. speak(text): says a line aloud if her voice is on. remark(what): a line of her own, or null.
  // move(name): plays one of her gestures. sit(): takes her to the sofa and sits her down. kept: small storage in this browser. changed(): the table opened or closed.
  constructor({ goHome, wallet, speak, remark, move, sit, kept, changed, name }) {
    Object.assign(this, { goHome, wallet, speak, remark, move, take: sit, kept, changed, name }); this.open = false; this.busy = false; this.onOpen = this.onClose = null;
    this.body = this.cards = this.follow = null; this.clock = 0; this.waits = []; this.run = 0; this.since = 0; this.streak = 0; this.hush = 0;
    this.arms = { left: this.arm('left'), right: this.arm('right') }; this.lean = 0; this.leanTo = 0; this.eyes = 0; this.eyesTo = 0; this.eyesAt = new Vector3(0, TOP, PLACE.table.z); this.dealing = false;
    let saved = null; try { saved = JSON.parse(kept.get('blackjack')); } catch { /* start fresh */ }
    this.game = new Blackjack(saved?.game); this.stake = BETS.includes(saved?.stake) ? saved.stake : 20;
    for (const what of ['hit', 'stand', 'double', 'split', 'deal']) $(`bj-${what}`).onclick = () => this.press(what);
    $('bj-less').onclick = () => this.raise(-1); $('bj-more').onclick = () => this.raise(1); $('bj-leave').onclick = () => this.leave();
  }
  // The 3D side arrives after the page does, and may never arrive. The game works without it.
  attach(body, scene, renderer, follow) { this.body = body; this.follow = follow; this.cards = new CardTable(scene, renderer); if (this.open) { this.resume(); } }
  keep() { this.kept.set('blackjack', JSON.stringify({ game: this.game, stake: this.stake })); }

  // ---- time: everything waits on the 3D clock, so it pauses when the page does ----
  wait(s) { return this.body ? new Promise(r => this.waits.push([this.clock + s, r])) : Promise.resolve(); }
  async until(test, most) { for (let t = 0; t < most && !test(); t += 0.1) await this.wait(0.1); return test(); }

  // ---- opening and leaving ----
  async start() {
    if (this.open || this.coming) return; this.coming = true; const home = await this.goHome?.(); this.coming = false; if (home === false && this.body) return; this.open = true; this.changed(true); this.onOpen?.(); this.hint = null;
    const going = this.game.phase === 'play'; this.busy = true; this.line(going ? 'Welcome back. We were in the middle of a hand.' : 'Let me sit down, then I’ll deal.', true); this.draw();
    if (this.body) await this.resume(); else { this.busy = false; this.draw(); }
    if (this.open && !going) { this.line('Place your bet.'); this.top(); }
  }
  async resume() {
    this.busy = true; const run = ++this.run; await this.cards.build(); await this.sit(); if (run !== this.run || !this.open) return; if (!this.view) this.look();
    if (this.game.phase !== 'bet') { this.cards.restore(this.game); if (this.game.phase === 'over') this.cards.stacks.forEach(s => s && this.cards.drop(s)); }
    this.busy = false; this.draw();
  }
  async sit() {
    const b = this.body; if (!b) return; const seated = () => b.acting ? b.acting.posture === 'sit' : b.base['leftLeg.knee'] > 60;
    if (!seated()) { this.cards.show(false); if (this.take) this.take(); else b.play('sit'); await this.until(() => seated() && !b.busy, 14); }
    this.seated = seated; if (this.open) this.cards.show(true);
  }
  leave() {
    if (!this.open) return; this.open = false; this.run++; this.busy = false; this.dealing = false; this.hush++; this.keep(); this.cards?.show(false); this.line('');
    if (this.view && this.follow) { const f = this.follow; f.goal = { ...this.view.goal }; f.slide.copy(this.view.slide); f.held = this.view.held; } this.view = null;
    for (const [, r] of this.waits.splice(0)) r(); this.onClose?.(); this.changed(false); this.draw();
  }
  // Sits the camera in the player's seat. From there it is as free as ever.
  look() {
    const f = this.follow; if (!f) return; this.view = { goal: { ...f.goal }, slide: f.slide.clone(), held: f.held };
    f.goal = { yaw: Math.round(f.goal.yaw / (2 * Math.PI)) * 2 * Math.PI, pitch: 0.42, zoom: 2.35 }; f.slide.set(0, 0.25, 0.6); f.held = 4.4; // held at her middle, which stays put while she deals
  }

  // ---- money ----
  get balance() { return this.wallet.coins; }
  raise(by) { const i = BETS.indexOf(this.stake) + by; if (BETS[i] && (by < 0 || BETS[i] <= this.balance)) this.stake = BETS[i]; this.keep(); this.draw(); }
  fit() { while (this.stake > this.balance && BETS.indexOf(this.stake) > 0) this.stake = BETS[BETS.indexOf(this.stake) - 1]; }
  // Nobody is ever stuck: out of coins, she stakes them.
  async top() { this.fit(); if (this.balance >= BETS[0]) { this.draw(); return; } await this.wallet.earn(STAKE, 'from Mira'); this.fit(); this.line(`You’re out of coins, so here’s ${STAKE}. On the house.`, true); this.draw(); }

  // ---- playing ----
  can(what) {
    if (!this.open || this.busy) return false; const h = this.game.hand;
    if (what === 'deal') return !h && this.balance >= this.stake;
    return this.game.choices.includes(what) && (!['double', 'split'].includes(what) || this.balance >= h.bet);
  }
  // Takes something the player said. True when it was meant for the table.
  hear(text) {
    const what = heard(text, this.open); if (!what) return false;
    if (what === 'open') this.start(); else if (what === 'leave') { this.leave(); }
    else if (what.bet) { if (this.game.hand) this.line('The bet is set for this hand.'); else { this.stake = [...BETS].reverse().find(b => b <= Math.min(what.bet, this.balance)) ?? BETS[0]; this.keep(); this.line(`${this.stake} it is.`); this.draw(); } }
    else if (this.can(what)) this.press(what);
    else if (!this.busy) this.line(what === 'deal' ? 'Finish this hand first.' : !this.game.hand ? 'Let me deal first.' : what === 'split' ? 'You can’t split those.' : 'You can’t double now.');
    return true;
  }
  async press(what) {
    if (!this.can(what)) return; this.busy = true; if (what === 'deal') this.line('Good luck.'); const run = this.run, on = () => run === this.run && this.open; this.hush++; this.draw();
    const cost = what === 'deal' ? this.stake : ['double', 'split'].includes(what) ? this.game.hand.bet : 0;
    if (cost && !await this.wallet.spend(cost, 'blackjack')) { this.busy = false; this.line('Your coins didn’t go through. Try that again.'); this.draw(); return; }
    const hand = this.game.at, out = what === 'deal' ? this.game.deal(this.stake) : this.game.act(what), end = out.at(-1).type === 'settle' ? out.at(-1) : null;
    this.keep(); // saved, and paid, before it is acted out, so closing the page changes nothing
    const paid = end?.back ? this.wallet.earn(end.back, 'blackjack') : null; this.due = end?.back ?? 0;
    if (this.cards && this.body) {
      if (!this.seated?.()) { this.line('Coming back to the table.'); await this.sit(); if (!on()) return; }
      if (what === 'deal') { if (this.cards.dealer.length) { this.sweep(); await this.wait(0.55); } this.cards.bet(0, this.stake); }
      if (what === 'double') this.cards.bet(hand, cost * 2);
      this.dealing = true; await this.act(out, on); this.dealing = false; if (!on()) return; // left the table: already settled and paid
      if (what === 'split') this.cards.bet(hand + 1, cost);
    }
    if (paid && await paid === false) this.hint = 'Your winnings couldn’t be saved.'; this.due = 0; this.busy = false; this.seen = null;
    if (end) { this.result(end, what); await this.top(); } else this.prompt(); this.draw();
  }
  prompt() {
    const g = this.game, h = g.hand, t = total(h.cards), up = named(g.dealer[0]);
    this.line(`${g.hands.length > 1 ? `Hand ${g.at + 1}: you have` : 'You have'} ${t.soft && t.sum < 21 ? `a soft ${t.sum}` : t.sum}. I’m showing the ${up}.`);
  }
  result(end, what) {
    const g = this.game, d = total(g.dealer).sum, r = end.results, won = end.back - end.staked, how = r[0].how; this.streak = won > 0 ? Math.max(1, this.streak + 1) : won < 0 ? Math.min(-1, this.streak - 1) : 0; this.since++;
    const mine = d > 21 ? `I went over with ${d}` : g.dealer.length === 2 && d === 21 ? 'I have blackjack' : `I have ${d}`;
    const line = r.length > 1 ? `${mine}. ${won > 0 ? 'You come out ahead.' : won < 0 ? 'I come out ahead.' : 'That evens out.'}`
      : { blackjack: 'Blackjack! That pays three to two.', bust: `${total(g.hands[0].cards).sum}. That’s over, so this one’s mine.`, push: `${mine} too. Nobody wins, so you keep your bet.`, win: `${mine}. You win.`, lose: `${mine}. That’s my hand.` }[how];
    if (won > 0) dispatchEvent(new CustomEvent('companion:did', { detail: { what: 'blackjack', id: r.some(x => x.how === 'blackjack') ? 'natural' : 'win' } }));
    this.score = won; this.cards?.pay(r);
    if (this.body) { this.body.mood = 'warm'; this.move(how === 'blackjack' ? 'clap' : won > 0 ? pick(end.staked > this.stake ? ['clap', 'laugh'] : ['nod', 'face_smile', 'face_surprised']) : won < 0 ? pick(['shrug', 'face_playful', 'giggle', 'face_smile']) : 'shrug'); }
    // Now and then, when something worth talking about happens, she says something of her own.
    const big = how === 'blackjack' || r.length > 1 || what === 'double' || Math.abs(this.streak) >= 3 || won <= -100 || won >= 100, turn = this.hush;
    this.line(line, true);
    if (big && this.since >= 3) { this.since = 0; Promise.all([this.remark?.(this.describe()), this.body ? this.wait(2.6) : null]).then(([own]) => { if (own && this.open && turn === this.hush) this.line(own, true); }).catch(() => {}); }
  }

  // ---- what she does with her hands ----
  async act(out, on) {
    for (const e of out) {
      if (!on()) return;
      if (e.type === 'shuffle' && this.game.shuffled) { this.line('Fresh cards.'); await this.wait(0.5); } if (e.type === 'shuffle') this.game.shuffled = true;
      if (e.type === 'split') { this.cards.split(e.hand); await this.wait(0.4); }
      if (e.type === 'card') await this.give(e, on);
      if (e.type === 'reveal') { this.glance(true); const o = this.cards.dealer[1].position; await this.reach('right', new Vector3(o.x - 0.02, TOP + 0.05, o.z - 0.03), 0.4); if (!on()) return; this.cards.turnOver(); this.seen = 2; this.draw(); this.reach('right', new Vector3(o.x + 0.05, TOP + 0.09, o.z - 0.04), 0.3); await this.wait(0.5); this.glance(false); await this.wait(0.35); }
    }
    this.glance(false); this.home('right'); await this.wait(0.3);
  }
  async give(e, on) {
    const C = this.cards, spot = e.to === 'dealer' ? C.dealerSpot(C.dealer.length, C.dealer.length + 1) : C.playerSpot(e.hand, this.game.hands.length, 1); this.glance(true);
    await this.reach('right', SHOE.clone().add(new Vector3(0.02, 0.03, 0.0)), 0.3); if (!on()) return;
    const o = C.draw(e.card, e.to, e.hand, e.down, c => this.fingers('right', c.position));
    // Her hand carries it part of the way, and it slides the rest.
    const far = e.to === 'dealer' ? 0.85 : 0.45; await this.reach('right', new Vector3(SHOE.x + (spot.x - SHOE.x) * far, TOP + 0.045, SHOE.z + (spot.z - SHOE.z) * Math.min(far, 0.5)), 0.27); if (!on()) return;
    C.send(o); C.arrange(o); C.flights.find(f => f.o === o).to ??= spot; await this.wait(0.12); this.draw(); if (e.to === 'player') this.glance(false);
  }
  async sweep() { this.cards.collect(); this.reach('left', new Vector3(0.1, TOP + 0.06, SHOE.z + 0.12), 0.25).then(() => this.reach('left', new Vector3(0.42, TOP + 0.06, SHOE.z + 0.04), 0.35)).then(() => this.home('left')); await this.wait(0.2); this.cards.clear(); }
  // She watches the cards as she deals them, and you the rest of the time.
  glance(down) { this.eyesTo = down ? 1 : 0; }
  // Where a hand rests between moves: on the edge of the table.
  at(side) { return new Vector3(SIDE[side] * 0.19, TOP + 0.05, PLACE.table.z - PLACE.table.depth / 2 + 0.07); }
  arm(side) { const p = this.at(side); return { side, w: 0, now: p.clone(), from: p.clone(), to: p.clone(), t: 1, seconds: 1 }; }
  reach(side, to, seconds) { const a = this.arms[side]; a.from.copy(a.now); a.to = to; a.t = 0; a.seconds = seconds; return this.wait(seconds); }
  home(side) { return this.reach(side, this.at(side), 0.45); }
  fingers(side, out) {
    const b = this.body, S = side === 'left' ? 'Left' : 'Right', p = b.pos(`${S}HandIndex3`).add(b.pos(`${S}HandMiddle3`)).multiplyScalar(0.5); p.y = Math.max(TOP + 0.008, p.y - 0.016); p.z += 0.03; return out.copy(p);
  }
  // Just before her body moves: put her hands where the game wants them. A gesture, a request from the player or a pose for a photo gets her hands back.
  before(dt, posing = false) {
    const b = this.body; if (!b) return;
    this.clock += dt; for (const w of [...this.waits]) if (this.clock >= w[0]) { this.waits.splice(this.waits.indexOf(w), 1); w[1](); }
    const sat = this.open && !!this.seated?.() && b.acting?.scene?.end !== 'stand'; if (this.cards.built && this.open && this.seated && !this.dealing && !this.busy) this.cards.show(sat);
    const hers = sat && !posing && this.cards.shown > 0.6 && (this.dealing || !b.busy), near = r => 1 - Math.exp(-dt * r);
    this.leanTo = hers ? (this.dealing ? 9 : 4) : 0;
    for (const a of Object.values(this.arms)) {
      a.t = Math.min(1, a.t + dt / a.seconds); const k = ease(a.t); a.now.lerpVectors(a.from, a.to, k); a.now.y += Math.sin(Math.PI * k) * Math.min(0.05, a.from.distanceTo(a.to) * 0.16);
      const was = a.w; a.w += ((hers ? 1 : 0) - a.w) * near(hers ? 6 : 9); if (a.w < 0.02 && !hers) { if (was >= 0.02) this.let(a.side); a.w = 0; continue; }
      if (!b.dChest) continue;
      const p = a.now.clone().sub(b.pos('Spine2')).applyQuaternion(b.dChest.clone().invert()).add(b.rest.Spine2.pos), s = SIDE[a.side], R = `${a.side}Reach.`;
      const holds = a.side === 'right' && this.dealing, to = { [`${R}out`]: p.x * s - 0.02, [`${R}up`]: p.y - 1.38, [`${R}front`]: p.z - 0.02 };
      const look = { [`${a.side}Arm.palm`]: 82, [`${a.side}Arm.wrist`]: -14, [`${a.side}Hand.thumb`]: holds ? 0.45 : 0.2, [`${a.side}Hand.index`]: holds ? 0.3 : 0.16, [`${a.side}Hand.middle`]: holds ? 0.34 : 0.2, [`${a.side}Hand.ring`]: holds ? 0.5 : 0.24, [`${a.side}Hand.pinky`]: holds ? 0.55 : 0.28 };
      b.touch[a.side] = { reach: a.w }; for (const j in to) { b.base[j] = to[j]; b.speed[j] = 0; } for (const j in look) b.base[j] = rest(j) + (look[j] - rest(j)) * a.w;
      if (a.w > 0.99) for (const k of ['forward', 'out', 'twist', 'elbow', 'wave']) b.base[`${a.side}Arm.${k}`] = rest(`${a.side}Arm.${k}`); // clears what a move cut short left behind
    }
    if (hers || Math.abs(this.lean) > 0.05) { this.lean += (this.leanTo - this.lean) * near(4); if (hers || !b.busy) b.base['torso.bend'] = Math.abs(this.lean) < 0.05 ? 0 : this.lean; }
    this.eyes += ((sat ? this.eyesTo : 0) - this.eyes) * near(9); if (this.eyes > 0.02 && b.viewer) { this.eyesAt.lerp(this.arms.right.now, near(8)); b.viewer = b.viewer.clone().lerp(this.eyesAt, this.eyes); }
  }
  let(side) { const b = this.body; b.touch[side] = {}; for (const j of ['Arm.palm', 'Arm.wrist', 'Hand.thumb', 'Hand.index', 'Hand.middle', 'Hand.ring', 'Hand.pinky']) b.base[side + j] = rest(side + j); }
  // Just after her body has moved: cards follow her fingers.
  after(dt) { this.cards?.update(dt); }

  // ---- what is on screen ----
  line(text, aloud = false) { $('bj-line').textContent = text; if (aloud && text) this.speak(text); }
  // Cards as they lie on the table now, so the numbers never run ahead of the deal.
  view3d() { const C = this.cards; if (!C || !this.body) return null; const up = l => l.filter(o => !o.userData.hold).map(o => ({ c: o.userData.card, down: o.userData.down })); return { dealer: up(C.dealer), hands: C.hands.map(up) }; }
  draw() {
    document.body.classList.toggle('playing', this.open); $('table').hidden = !this.open; if (!this.open) return;
    const g = this.game, playing = !!g.hand, seen = this.busy && this.view3d() || { dealer: g.dealer.map((c, i) => ({ c, down: playing && i === 1 })), hands: g.hands.map(h => h.cards.map(c => ({ c }))) };
    const sum = l => { const t = l.filter(x => !x.down).map(x => x.c); return t.length ? total(t).sum : '–'; }, words = l => l.map(x => x.down ? 'a hidden card' : named(x.c)).join(', ');
    const score = (id, value, label) => { $(id).textContent = value; $(id).setAttribute('aria-label', label); };
    score('bj-her', sum(seen.dealer), `${words(seen.dealer) || 'no cards yet'}`); score('bj-you', seen.hands.map((h, i) => `${sum(h)}`).join(' · ') || '–', seen.hands.map(words).join('; ') || 'no cards yet');
    $('bj-hands').textContent = playing && g.hands.length > 1 ? `hand ${g.at + 1} of ${g.hands.length}` : '';
    $('bj-money').textContent = (this.balance - (this.busy ? this.due ?? 0 : 0)).toLocaleString(); $('bj-stake').textContent = playing || this.busy ? g.hands.reduce((a, h) => a + h.bet, 0) || this.stake : this.stake;
    const acting = playing || this.busy && this.dealing; $('bj-play').hidden = !acting; $('bj-bet').hidden = acting;
    for (const what of ['hit', 'stand', 'double', 'split', 'deal']) $(`bj-${what}`).disabled = !this.can(what); $('bj-split').hidden = !g.choices.includes('split');
    const i = BETS.indexOf(this.stake); $('bj-less').disabled = this.busy || !i; $('bj-more').disabled = this.busy || !(BETS[i + 1] <= this.balance); $('bj-deal').textContent = g.phase === 'over' ? 'Deal again' : 'Deal';
    if (this.hint) { $('bj-line').textContent += ` ${this.hint}`; this.hint = null; }
  }
  // The game in words, for her chat. Her hidden card stays hidden, even from her.
  describe() {
    if (!this.open) return ''; const g = this.game, cards = l => l.map(named).join(', '), out = [];
    if (g.hand) { out.push(`A hand is in play. ${g.hands.map((h, i) => `Their ${g.hands.length > 1 ? `hand ${i + 1}${i === g.at ? ' (playing now)' : ''}` : 'hand'}: ${cards(h.cards)}, total ${total(h.cards).sum}, bet ${h.bet}.`).join(' ')} You are showing the ${named(g.dealer[0])}; your other card is face down and you have not looked at it. They can: ${g.choices.join(', ')}.`); }
    else if (g.phase === 'over') out.push(`The last hand is over. ${g.hands.map(h => `They had ${cards(h.cards)}, total ${total(h.cards).sum}.`).join(' ')} You had ${cards(g.dealer)}, total ${total(g.dealer).sum}. ${this.score > 0 ? `They won ${this.score}` : this.score < 0 ? `They lost ${-this.score}` : 'It was even'}.${Math.abs(this.streak) > 1 ? ` That is ${Math.abs(this.streak)} ${this.streak > 0 ? 'wins' : 'losses'} in a row for them.` : ''}`);
    else out.push('No cards have been dealt yet.');
    out.push(`They have ${this.balance} in play money.`); return out.join(' ');
  }
}
