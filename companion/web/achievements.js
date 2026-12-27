// Small rewards for trying things. Never for hours spent, days in a row or coins spent, and never anything to do with real money.
// Any part of the page can say something was done: dispatchEvent(new CustomEvent('companion:did', { detail: { what, id } })).
import { GOODS } from './goods.js';
import { COIN } from './wallet.js';

const TRICKS = ['sit', 'lie', 'paw', 'bow', 'shake', 'spin', 'stay'], PLACES = ['home', 'beach', 'cafe'];
const is = (what, id) => (w, i) => w === what && (id === undefined || i === id);
// `on` says which events count. With `of`, it takes that many different ids. `gives` is coins or the id of something in goods.js.
// `after` leaves it off the list until that thing exists.
export const ACHIEVEMENTS = [
  { id: 'hello', name: 'First words', how: 'Send her a message and get an answer.', on: is('chat'), gives: 100 },
  { id: 'known', name: 'Someone who knows you', how: 'Have her remember something about you.', on: is('memory'), gives: 100 },
  { id: 'shaped', name: 'Your kind of company', how: 'Change her name or personality.', on: is('shape'), gives: 100 },
  { id: 'moved', name: 'On your word', how: 'Ask her to move, in chat or from Moves.', on: is('move'), gives: 50 },
  { id: 'music', name: 'Shared headphones', how: 'Play some music together.', on: is('music'), gives: 'headphones' },
  { id: 'photo', name: 'Say cheese', how: 'Take a photo.', on: is('photo'), gives: 100 },
  { id: 'cards', name: 'Beat the dealer', how: 'Win a hand of blackjack.', on: (w, i) => w === 'blackjack' && ['win', 'natural'].includes(i), gives: 150 },
  { id: 'natural', name: 'Twenty-one', how: 'Be dealt a blackjack.', on: is('blackjack', 'natural'), gives: 'disco_ball' },
  { id: 'evening', name: 'An evening in', how: 'Do something together in the apartment.', on: is('activity'), gives: 'string_lights' },
  { id: 'regular', name: 'Never bored', how: 'Do three different things together.', on: is('activity'), of: 3, gives: 'holo_planet' },
  { id: 'ruby', name: 'Good girl', how: 'Meet Ruby the dog.', on: is('ruby', 'met'), gives: 50 },
  { id: 'tricks', name: 'Dog trainer', how: 'Ask Ruby for three different tricks.', on: (w, i) => w === 'ruby' && TRICKS.includes(i), of: 3, gives: 'blossom_tree' },
  { id: 'beach', name: 'Salt air', how: 'Go to the beach together.', on: is('place', 'beach'), gives: 'golden' },
  { id: 'cafe', name: 'Table for two', how: 'Go to the rooftop café together.', on: is('place', 'cafe'), gives: 'camellia' },
  { id: 'saddle', name: 'In the saddle', how: 'Ride the horses in Hollowmere.', on: is('ride'), gives: 100 },
  { id: 'quests', name: 'Heroes of Hollowmere', how: 'Finish all three quests from the notice board.', on: is('quest'), of: 3, gives: 200 },
  { id: 'album', name: 'Photo album', how: 'Take a photo at home, at the beach and at the café.', on: (w, i) => w === 'photo' && PLACES.includes(i), of: 3, gives: 'reward_crop_top', soon: 'A different crop top' },
  { id: 'outfit', name: 'Something else on', how: 'Change what she’s wearing.', on: is('outfit'), gives: 100, after: 'reward_crop_top' },
];
const BY_ID = Object.fromEntries(ACHIEVEMENTS.map(a => [a.id, a])), CASH = 200;
const amount = n => `${n} ${n === 1 ? COIN.one : COIN.many}`;
export const listed = () => ACHIEVEMENTS.filter(a => !a.after || GOODS[a.after]);
export const prize = a => typeof a.gives === 'number' ? amount(a.gives) : GOODS[a.gives]?.name ?? a.soon;

const words = l => (Array.isArray(l) ? l : []).filter(x => typeof x === 'string').slice(0, 20);
const fresh = () => ({ done: {}, paid: {}, seen: {}, looked: 0 });
// Two copies, from two tabs, joined so that neither loses anything.
function join(a, b) {
  const out = fresh();
  for (const s of [a, b]) for (const id in BY_ID) {
    if (Number.isFinite(s.done?.[id])) out.done[id] = Math.min(out.done[id] ?? Infinity, s.done[id]);
    if (typeof s.paid?.[id] === 'string') out.paid[id] ??= s.paid[id];
    const seen = words(s.seen?.[id]); if (seen.length) out.seen[id] = [...new Set([...(out.seen[id] ?? []), ...seen])];
  }
  out.looked = Math.max(...[a, b].map(s => Number.isFinite(s.looked) ? s.looked : 0)); return out;
}

