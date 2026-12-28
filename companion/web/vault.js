// Everything the page has saved for this user: a backup of it, erasing it in parts or in full, and taking that back.
// It only ever touches data/users/<their own id>. Nothing is removed until a copy of it is safely in lists/trash, where it stays for a week.
import { SLOTS, own } from './companions.js';
export const KEEP_DAYS = 7;
const DAY = 864e5, SLICE = 60000;
// Each companion has a list of their own of every kind, such as chat and chat-own1.
const each = (...kinds) => kinds.flatMap(k => [k, ...SLOTS.map(id => own(k, id))]), LISTS = each('chat', 'past', 'memory', 'ahead'), kindOf = path => path.includes('/') ? path.split('/')[0].split('-')[0] : null;

// The one list of what the page stores. Documents beside `person` that nobody named here are found anyway, and belong to `other`.
// A new list under lists/, or a new key in browser storage, has to be added here.
export const PARTS = {
  chats: { label: 'Chats', about: 'Every message with each companion, and their notes on past chats.', lists: each('chat', 'past') },
  memories: { label: 'Memories', about: 'What she knows about you, and what she meant to ask. If your chats stay, you can still read them, but she no longer uses them. She still knows what you gave her from the store.', lists: each('memory', 'ahead'), quiets: true },
  her: { label: 'Who she is', about: 'Mira and the room go back to how they came, and the characters you made are deleted.', docs: SLOTS.flatMap(id => [own('person', id), own('picture', id)]), local: ['made', 'pictures'], fields: ['name', 'personality', 'before', 'room', 'made'] },
  play: { label: 'Play money, purchases and achievements', about: 'Coins, everything bought or won, gifts, achievements and any blackjack hand in progress.', docs: ['wallet', 'achievements', 'adventure'], local: ['blackjack'] },
  settings: { label: 'Settings', about: 'Everything on the settings screen, your shortcuts, her voice, your character, and who you chose and unlocked.', docs: ['settings'], local: ['companion.settings', 'entered', 'companion', 'place', 'folded', 'music-volume', 'pace', 'phone-voice'], restOfPerson: true },
  other: { label: 'Anything else', about: 'What other features have saved for you.', rest: true },
};
export const EVERYTHING = Object.keys(PARTS);
const LOCAL = Object.values(PARTS).flatMap(p => p.local ?? []);
const NAMED = new Set(['person', ...Object.values(PARTS).flatMap(p => p.docs ?? [])]);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Wraps the store so that, once closed, nothing else on the page can write. A feature still holding old data can't put it back.
export function guard(db) {
  const gate = { closed: false, busy: new Set() };
  const write = go => { if (gate.closed) return Promise.reject({ code: 'closed', message: 'Starting over' }); const p = go(); gate.busy.add(p); const done = () => gate.busy.delete(p); p.then(done, done); return p; };
  const doc = d => ({ id: d.id, path: d.path, get: () => d.get(), onSnapshot: (...a) => d.onSnapshot(...a), collection: p => coll(d.collection(p)),
    set: v => write(() => d.set(v)), update: v => write(() => d.update(v)), delete: () => write(() => d.delete()), acquire: o => write(() => d.acquire(o)) });
  const query = q => ({ where: (...a) => query(q.where(...a)), orderBy: (...a) => query(q.orderBy(...a)), limit: n => query(q.limit(n)), get: () => q.get(), onSnapshot: (...a) => q.onSnapshot(...a) });
  const coll = c => ({ ...query(c), path: c.path, doc: id => doc(id === undefined ? c.doc() : c.doc(id)), add: v => write(() => c.add(v)) });
  return { db: { doc: p => doc(db.doc(p)), collection: p => coll(db.collection(p)) }, gate };
}

