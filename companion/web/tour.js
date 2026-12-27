// A short tour that points at the real buttons. It can be skipped at any step and opened again from Settings.
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

export class Tour {
  // steps(): [{ at: selector or null, title, text, screen }]. go(screen) shows one. done(finished) runs at the end.
  constructor({ steps, go, done }) { Object.assign(this, { steps, go, done }); this.on = false; addEventListener('resize', () => this.place()); }
  start() {
    if (this.on) return; this.on = true; this.n = 0; this.back = document.activeElement;
    this.list = this.steps().filter(s => !s.at || document.querySelector(s.at)); document.body.classList.add('touring');
    this.ring = el('div', { id: 'tour-ring' }); this.title = el('h2', { id: 'tour-title' }); this.text = el('p', { id: 'tour-text' }); this.count = el('span', { className: 'hint' });
    this.skip = el('button', { type: 'button', textContent: 'Skip', onclick: () => this.end(false) }); this.prev = el('button', { type: 'button', textContent: 'Back', onclick: () => this.show(this.n - 1) }); this.next = el('button', { type: 'button', className: 'primary', onclick: () => this.show(this.n + 1) });
    this.card = el('dialog', { id: 'tour', oncancel: e => { e.preventDefault(); this.end(false); }, onkeydown: e => { if (e.key === 'ArrowRight') this.show(this.n + 1); else if (e.key === 'ArrowLeft') this.show(this.n - 1); } }, this.title, this.text, el('div', { className: 'row' }, this.count, this.skip, this.prev, this.next));
    this.card.setAttribute('aria-labelledby', 'tour-title'); this.card.setAttribute('aria-describedby', 'tour-text');
    document.body.append(this.ring, this.card); this.card.showModal(); this.show(0);
  }
  show(n) {
    if (n < 0) return; if (n >= this.list.length) { this.end(true); return; }
    this.n = n; const s = this.list[n]; this.go(s.screen ?? 'chat');
    this.title.textContent = s.title; this.text.textContent = s.text; this.count.textContent = `${n + 1} of ${this.list.length}`; this.prev.hidden = !n; this.next.textContent = n === this.list.length - 1 ? 'Done' : 'Next'; this.skip.hidden = n === this.list.length - 1;
    this.place(); this.next.focus(); requestAnimationFrame(() => this.place());
  }
  place() {
    if (!this.on) return; const s = this.list[this.n], t = s.at && [...document.querySelectorAll(s.at)].find(e => e.getClientRects().length), c = this.card, w = innerWidth, h = innerHeight, gap = 14;
    const b = c.getBoundingClientRect(), keep = (v, size, max) => Math.max(12, Math.min(v, max - size - 12));
    if (!t) { this.ring.hidden = true; c.style.left = `${keep((w - b.width) / 2, b.width, w)}px`; c.style.top = `${keep((h - b.height) / 2, b.height, h)}px`; return; }
    const r = t.getBoundingClientRect(), p = 6; this.ring.hidden = false; Object.assign(this.ring.style, { left: `${r.left - p}px`, top: `${r.top - p}px`, width: `${r.width + 2 * p}px`, height: `${r.height + 2 * p}px` });
    // Beside it if there is room, else above or below, never on top of what it points at.
    let x, y; const midY = r.top + r.height / 2 - b.height / 2, midX = r.left + r.width / 2 - b.width / 2;
    if (r.right + gap + b.width < w - 12 && r.width < w / 2) { x = r.right + gap; y = midY; } else if (r.left - gap - b.width > 12) { x = r.left - gap - b.width; y = midY; } else if (r.top - gap - b.height > 12) { x = midX; y = r.top - gap - b.height; } else { x = midX; y = r.bottom + gap; }
    c.style.left = `${keep(x, b.width, w)}px`; c.style.top = `${keep(y, b.height, h)}px`;
  }
  end(finished) { if (!this.on) return; this.on = false; this.card.close(); this.card.remove(); this.ring.remove(); document.body.classList.remove('touring'); this.go('chat'); this.back?.focus?.({ preventScroll: true }); this.done(finished); }
}
