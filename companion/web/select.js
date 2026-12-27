// Choosing who to be with, and then where. A picture of the one being looked at fills the screen, with all of them in a row below.
import { COMPANIONS, TRIAL, isOpen } from './companions.js';
import { PLACES } from './renderer/places.js';

const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5.5" y="10.5" width="13" height="9" rx="2"/><path d="M8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500"/></svg>';

export class Select {
  // now() gives { ready, who, place, unlocked, names }, unlock(id) keeps it, and enter(who, place) starts. It may resolve to a reason why it could not.
  constructor(root, { now, unlock, enter, leave }) {
    Object.assign(this, { root, now, unlock, enter, leave }); this.step = 'who'; this.who = null; this.place = null; this.asking = false;
    this.back = make('button', { type: 'button', className: 'back', textContent: 'Back', onclick: () => this.goBack() });
    this.art = make('div', { className: 'art-full' }); this.art.setAttribute('aria-hidden', 'true');
    this.title = make('h1', { id: 'select-title', tabIndex: -1 }); this.name = make('h2'); this.role = make('p', { className: 'role' }); this.about = make('p', { className: 'about' });
    this.told = make('p', { className: 'told' }); this.told.setAttribute('role', 'status');
    this.act = make('button', { type: 'button', className: 'primary', onclick: () => this.press() });
    this.row = make('div', { className: 'faces' }); this.row.setAttribute('role', 'group');
    const words = make('div', { className: 'words' }, this.name, this.role, this.about, this.told, this.act); words.setAttribute('aria-live', 'polite');
    root.append(this.art, make('header', {}, this.back, this.title), words, this.row);
    root.addEventListener('keydown', e => {
      const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (e.key === 'Escape') { e.preventDefault(); this.goBack(); } if (!by) return;
      e.preventDefault(); const ids = Object.keys(this.list), to = ids[(ids.indexOf(this.picked) + by + ids.length) % ids.length]; this.look(to); this.row.querySelector(`[value="${to}"]`).focus();
    });
  }
  get list() { return this.step === 'who' ? COMPANIONS : PLACES; }
  get picked() { return this.step === 'who' ? this.who : this.place; }
  // Called each time the screen opens.
  open() { const n = this.now(); this.busy = this.touched = false; this.who = n.who; this.place = PLACES[n.place] ? n.place : 'home'; this.show('who'); }
  show(step) {
    this.step = step; this.asking = false; this.root.dataset.step = step; this.title.textContent = step === 'who' ? 'Choose your companion' : 'Choose where to meet'; this.row.setAttribute('aria-label', this.title.textContent);
    this.row.replaceChildren(...Object.entries(this.list).map(([id, x]) => {
      const b = make('button', { type: 'button', value: id, onclick: () => this.look(id) }, make('span', { className: 'face' }, ...(this.picture(id) ? [make('img', { src: this.picture(id), alt: '', draggable: false })] : [])), make('span', { textContent: this.called(id) })); return b;
    }));
    this.art.replaceChildren(); this.draw(); this.title.focus({ preventScroll: true }); this.row.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  picture(id) { return this.step === 'who' ? `select/${id}.webp` : PLACES[id].card; }
  // What the user has named them, if they changed it.
  called(id) { return this.step === 'who' ? this.now().names?.[id] ?? COMPANIONS[id].name : PLACES[id].name; }
  look(id) { if (this.busy) return; this.touched = true; this.asking = false; if (this.step === 'who') this.who = id; else this.place = id; this.draw(); this.row.querySelector(`[value="${id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  draw() {
    if (!this.picked) return; const { ready } = this.now();
    const id = this.picked, x = this.list[id], who = this.step === 'who', { unlocked } = this.now(), locked = who && !isOpen(id, unlocked), name = this.called(id);
    this.name.textContent = name; this.role.textContent = who ? x.role : `With ${this.meeting()}`; this.about.textContent = x.about ?? '';
    this.told.textContent = !locked ? '' : this.asking ? `Payments aren’t set up yet. ${TRIAL ? 'You can unlock her for free in this preview, and nothing is charged.' : 'Nothing is charged.'}` : `${name} is a paid character.`;
    this.act.textContent = locked ? (this.asking && TRIAL ? 'Unlock for free' : `Unlock ${name}`) : who ? `Choose ${name}` : 'Start here'; this.act.disabled = !ready || locked && this.asking && !TRIAL;
    for (const b of this.row.children) {
      b.setAttribute('aria-pressed', b.value === id); const shut = who && !isOpen(b.value, unlocked), had = b.querySelector('.lock');
      if (shut && !had) { const l = make('span', { className: 'lock', innerHTML: LOCK }); l.append(make('span', { className: 'unseen', textContent: 'locked' })); b.firstChild.append(l); } else if (!shut) had?.remove();
    }
    const src = this.picture(id), old = this.art.lastElementChild; if (old?.dataset.of === id) return;
    const next = make('div'); next.dataset.of = id; if (src) next.append(make('img', { src, alt: '', draggable: false })); this.art.append(next); setTimeout(() => { while (this.art.children.length > 1 && this.art.firstElementChild !== next && next.isConnected) this.art.firstElementChild.remove(); }, 400);
  }
  meeting() { return this.now().names?.[this.who] ?? COMPANIONS[this.who].name; }
  async press() {
    if (this.busy) return; this.touched = true;
    if (this.step === 'who') {
      if (isOpen(this.who, this.now().unlocked)) { this.show('where'); return; }
      if (this.asking && TRIAL) this.unlock(this.who); this.asking = !this.asking; this.draw(); return;
    }
    this.busy = true; this.act.disabled = true; this.act.textContent = 'One moment…'; const why = await this.enter(this.who, this.place);
    this.busy = false; this.act.disabled = false; this.draw(); if (why) this.told.textContent = why;
  }
  goBack() { if (this.busy) return; if (this.step === 'where') this.show('who'); else this.leave(); }
}

