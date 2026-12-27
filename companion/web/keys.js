// Keyboard shortcuts the user can change. They never fire while typing, in a dialog, or together with Ctrl, Alt or Command.
const NAMES = { Space: 'Space', Escape: 'Esc', Enter: 'Enter', Tab: 'Tab', Backspace: 'Backspace', Delete: 'Delete', Slash: '/', Comma: ',', Period: '.', Semicolon: ';', Quote: '’', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`', ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
// The browser or the page needs these to stay as they are.
const FIXED = /^(Escape|Tab|Enter|Arrow\w+|Home|End|Page\w+|F\d+|Control\w+|Alt\w+|Meta\w+|ContextMenu|CapsLock|Equal|Minus|NumpadAdd|NumpadSubtract)$/;
export const typing = el => !!el && (/^(TEXTAREA|SELECT)$/.test(el.tagName) || (el.tagName === 'INPUT' && !/^(button|checkbox|radio)$/.test(el.type)) || el.isContentEditable === true);

export class Keys {
  // saved: { id: code }, only what the user changed; '' means no key. save(changes) keeps it.
  constructor({ saved = () => ({}), save = () => {}, blocked = () => false } = {}) { this.list = new Map(); this.saved = saved; this.keep = save; this.blocked = blocked; this.layout = null; this.onChange = () => {}; }
  // run: what the key does, or nothing for one that is held down, which its feature looks up with idFor().
  add({ id, label, group, key, run = null, when = null }) { this.list.set(id, { id, label, group, key, run, when }); this.onChange(); }
  key(id) { const k = this.saved()?.[id]; return typeof k === 'string' && (k === '' || (/^\w+$/.test(k) && !FIXED.test(k))) ? k : this.list.get(id)?.key ?? ''; }
  idFor(code) { const c = code === 'ShiftRight' ? 'ShiftLeft' : code; for (const id of this.list.keys()) if (this.key(id) === c) return id; return null; }
  name(code) { return code ? this.layout?.get(code)?.toUpperCase() ?? NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ') : 'None'; }

  // Gives the action a new key. Whatever had that key loses it. Returns { ok, took } or { ok: false }.
  change(id, code) {
    code = code === 'ShiftRight' ? 'ShiftLeft' : code; if (code && FIXED.test(code)) return { ok: false };
    const had = code ? this.idFor(code) : null, next = { ...this.saved() };
    if (had && had !== id) next[had] = '';
    next[id] = code; this.keep(this.tidy(next)); this.onChange(); return { ok: true, took: had && had !== id ? this.list.get(had) : null };
  }
  tidy(all) { return Object.fromEntries(Object.entries(all).filter(([id, c]) => c !== this.list.get(id)?.key)); }
  reset() { this.keep({}); this.onChange(); }
  get moved() { return Object.keys(this.saved() ?? {}).length > 0; }

  // True if it used the key.
  press(e) {
    if (e.repeat || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || typing(e.target) || this.blocked()) return false;
    if (e.code === 'Space' && e.target?.closest?.('button, a, summary')) return false; // that presses the button
    const it = this.list.get(this.idFor(e.code)); if (!it?.run || (it.when && !it.when())) return false;
    e.preventDefault?.(); it.run(); return true;
  }
  listen(target = window) {
    target.addEventListener('keydown', e => this.press(e));
    navigator.keyboard?.getLayoutMap?.().then(m => { this.layout = m; this.onChange(); }).catch(() => {}); // so the names match the user's own keyboard
  }
}
