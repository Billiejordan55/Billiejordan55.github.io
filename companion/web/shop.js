import { setRoom } from './renderer/room.js';
import { GOODS, KINDS, inKind, slotOf } from './goods.js';
import { FIRST_OUTFIT, hasOutfit, outfitNow, outfitOf, putOn } from './clothes.js';
import { COIN } from './wallet.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const line = d => { const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p); return s; };
const GIFTS = {
  coffee: 'M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V9ZM16 10.5h1.5a2 2 0 0 1 0 5H16M8.5 6.5c-.8-.9.8-1.6 0-2.5M12.5 6.5c-.8-.9.8-1.6 0-2.5',
  ramen: 'M4 11.5h16a8 8 0 0 1-5 7V20H9v-1.5a8 8 0 0 1-5-7ZM7.5 11.5V6M10.5 11.5V5.4M6 6.3l13-2.6M13.5 11.5a2.6 2.6 0 0 1 5 0',
  chocolates: 'M12 20 4.9 12.9a4.3 4.3 0 0 1 6.1-6.1l1 1 1-1a4.3 4.3 0 0 1 6.1 6.1L12 20ZM12 7.8v12.2M6 12h12',
  book: 'M12 6.8C10 5.2 7 4.9 4 5.3v13c3-.4 6-.1 8 1.5 2-1.6 5-1.9 8-1.5v-13c-3-.4-6-.1-8 1.5ZM12 6.8v13M15 9.5h2.5M15 12.5h2.5',
  flowers: 'M12 12v8.5M12 17c-1.6-2-3.4-2.4-5-2.2.4 1.8 2.2 2.9 5 2.2M12 9.8a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6ZM12 6.2c-1.5-2.6 1.5-2.6 0 0M13.6 7.1c2.2-2 3.7.6 0 0M13.6 8.9c3 0 1.5 2.6 0 0M12 9.8c1.5 2.6-1.5 2.6 0 0M10.4 8.9c-2.2 2-3.7-.6 0 0M10.4 7.1c-3 0-1.5-2.6 0 0',
};
// Tells anything that wants to know, such as achievements, what was just done.
const did = (what, id) => dispatchEvent(new CustomEvent('companion:did', { detail: { what, id } }));
const money = n => `${n.toLocaleString()} ${n === 1 ? COIN.one : COIN.many}`;

// The store page. Touching something shows it on her or in the room straight away, and nothing is spent until it is bought.
export class Store {
  constructor($, wallet, app) {
    this.$ = $; this.wallet = wallet; this.app = app; this.kind = 'outfit'; this.picked = null; this.before = null;
    $('kinds').append(...[...Object.entries(KINDS).map(([id, k]) => [id, k.name]), ['yours', 'Yours']].map(([id, name]) => el('button', { type: 'button', value: id, textContent: name, onclick: () => { this.pick(null); this.kind = id; this.draw(); } })));
    $('daily').onclick = $('check-in-take').onclick = () => this.checkIn(); $('check-in-later').onclick = () => { this.later = true; this.drawCheckIn(); }; $('top-up').textContent = `Add ${COIN.topUp} free`; $('top-up').onclick = () => wallet.topUp();
    $('offer-close').onclick = () => this.pick(null); this.draw();
  }
  // Whether the companion who is here can use it. Accessories are made to fit Mira's head.
  fits(g) { return this.app.fits?.(g) ?? true; }
  get room() { const r = this.app.room(); return GOODS[r]?.kind === 'room' && this.owns(GOODS[r]) ? r : 'dawn'; }
  // Whether the camera is on a thing in the room and not on her, so that thing is what's sharp.
  get looking() { return !!GOODS[this.picked]?.look?.point; }
  owns(g) { return g.kind === 'outfit' ? hasOutfit(this.wallet, g.id) : g.price === 0 || this.wallet.owns(g.id) || (g.kind === 'room' && !this.wallet.ready); }
  uses(g) { return g.kind === 'room' ? this.room === g.id : g.kind === 'outfit' ? outfitOf(this.wallet.using) === g.id : this.wallet.uses(g.id); }