export class Vault {
  // db is the store itself, not the guarded one. storage is the browser's.
  constructor({ db, id, gate = { closed: false, busy: new Set() }, storage = null, now = Date.now, wait = ms => new Promise(r => setTimeout(r, ms)) }) {
    if (!/^[\w.~:@+-]+$/.test(id ?? '') || /^\.+$/.test(id)) throw new Error('No user to work for'); // never a path wider than one user
    Object.assign(this, { db, gate, storage, now, wait }); this.home = `data/users/${id}`; this.trash = db.collection(`${this.home}/lists/trash`);
  }
  at(path) { const [a, b] = path.split('/'); return b === undefined ? this.db.collection(this.home).doc(a) : this.db.collection(`${this.home}/lists/${a}`).doc(b); }
  // Busy and briefly unreachable are tried again; anything else is passed on.
  async try(go) { for (let n = 0; ; n++) try { return await go(); } catch (e) { if (n >= 4 || !['unavailable', 'resource_exhausted'].includes(e?.code)) throw e; await this.wait(400 * 2 ** n); } }
  // Four at a time. After a failure nothing new starts, and it only reports back once what was under way has ended.
  async each(items, go) {
    const left = [...items]; let failed = null;
    await Promise.all(Array.from({ length: 4 }, async () => { while (left.length && !failed) { const x = left.shift(); try { await this.try(() => go(x)); } catch (e) { failed ??= { e }; } } }));
    if (failed) throw failed.e;
  }
  async all(coll) {
    const out = new Map();
    for (let q = coll.limit(1000), last = -Infinity; ;) {
      const s = await this.try(() => q.get()); if (s.metadata?.fromCache) throw { code: 'unavailable' }; // not known to be complete
      for (const d of s.docs) out.set(d.id, d.data());
      if (s.docs.length < 1000) return out;
      const next = Math.max(...s.docs.map(d => d.data().at ?? NaN)); if (!(next > last)) throw { code: 'too_many' };
      last = next; q = coll.orderBy('at').where('at', '>', last).limit(1000);
    }
  }
  local(keys = LOCAL) { const out = {}; for (const k of keys) try { const v = this.storage?.getItem(k); if (v) out[k] = v; } catch { /* no storage */ } return out; }
  setLocal(all) { for (const [k, v] of Object.entries(all)) try { if (v === null) this.storage?.removeItem(k); else this.storage?.setItem(k, v); } catch { /* no storage */ } }

  // Everything saved, as { 'wallet': {…}, 'chat/c1': {…} }.
  async collect() {
    const docs = {};
    for (const [id, d] of await this.all(this.db.collection(this.home))) if (id !== 'lists') docs[id] = d;
    const found = {}; await this.each(LISTS, async l => { found[l] = await this.all(this.db.collection(`${this.home}/lists/${l}`)); });
    for (const l of LISTS) for (const [id, d] of found[l]) docs[`${l}/${id}`] = d;
    return structuredClone(docs);
  }

  // What erasing these parts would do: [{ path, was, to }], where a null `to` means it goes.
  plan(docs, parts) {
    const all = EVERYTHING.every(p => parts.includes(p)), ops = [];
    const put = (path, to) => { const was = docs[path] ?? null; if (!same(was, to)) ops.push({ path, was, to }); };
    if (all) { for (const path in docs) put(path, null); return ops; }
    const mine = parts.map(p => PARTS[p]).filter(Boolean), lists = new Set(mine.flatMap(p => p.lists ?? [])), single = new Set(mine.flatMap(p => p.docs ?? []));
    for (const path in docs) {
      const [a, b] = path.split('/');
      if (b === undefined ? single.has(a) || (!NAMED.has(a) && mine.some(p => p.rest)) : lists.has(a)) put(path, null);
      // Her notes and old messages would teach her the same things again.
      else if (kindOf(path) === 'past' && mine.some(p => p.quiets)) put(path, null);
      else if (kindOf(path) === 'chat' && mine.some(p => p.quiets)) put(path, { ...docs[path], messages: (docs[path].messages ?? []).map(m => m.content ? { ...m, off: true } : m) });
    }
    if (docs.person) {
      const hers = PARTS.her.fields, go = k => mine.some(p => p.fields?.includes(k) || (p.restOfPerson && !hers.includes(k)));
      const left = Object.fromEntries(Object.entries(docs.person).filter(([k]) => !go(k))); put('person', Object.keys(left).length ? left : null);
    }
    return ops;
  }
  // How much of each part there is, for people to read.
  count(docs) {
    const n = l => Object.keys(docs).filter(p => kindOf(p) === l).length, person = docs.person ?? {};
    const messages = Object.entries(docs).filter(([p]) => kindOf(p) === 'chat').reduce((t, [, c]) => t + (c.messages ?? []).filter(m => m.content).length, 0);
    const others = Object.keys(docs).filter(p => !p.includes('/') && !NAMED.has(p)), owned = Object.keys(docs.wallet?.owned ?? {}).length;
    const some = (k, one, many = `${one}s`) => `${k.toLocaleString()} ${k === 1 ? one : many}`;
    return {
      chats: messages ? some(messages, 'message') : 'Nothing saved', memories: n('memory') || n('ahead') ? [n('memory') && some(n('memory'), 'memory', 'memories'), n('ahead') && some(n('ahead'), 'thing to ask', 'things to ask')].filter(Boolean).join(', ') : 'Nothing saved',
      her: PARTS.her.fields.some(k => k in person) ? `Now: ${person.name ?? 'Mira'}` : 'As she came',
      play: docs.wallet || docs.achievements ? [docs.wallet && some(docs.wallet.coins ?? 0, 'coin'), owned && some(owned, 'thing owned', 'things owned')].filter(Boolean).join(', ') || 'Achievements' : 'Nothing saved',
      settings: docs.settings || Object.keys(person).some(k => !PARTS.her.fields.includes(k)) || this.local(['companion.settings'])['companion.settings'] ? 'Some saved' : 'As they came', other: others.length ? some(others.length, 'thing') : 'Nothing saved',
    };
  }

