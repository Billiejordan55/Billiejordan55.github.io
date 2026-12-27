// Play money and what was bought with it. It is only ever pretend: nothing here touches a payment, and coins can't be bought or cashed out.
// Kept in its own document, so it can never get in the way of chats and memories.
export const COIN = { one: 'coin', many: 'coins', start: 1000, daily: 200, every: 7, bonus: 300, topUp: 500, message: 10, messages: 10 };
const GIFTS = 12, LEDGER = 20, MOST = 1e7;
const whole = n => Number.isFinite(n) ? Math.min(MOST, Math.max(0, Math.floor(n))) : 0;
const dayOf = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fresh = () => ({ coins: COIN.start, owned: {}, using: [], outfits: {}, gifts: [], daily: '', visits: 0, chat: { day: '', n: 0 }, log: [] });

export class Wallet {
  // `slotOf` says which items can't be used together: two with the same slot swap places.
  constructor({ slotOf = () => null, now = Date.now } = {}) { this.slotOf = slotOf; this.now = now; this.state = fresh(); this.ready = false; this.saved = false; this.doc = null; this.watchers = new Set(); this.pending = 0; this.who = null; }

  // `doc` is where it is stored, and `first` waits for what is there and then keeps in step with other tabs.
  // If it can't be read, the wallet works for this visit only and never writes over what it couldn't see.
  async open(doc, first) {
    const seen = doc && await first(doc, s => { if (this.ready && s.exists && !this.pending) this.take(s.data()); }).catch(() => null);
    if (seen) { this.doc = doc; this.saved = true; if (seen.exists) this.take(seen.data()); }
    this.ready = true; this.tell(); return this.saved;
  }
  take(d) {
    const owned = {}; for (const [id, price] of Object.entries(d.owned ?? {})) owned[id] = whole(price);
    const outfits = {}; for (const [id, o] of Object.entries(d.outfits ?? {})) if (o in owned) outfits[id] = o;
    this.state = { ...fresh(), outfits, coins: whole(d.coins ?? COIN.start), owned, using: (Array.isArray(d.using) ? d.using : []).filter(id => id in owned), gifts: Array.isArray(d.gifts) ? d.gifts : [], daily: d.daily ?? '', visits: whole(d.visits), chat: { day: d.chat?.day ?? '', n: whole(d.chat?.n) }, log: Array.isArray(d.log) ? d.log : [] };
    this.tell();
  }

  get coins() { return this.state.coins; }
  // What is in use. The room and the like are shared, but each character the user made has an outfit of her own, kept in `outfits`; `who` is the one who is here, or null for Mira.
  get using() { if (!this.who) return this.state.using; const o = this.state.outfits[this.who]; return [...this.state.using.filter(id => this.slotOf(id) !== 'outfit'), ...(o ? [o] : [])]; }
  get gifts() { return this.state.gifts; }
  owns(id) { return Object.hasOwn(this.state.owned, id); }
  uses(id) { return this.using.includes(id); }
  dressUp(who, id) { if (!this.ready || id && !this.owns(id)) return false; if (id) this.state.outfits[who] = id; else delete this.state.outfits[who]; this.save(); return true; }
  // Calls back after every change. Returns a way to stop.
  watch(fn) { this.watchers.add(fn); return () => this.watchers.delete(fn); }
  tell() { for (const fn of this.watchers) fn(this); }

  // Takes coins if there are enough. True if it did.
  spend(amount, reason = '') { return this.move(amount, -1, reason); }
  earn(amount, reason = '') { return this.move(amount, 1, reason); }
  move(amount, sign, reason) {
    if (!this.ready || !Number.isInteger(amount) || amount <= 0 || (sign < 0 && amount > this.coins)) return false;
    const s = this.state; s.coins = whole(s.coins + sign * amount); s.log = [...s.log, { by: sign * amount, for: String(reason).slice(0, 40), at: this.now() }].slice(-LEDGER); this.save(); return true;
  }

  buy(id, price) {
    if (this.owns(id) || !this.ready || !(price === 0 || this.spend(price, id))) return false;
    this.state.owned[id] = price; this.save(); return true;
  }
  // Hands something over for free, such as a reward. Returning it gives back nothing.
  grant(id) { if (!this.ready || this.owns(id)) return false; this.state.owned[id] = 0; this.save(); return true; }
  // Gives back everything that was paid.
  refund(id) {
    if (!this.owns(id)) return false;
    const paid = this.state.owned[id]; delete this.state.owned[id]; this.state.using = this.state.using.filter(x => x !== id); for (const [who, o] of Object.entries(this.state.outfits)) if (o === id) delete this.state.outfits[who]; if (paid) this.earn(paid, id); else this.save(); return true;
  }
  use(id, on = true) {
    if (!this.owns(id)) return false;
    const slot = this.slotOf(id); if (this.who && slot === 'outfit') return this.dressUp(this.who, on ? id : null);
    this.state.using = this.state.using.filter(x => x !== id && !(on && slot && this.slotOf(x) === slot)); if (on) this.state.using.push(id); this.save(); return true;
  }
  // to: which companion it was for.
  give(id, price, to = 'mira') { if (!this.spend(price, id)) return false; this.state.gifts = [...this.gifts, { id, at: this.now(), ...(to !== 'mira' && { to }) }].slice(-GIFTS); this.save(); return true; }
  forgetGifts() { if (this.gifts.length) { this.state.gifts = []; this.save(); } }

  // ---- ways to get more ----
  get dailyReady() { return this.ready && this.state.daily !== dayOf(this.now()); }
  // Once a day by the user's own clock. Every seventh check-in pays more, however far apart they are, so a missed day costs nothing.
  get dailyWorth() { return COIN.daily + ((this.state.visits + 1) % COIN.every ? 0 : COIN.bonus); }
  daily() { if (!this.dailyReady) return false; const worth = this.dailyWorth; this.state.daily = dayOf(this.now()); this.state.visits++; return this.earn(worth, 'check-in'); }
  get untilBonus() { return COIN.every - this.state.visits % COIN.every; }
  get messagesToday() { return this.state.chat.day === dayOf(this.now()) ? this.state.chat.n : 0; }
  chatted() { const n = this.messagesToday; if (!this.ready || n >= COIN.messages) return false; this.state.chat = { day: dayOf(this.now()), n: n + 1 }; return this.earn(COIN.message, 'chat'); }
  topUp() { return this.earn(COIN.topUp, 'top up'); }

  // One write at a time, always of the latest state, so a burst of changes costs two writes at most.
  save() {
    this.tell(); if (!this.doc) return;
    this.dirty = true; if (this.pending) return; this.pending++;
    this.writing = (async () => {
      while (this.dirty) { this.dirty = false; try { await this.doc.set(structuredClone(this.state)); this.saved = true; } catch (e) { this.saved = false; console.warn('wallet', e.code); } }
      this.pending--; this.tell();
    })();
  }
}