  // Puts what is in use, and whatever is being looked at, on her and in the room.
  dress() {
    const { scene, stage } = this.app, p = this.picked && GOODS[this.picked]; if (!stage()) return;
    const ids = this.wallet.using.filter(id => this.fits(GOODS[id]) && id !== p?.id && !(p?.slot && slotOf(id) === p.slot)); if (p) ids.push(p.id);
    this.app.wear(p?.kind === 'jacket' ? FIRST_OUTFIT : outfitNow(ids)); stage().show(ids); setRoom(scene(), p?.kind === 'room' ? p.id : this.room);
  }
  // Opens one section of the store, such as her wardrobe.
  show(kind) { this.kind = kind; this.pick(null); }
  // Puts a thing to use. Only one outfit shows at a time, so a new jacket colour brings the jacket with it.
  use(g) { if (g.kind === 'outfit') { if (putOn(this.wallet, g.id)) did('outfit', g.id); } else { this.wallet.use(g.id); if (g.kind === 'jacket') putOn(this.wallet, FIRST_OUTFIT); } }
  pick(id, how) {
    const follow = this.app.follow(), g = GOODS[id]; this.picked = g ? id : null; this.said = '';
    if (follow && g?.look) { this.before ??= follow.place; follow.show(g.look, this.app.her()); } else if (follow && this.before && !g?.look) { follow.place = this.before; this.before = null; }
    this.app.alone(!!g?.look); if (g?.kind === 'scene' && how === 'try') this.app.act(g);
    this.draw();
  }
  checkIn() {
    const worth = this.wallet.dailyWorth; if (!this.wallet.daily()) return; did('daily');
    this.thanks = `${worth} coins added. You have ${money(this.wallet.coins)}.`; this.drawCheckIn(); clearTimeout(this.fade); this.fade = setTimeout(() => { this.thanks = null; this.drawCheckIn(); }, 6000);
  }
  // A quiet line above the chat, once a day, until it is taken or waved away.
  drawCheckIn() {
    const { $, wallet } = this, show = !!this.thanks || (wallet.dailyReady && wallet.saved && !this.later); $('check-in').hidden = !show; if (!show) return;
    $('check-in-text').textContent = this.thanks ?? (wallet.dailyWorth > COIN.daily ? `Seventh check-in: ${wallet.dailyWorth} play coins for you` : `Today’s ${wallet.dailyWorth} play coins are here`);
    $('check-in-take').hidden = $('check-in-later').hidden = !!this.thanks;
  }
  tell(text) { this.said = text; this.drawOffer(); }
  close() { if (this.picked || this.before) this.pick(null); }