  // ---- backup ----
  async backup() { return { kind: 'companion-backup', version: 1, at: new Date(this.now()).toISOString(), docs: await this.collect(), local: this.local() }; }
  // Reads a backup file. Throws { code: 'not_backup' } unless every part of it is something this page could have written.
  static read(text) {
    const bad = () => { throw { code: 'not_backup' }; }; let f; try { f = JSON.parse(text); } catch { bad(); }
    const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
    if (!plain(f) || f.kind !== 'companion-backup' || f.version !== 1 || !plain(f.docs) || isNaN(new Date(f.at))) bad();
    for (const [p, d] of Object.entries(f.docs)) { const [a, b, c] = p.split('/'); if (c !== undefined || !/^[\w-]{1,80}$/.test(a) || (b !== undefined && (!LISTS.includes(a) || !/^[\w-]{1,120}$/.test(b))) || (b === undefined && a === 'lists') || !plain(d) || new Blob([JSON.stringify(d)]).size > 250000) bad(); }
    for (const [p, d] of Object.entries(f.docs)) if (kindOf(p) === 'chat' && !(Array.isArray(d.messages) && d.messages.every(m => plain(m) && ['user', 'assistant'].includes(m.role) && typeof m.content === 'string'))) bad();
    const local = {}; for (const k of LOCAL) if (typeof f.local?.[k] === 'string') local[k] = f.local[k];
    return { at: f.at, docs: f.docs, local };
  }

  // ---- changing things, with a way back ----
  erase(parts) {
    const keys = parts.flatMap(p => PARTS[p]?.local ?? []);
    return this.apply(docs => this.plan(docs, parts), Object.fromEntries(keys.map(k => [k, null])), { why: 'reset', parts });
  }
  // Deletes one character the user made, with their chats, memories and picture. It can be undone like a reset.
  forget(id) {
    return this.apply(docs => {
      const gone = Object.keys(docs).filter(p => p.split('/')[0].endsWith(`-${id}`)).map(path => ({ path, was: docs[path], to: null })), change = (path, to) => { if (docs[path] && !same(docs[path], to)) gone.push({ path, was: docs[path], to }); };
      const { [id]: _, ...made } = docs.person?.made ?? {}, { companion, ...person } = docs.person ?? {}; change('person', { ...person, made, ...(companion && companion !== id && { companion }) });
      const w = docs.wallet; if (w) { const { [id]: __, ...outfits } = w.outfits ?? {}; change('wallet', { ...w, ...(w.outfits && { outfits }), gifts: (w.gifts ?? []).filter(g => g.to !== id) }); }
      return gone;
    }, this.without(id), { why: 'reset', parts: ['her'] });
  }
  // What this browser holds, less one character.
  without(id) {
    const now = this.local(['made', 'pictures', 'companion']), out = {}; for (const k of ['made', 'pictures']) if (now[k]) try { const { [id]: _, ...rest } = JSON.parse(now[k]); out[k] = JSON.stringify(rest); } catch { out[k] = null; }
    if (now.companion === id) out.companion = 'mira'; return out;
  }
  // Puts everything as it is in the file. What was here before is kept for undoing, like a reset.
  restore(file) {
    return this.apply(docs => [...new Set([...Object.keys(docs), ...Object.keys(file.docs)])].map(path => ({ path, was: docs[path] ?? null, to: file.docs[path] ?? null })).filter(o => !same(o.was, o.to)),
      Object.fromEntries(LOCAL.map(k => [k, file.local[k] ?? null])), { why: 'restore', parts: EVERYTHING });
  }
  // Resolves to { ok } or { ok: false, state }: 'untouched', 'put back', or 'part way' when undoing is still needed. After ok the page must reload.
  async apply(planned, local, head) {
    const { gate } = this; gate.closed = true; // from here only this function writes
    const batch = `${this.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`; let ops = [], ready = false; const done = [];
    try {
      await Promise.race([Promise.allSettled([...gate.busy]), this.wait(8000)]);
      ops = planned(await this.collect());
      const items = ops.flatMap(({ path, was }, i) => { const s = JSON.stringify(was), n = Math.ceil(s.length / SLICE); return Array.from({ length: n }, (_, k) => ({ id: `${batch}-${i}-${k}`, v: { batch, i, k, n, path, at: this.now(), json: s.slice(k * SLICE, (k + 1) * SLICE) } })); });
      await this.each(items, ({ id, v }) => this.trash.doc(id).set(v));
      const kept = this.pieces(await this.all(this.trash), batch); // read back, not assumed
      if (!ops.every((o, i) => kept.get(i) && same(kept.get(i).was, o.was))) throw { code: 'copy_failed' };
      await this.try(() => this.trash.doc(`head-${batch}`).set({ head: true, batch, at: this.now(), until: this.now() + KEEP_DAYS * DAY, n: ops.length, local: this.local(Object.keys(local)), keys: Object.keys(local), ...head })); ready = true;
      await this.each(ops, async o => { done.push(o); await (o.to ? this.at(o.path).set(o.to) : this.at(o.path).delete()); });
      this.setLocal(local); return { ok: true, count: ops.length };
    } catch (e) {
      console.warn('vault', e?.code, e?.message); let state = 'untouched';
      if (done.length) try { await this.each(done, o => o.was ? this.at(o.path).set(o.was) : this.at(o.path).delete()); state = 'put back'; } catch { state = 'part way'; }
      if (state !== 'part way') { gate.closed = false; if (batch) this.discard(batch).catch(() => {}); }
      return { ok: false, state, code: e?.code, ready };
    }
  }
  pieces(all, batch) {
    const by = new Map(); for (const d of all.values()) if (d.batch === batch && !d.head) { if (!by.has(d.i)) by.set(d.i, []); by.get(d.i).push(d); }
    const out = new Map(); for (const [i, p] of by) if (p.length === p[0].n) out.set(i, { path: p[0].path, was: JSON.parse(p.sort((a, b) => a.k - b.k).map(x => x.json).join('')) });
    return out;
  }

