// Choosing who to be with, and then where. A picture of the one being looked at fills the screen, with all of them in a row below.
import { COMPANIONS, FIRST, SLOTS, TRIAL, emptySlot, isOpen } from './companions.js';
import { PLACES } from './renderer/places.js';

const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v12M6 12h12"/></svg>';
const NEW = { name: 'Someone new', role: 'Made by you', about: 'Shape her face, hair, body and character yourself, then meet her.' };
const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5.5" y="10.5" width="13" height="9" rx="2"/><path d="M8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500"/></svg>';

export class Select {
  // now() gives { ready, who, place, unlocked, names, pictures }, unlock(id) keeps it, and enter(who, place) starts. It may resolve to a reason why it could not.
  // create(id) opens the character creator for a slot, and remove(id) deletes who is in it.
  constructor(root, { now, unlock, enter, leave, create, remove }) {
    Object.assign(this, { root, now, unlock, enter, leave, create, remove }); this.step = 'who'; this.who = null; this.place = null; this.asking = false;
    this.back = make('button', { type: 'button', className: 'back', textContent: 'Back', onclick: () => this.goBack() });
    this.art = make('div', { className: 'art-full' }); this.art.setAttribute('aria-hidden', 'true');
    this.title = make('h1', { id: 'select-title', tabIndex: -1 }); this.name = make('h2'); this.role = make('p', { className: 'role' }); this.about = make('p', { className: 'about' });
    this.told = make('p', { className: 'told' }); this.told.setAttribute('role', 'status');
    this.act = make('button', { type: 'button', className: 'primary', onclick: () => this.press() });
    this.edit = make('button', { type: 'button', textContent: 'Change her', onclick: () => { if (!this.busy) this.create(this.who); } }); this.gone = make('button', { type: 'button', textContent: 'Delete', onclick: () => this.drop() }); this.more = make('div', { className: 'mine' }, this.edit, this.gone);
    this.row = make('div', { className: 'faces' }); this.row.setAttribute('role', 'group');
    const words = make('div', { className: 'words' }, this.name, this.role, this.about, this.told, this.act, this.more); words.setAttribute('aria-live', 'polite');
    root.append(this.art, make('header', {}, this.back, this.title), words, this.row);
    root.addEventListener('keydown', e => {
      const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (e.key === 'Escape') { e.preventDefault(); this.goBack(); } if (!by) return;
      e.preventDefault(); const ids = Object.keys(this.list), to = ids[(ids.indexOf(this.picked) + by + ids.length) % ids.length]; this.look(to); this.row.querySelector(`[value="${to}"]`).focus();
    });
  }
  // Mira, whoever they have made, and one place for someone new.
  get list() { if (this.step !== 'who') return PLACES; const free = emptySlot(), out = { [FIRST]: COMPANIONS[FIRST] }; for (const id of SLOTS) if (COMPANIONS[id]) out[id] = COMPANIONS[id]; if (free) out[free] = NEW; return out; }
  get picked() { return this.step === 'who' ? this.who : this.place; }
  // Called each time the screen opens.
  open(who) { const n = this.now(); this.busy = this.touched = false; this.who = who ?? n.who; this.place = PLACES[n.place] ? n.place : 'home'; this.show('who'); }
  show(step) {
    this.step = step; this.asking = this.sure = false; this.root.dataset.step = step; this.title.textContent = step === 'who' ? 'Choose your companion' : 'Choose where to meet'; this.row.setAttribute('aria-label', this.title.textContent);
    this.row.replaceChildren(...Object.entries(this.list).map(([id, x]) => {
      const b = make('button', { type: 'button', value: id, onclick: () => this.look(id) }, make('span', { className: 'face' }, ...(this.picture(id) ? [make('img', { src: this.picture(id), className: id === FIRST || this.step !== 'who' ? '' : 'own', alt: '', draggable: false })] : [make('i', { className: 'plus', innerHTML: x === NEW ? PLUS : '' })])), make('span', { textContent: this.called(id) })); return b;
    }));
    this.art.replaceChildren(); this.draw(); this.title.focus({ preventScroll: true }); this.row.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  picture(id) { return this.step !== 'who' ? PLACES[id].card : id === FIRST ? `select/${id}.webp` : COMPANIONS[id] ? this.now().pictures?.[id] : null; }
  // What the user has named them, if they changed it.
  called(id) { return this.step === 'who' ? this.now().names?.[id] ?? this.list[id].name : PLACES[id].name; }
  look(id) { if (this.busy) return; this.touched = true; this.asking = this.sure = false; if (this.step === 'who') this.who = id; else this.place = id; this.draw(); this.row.querySelector(`[value="${id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  draw() {
    if (!this.picked) return; const { ready } = this.now();
    const id = this.picked, x = this.list[id], who = this.step === 'who', { unlocked } = this.now(), locked = who && !isOpen(id, unlocked), name = this.called(id), fresh = who && !COMPANIONS[id]; this.more.hidden = !who || id === FIRST || fresh; this.edit.disabled = this.gone.disabled = !ready; this.gone.textContent = this.sure ? `Delete ${name}` : 'Delete';
    this.name.textContent = name; this.role.textContent = who ? x.role : `With ${this.meeting()}`; this.about.textContent = x.about ?? '';
    this.told.textContent = this.sure ? `This deletes ${name}, your chats together and what she remembers. You can undo it in Settings for a week.` : !locked ? '' : this.asking ? `Payments aren’t set up yet. ${TRIAL ? 'You can unlock this for free in this preview, and nothing is charged.' : 'Nothing is charged.'}` : 'Your first character is free. Any more are a paid extra.';
    this.act.textContent = locked ? (this.asking && TRIAL ? 'Unlock for free' : 'Unlock another') : fresh ? 'Create her' : who ? `Choose ${name}` : 'Start here'; this.act.disabled = !ready || locked && this.asking && !TRIAL;
    for (const b of this.row.children) {
      b.setAttribute('aria-pressed', b.value === id); const shut = who && !isOpen(b.value, unlocked), had = b.querySelector('.lock');
      if (shut && !had) { const l = make('span', { className: 'lock', innerHTML: LOCK }); l.append(make('span', { className: 'unseen', textContent: 'locked' })); b.firstChild.append(l); } else if (!shut) had?.remove();
    }
    const src = this.picture(id), old = this.art.lastElementChild; if (old?.dataset.of === id) return;
    const next = make('div'); next.dataset.of = id; if (fresh) next.className = 'nobody'; const show = src ?? (fresh ? 'select/new.webp' : null); if (show) next.append(make('img', { src: show, alt: '', draggable: false })); this.art.append(next); setTimeout(() => { while (this.art.children.length > 1 && this.art.firstElementChild !== next && next.isConnected) this.art.firstElementChild.remove(); }, 400);
  }
  meeting() { return this.now().names?.[this.who] ?? COMPANIONS[this.who].name; }
  async press() {
    if (this.busy) return; this.touched = true;
    if (this.step === 'who') {
      if (isOpen(this.who, this.now().unlocked)) { if (COMPANIONS[this.who]) this.show('where'); else this.create(this.who); return; }
      if (this.asking && TRIAL) this.unlock(this.who); this.asking = !this.asking; this.draw(); return;
    }
    this.busy = true; this.act.disabled = true; this.act.textContent = 'One moment…'; const why = await this.enter(this.who, this.place);
    this.busy = false; this.act.disabled = false; this.draw(); if (why) this.told.textContent = why;
  }
  async drop() {
    if (this.busy) return; if (!this.sure) { this.sure = true; this.draw(); return; }
    this.busy = true; this.gone.disabled = true; this.told.textContent = 'Deleting…'; const why = await this.remove(this.who); this.busy = this.sure = false; this.gone.disabled = false;
    if (!why) this.who = FIRST; this.show('who'); if (why) this.told.textContent = why;
  }
  goBack() { if (this.busy) return; if (this.step === 'where') this.show('who'); else this.leave(); }
}