export class Achievements {
  // earned(list): some were just reached, each { name, prize, soon }. changed(): anything on the list is different.
  constructor({ wallet, earned = () => {}, changed = () => {}, now = Date.now }) {
    Object.assign(this, { wallet, earned, changed, now }); this.state = fresh(); this.ready = false; this.doc = null; this.early = [];
    wallet.watch(() => this.pay());
  }
  // As with the wallet: if what is stored can't be read, this works for the visit only and never writes over it.
  async open(doc, first) {
    const seen = doc && await first(doc, s => { if (this.ready && s.exists && !this.writing) { this.state = join(this.state, s.data()); this.changed(); } }).catch(() => null);
    if (seen) { this.doc = doc; if (seen.exists) this.state = join(fresh(), seen.data()); }
    this.ready = true; for (const [w, i] of this.early.splice(0)) this.did(w, i); this.pay(); this.changed();
  }
  has(id) { return id in this.state.done; }
  steps(a) { return this.has(a.id) ? a.of : Math.min(a.of, this.state.seen[a.id]?.length ?? 0); }
  get count() { return listed().filter(a => this.has(a.id)).length; }
  get news() { return Object.values(this.state.done).some(t => t > this.state.looked); }
  look() { if (this.news) { this.state.looked = Math.max(this.now(), ...Object.values(this.state.done)); this.save(); } }

  did(what, id) {
    if (!this.ready) { this.early.push([what, id]); return; }
    const got = []; let step = false;
    for (const a of listed()) {
      if (this.has(a.id) || !a.on(what, id)) continue;
      if (a.of) { const l = this.state.seen[a.id] ??= []; if (l.includes(id)) continue; l.push(id); step = true; if (l.length < a.of) continue; }
      this.state.done[a.id] = this.now(); got.push(a);
    }
    if (!got.length && !step) return;
    this.pay(); this.save(); if (got.length) this.earned(got.map(a => ({ name: a.name, prize: this.state.paid[a.id] ?? prize(a), soon: !this.state.paid[a.id] })));
  }
  // Hands over whatever is owed. A reward that isn't in the store's list yet waits until it is.
  // Only when both are saved, or neither is: otherwise the same reward could be handed over again next time.
  pay() {
    const w = this.wallet; if (!this.ready || !w.ready || this.paying || !!w.doc !== !!this.doc) return;
    this.paying = true; let any = false;
    for (const id in this.state.done) {
      const a = BY_ID[id]; if (!a || this.state.paid[id]) continue;
      const cash = typeof a.gives === 'number' ? a.gives : w.owns(a.gives) ? GOODS[a.gives]?.price || CASH : 0; // already theirs: its price instead
      if (cash) { if (!w.earn(cash, 'achievement')) continue; this.state.paid[id] = amount(cash); }
      else { if (!GOODS[a.gives] || !w.grant(a.gives)) continue; this.state.paid[id] = GOODS[a.gives].name; }
      any = true;
    }
    this.paying = false; if (any) this.save();
  }
  save() {
    this.changed(); if (!this.doc) return; this.dirty = true;
    this.writing ??= (async () => { while (this.dirty) { this.dirty = false; try { await this.doc.set(structuredClone(this.state)); } catch (e) { console.warn('achievements', e?.code); } } this.writing = null; })();
  }
}

// ---- on the page ----
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
export function setUp($, wallet) {
  let timer = 0; const box = $('achievements'), list = $('achievement-list'), toast = $('achieved'), waiting = [];
  const next = () => {
    if (!waiting.length) { timer = 0; toast.hidden = true; return; }
    if (document.hidden || document.body.dataset.view === 'welcome' || document.body.classList.contains('shooting') || document.querySelector('dialog[open]')) { timer = setTimeout(next, 600); return; } // shown once they are back
    const several = waiting.length > 1, [a] = waiting.splice(0), more = several ? { name: 'New achievements', line: 'They’re in your profile' } : { name: a.name, line: a.soon ? `${a.prize}, coming soon` : `You got: ${a.prize}` };
    toast.replaceChildren(el('b', { textContent: more.name }), el('span', { textContent: more.line })); toast.hidden = false; timer = setTimeout(() => { timer = 0; toast.hidden = true; if (waiting.length) timer = setTimeout(next, 250); }, 4500);
  };
  const all = new Achievements({ wallet, earned: l => { waiting.push(...l); if (!timer) next(); }, changed: () => draw() });
  function draw() {
    const items = listed(); $('achievement-count').textContent = `${all.count} of ${items.length}`;
    const nav = document.querySelector('[data-go=profile]'); nav.classList.toggle('new', all.news && document.body.dataset.view !== 'profile');
    list.replaceChildren(...items.map(a => {
      const done = all.has(a.id), paid = all.state.paid[a.id], late = !GOODS[a.gives] && typeof a.gives !== 'number', li = el('li', { className: done ? 'done' : '' });
      const mark = el('i', { ariaHidden: 'true', textContent: done ? '✓' : '' });
      const text = el('span', {}, el('b', { textContent: a.name }), el('small', { textContent: a.of && !done ? `${a.how} ${all.steps(a)} of ${a.of} so far.` : a.how }));
      li.append(mark, text, el('em', { textContent: done ? paid ? `Got: ${paid}` : late ? `${prize(a)}, coming soon` : prize(a) : prize(a) })); if (done) text.prepend(el('span', { className: 'unseen', textContent: 'Done: ' })); return li;
    }));
  }
  addEventListener('companion:did', e => all.did(e.detail?.what, e.detail?.id));
  // Called when a screen opens. What they haven't seen yet is unfolded for them.
  all.opened = screen => { if (screen !== 'profile') return; waiting.length = 0; if (all.news) { box.open = true; all.look(); } draw(); };
  draw(); return all;
}