  tile(g) {
    const art = el('span', { className: 'art' }), on = this.uses(g), mine = this.owns(g) && g.kind !== 'gift';
    art.append(GIFTS[g.id] ? line(GIFTS[g.id]) : el('img', { src: `shop/${g.id}.webp`, alt: '', loading: 'lazy', width: 240, height: 240 }));
    const b = el('button', { type: 'button', value: g.id, onclick: () => this.pick(this.picked === g.id && g.kind !== 'scene' ? null : g.id, 'try') }, art, g.name, el('small', { className: on ? 'on' : '', textContent: on ? (g.kind === 'outfit' ? 'Wearing' : 'In use') : g.reward && !mine ? 'Achievement' : mine ? (g.price || g.reward ? 'Yours' : 'Free') : money(g.price) }));
    b.setAttribute('aria-pressed', this.picked === g.id); return b;
  }
  draw() {
    if (!this.fits({ kind: this.kind })) this.kind = 'home';
    const { $, wallet } = this, coin = document.createElementNS(NS, 'svg'), use = document.createElementNS(NS, 'use'); use.setAttribute('href', '#i-coin'); coin.append(use); coin.setAttribute('aria-hidden', 'true');
    $('balance').replaceChildren(coin, wallet.ready ? money(wallet.coins) : '…');
    $('daily').textContent = wallet.dailyReady || !wallet.ready ? `Collect today’s ${wallet.dailyWorth}` : 'Collected for today'; $('daily').disabled = !wallet.dailyReady; $('top-up').disabled = !wallet.ready;
    $('earn-hint').textContent = `${wallet.untilBonus === 1 ? 'Your next check-in' : `Every ${COIN.every}th check-in`} pays ${COIN.bonus} extra${wallet.untilBonus === 1 ? '' : ` (${wallet.untilBonus} to go)`}. Miss as many days as you like, the count stays. Chatting earns ${COIN.message} a message, up to ${COIN.message * COIN.messages} a day (${COIN.message * wallet.messagesToday} so far).${wallet.ready && !wallet.saved ? ' Your coins can’t be saved right now, so changes last for this visit only.' : ''}`;
    $('kinds').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.value === this.kind));
    const able = g => !g.moves || g.moves.every(this.app.can), all = this.kind === 'yours' ? Object.values(GOODS).filter(g => this.fits(g) && wallet.owns(g.id) && (g.price || g.reward)) : inKind(this.kind), focused = $('shelf').contains(document.activeElement) && document.activeElement.value;
    $('kind-about').textContent = KINDS[this.kind]?.about ?? 'Everything you’ve bought. Return anything for what you paid.';
    $('shelf').replaceChildren(...all.filter(able).map(g => this.tile(g)), ...(all.length ? [] : [el('p', { className: 'none', textContent: 'Nothing yet. Start with something for the apartment.' })]));
    if (focused) $('shelf').querySelector(`[value="${focused}"]`)?.focus({ preventScroll: true });
    this.drawCheckIn(); this.drawOffer(); this.dress();
  }
  drawOffer() {
    const { $, wallet } = this, g = GOODS[this.picked]; $('offer').hidden = !g; if (!g) return;
    $('offer-name').textContent = g.name; $('offer-about').textContent = g.about; const short = g.price - wallet.coins, buttons = [];
    const act = (text, fn, primary) => buttons.push(el('button', { type: 'button', textContent: text, className: primary ? 'primary' : '', disabled: !wallet.ready, onclick: fn }));
    const say = t => { this.said = t; this.drawOffer(); };
    if (g.kind === 'gift') { if (short <= 0) act(`Give it to her for ${money(g.price)}`, () => { const no = this.app.give(g); if (no) say(no); else did('gift', g.id); }, true); }
    else if (g.reward && !this.owns(g)) this.said = 'Unlocked by an achievement.';
    else if (!this.owns(g)) { if (short <= 0) act(`Buy for ${money(g.price)}`, () => { if (!wallet.buy(g.id, g.price)) return; if (g.kind === 'room') this.app.setRoom(g.id); else if (g.kind !== 'scene') this.use(g); did('bought', g.id); this.said = g.kind === 'scene' ? 'It’s yours. You’ll find it under Moves in chat.' : g.kind === 'outfit' ? 'It’s yours, and she’s wearing it.' : 'It’s yours, and in use now.'; this.draw(); }, true); }
    else {
      if (g.kind === 'scene') act('Play it', () => this.app.act(g), true);
      else if (g.kind === 'room') { if (!this.uses(g)) act('Use', () => { this.app.setRoom(g.id); this.draw(); }, true); }
      else if (g.kind === 'outfit') { if (this.uses(g)) this.said ||= 'She’s wearing it.'; else act('Wear it', () => { this.said = ''; this.use(g); this.draw(); }, true); }
      else if (this.uses(g)) act('Put away', () => { wallet.use(g.id, false); this.pick(null); }); else act('Use', () => this.use(g), true);
      if (wallet.state.owned[g.id] > 0) act(`Return for ${money(wallet.state.owned[g.id])}`, () => { const back = this.uses(g); wallet.refund(g.id); if (g.kind === 'room' && back) this.app.setRoom('dawn'); this.pick(null); });
    }
    if ((g.kind === 'gift' || !this.owns(g)) && !g.reward && short > 0 && wallet.ready) { this.said = ''; $('offer-status').textContent = `You need ${money(short)} more.`; act(`Add ${COIN.topUp} free`, () => wallet.topUp(), true); }
    else $('offer-status').textContent = this.said ?? '';
    $('offer-do').replaceChildren(...buttons);
  }
}