  // The latest change that can still be undone, or null. Also clears out copies that are past their time.
  async undoable() {
    const all = await this.all(this.trash), heads = [...all.values()].filter(d => d.head), good = heads.filter(h => h.until > this.now()).sort((a, b) => b.at - a.at);
    const keep = new Set(good.map(h => h.batch)), old = [...all].filter(([, d]) => !keep.has(d.batch) && (d.head || heads.some(h => h.batch === d.batch) || d.at < this.now() - DAY)).map(([id]) => id);
    if (old.length) this.each(old, id => this.trash.doc(id).delete()).catch(() => {});
    return good[0] ?? null;
  }
  // Puts back what the change took. Things made since then stay where they can: a new memory with an old one's id gets a new id.
  async undo(head) {
    const { gate } = this; gate.closed = true;
    try {
      await Promise.race([Promise.allSettled([...gate.busy]), this.wait(8000)]);
      const kept = this.pieces(await this.all(this.trash), head.batch); if (kept.size !== head.n) throw { code: 'copy_incomplete' };
      const { batch } = head; await this.try(() => this.trash.doc(`head-${batch}`).set({ ...head, undoing: this.now() })); // so other windows stop saving
      const docs = await this.collect(), taken = new Set([...Object.keys(docs), ...[...kept.values()].map(x => x.path)]), jobs = [];
      for (const { path, was } of kept.values()) {
        const [list, id] = path.split('/'), now = docs[path];
        if (head.why === 'reset' && now && was && id && /^[ma]\d+$/.test(id) && !same(now, was)) { let n = 1; while (taken.has(`${list}/${id[0]}${n}`)) n++; const to = `${list}/${id[0]}${n}`; taken.add(to); jobs.push([to, now]); }
        jobs.push([path, was]);
      }
      await this.each(jobs, ([path, v]) => v ? this.at(path).set(v) : this.at(path).delete());
      this.setLocal(Object.fromEntries((head.keys ?? []).filter(k => LOCAL.includes(k)).map(k => [k, head.local?.[k] ?? null])));
      await this.discard(head.batch).catch(() => {}); return { ok: true };
    } catch (e) { console.warn('undo', e?.code, e?.message); gate.closed = false; return { ok: false, code: e?.code }; } // the copy stays, so it can be tried again
  }
  // Deletes the copy for good.
  async discard(batch) { const all = await this.all(this.trash); await this.each([...all].filter(([, d]) => d.batch === batch).sort((a, b) => !!b[1].head - !!a[1].head).map(([id]) => id), id => this.trash.doc(id).delete()); }
}
