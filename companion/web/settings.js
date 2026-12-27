// Every setting: what it is, what it starts as, where it is kept. The screen is in options.js; what each one does is in app.js.
// Graphics belong to the device, so they stay in this browser. The rest follows the user, in a document of their own.
export const SECTIONS = {
  graphics: 'Graphics', sound: 'Sound', voice: 'Voice and microphone', camera: 'Camera and controls', keys: 'Keyboard',
  chat: 'Chat', language: 'Language', access: 'Accessibility', data: 'Privacy and data', about: 'Help and about',
};
const on = (id, label, help, more) => ({ id, type: 'switch', label, help, start: true, ...more });
const off = (id, label, help, more) => ({ ...on(id, label, help, more), start: false });
const pick = (id, label, choices, start, help, more) => ({ id, type: 'choice', label, choices, start, help, ...more });
const slide = (id, label, [min, max, step], start, show, help, more) => ({ id, type: 'range', label, min, max, step, start, show, help, ...more });
const percent = v => `${Math.round(v * 100)}%`, gfx = { device: true, part: 'gfx' };

export const OPTIONS = {
  graphics: [
    pick('gfx.preset', 'Quality', { auto: 'Automatic', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra', custom: 'Custom' }, 'auto', 'Automatic suits most computers and phones. Ultra needs a strong graphics card. Changing anything marked “Detail” below makes it Custom.', { device: true }),
    slide('gfx.light', 'Brightness', [0.6, 1.6, 0.05], 1, percent, '', { device: true }),
    pick('gfx.fps', 'Frame rate limit', { 0: 'As fast as the screen', 60: '60 a second', 30: '30 a second' }, '0', 'A limit keeps the computer cooler and quieter.', { device: true }),
    off('gfx.meter', 'Show the frame rate', 'A small counter in the corner, with the picture size it is drawing.', { device: true }),
    slide('gfx.scale', 'Sharpness', [0.5, 1.5, 0.05], 1, percent, 'How finely the 3D picture is drawn, next to your screen’s own sharpness. The biggest effect on speed.', gfx),
    on('gfx.adapt', 'Lower sharpness when it gets slow', 'Keeps movement smooth, and sharpens again when there is room.', gfx),
    pick('gfx.shadows', 'Shadows', { off: 'Off', low: 'Low', high: 'High', ultra: 'Ultra' }, 'high', '', gfx),
    pick('gfx.smooth', 'Edge smoothing', { 0: 'Off', 2: '2×', 4: '4×' }, '4', '', { ...gfx, film: true }),
    on('gfx.contact', 'Contact shadows', 'Soft shading where surfaces meet.', { ...gfx, film: true }),
    on('gfx.glow', 'Glow', 'Light spilling from neon and lamps.', { ...gfx, film: true }),
    on('gfx.blur', 'Background blur', 'The room goes soft when you are close to her.', { ...gfx, film: true }),
    on('gfx.grain', 'Film grain', '', { ...gfx, film: true }),
  ],
  sound: [
    slide('sound.master', 'Master volume', [0, 1, 0.05], 1, percent, 'Everything the page plays itself. It doesn’t change her voice, see below.'),
    slide('sound.music', 'Music', [0, 1, 0.05], 0.6, percent, '', { offered: true }),
    slide('sound.ambience', 'Background sounds', [0, 1, 0.05], 0.6, percent, '', { offered: true }),
    slide('sound.effects', 'Interface sounds', [0, 1, 0.05], 0.5, percent),
    off('sound.chime', 'Chime when she writes', 'A soft sound when she replies while you’re on another screen or tab.'),
  ],
  voice: [
    on('voice.speaks', 'Speak her replies', 'You can always read them too.', { bound: true }),
    pick('voice.voice', 'Her voice', {}, 'airy', '', { bound: true, button: 'Listen' }),
    slide('voice.rate', 'Speaking speed', [0.7, 1.5, 0.05], 1, v => `${v.toFixed(2).replace(/0$/, '')}×`, 'How loud she is follows your device’s own volume. The page can’t change that.', { needs: 'voice' }),
    pick('mic.quiet', 'Finish my turn after a pause of', { 800: 'Under a second', 1300: 'About a second', 2200: 'Two seconds', 3500: 'Three or four seconds' }, '1300', 'Choose a longer pause if she cuts in while you’re thinking.', { needs: 'mic' }),
    on('mic.send', 'Send what I say straight away', 'When off, your words go in the message box so you can check them first.', { needs: 'mic' }),
    pick('mic.idle', 'Turn the microphone off after', { 2: '2 quiet minutes', 10: '10 quiet minutes', 30: '30 quiet minutes' }, '10', '', { needs: 'mic' }),
  ],
  camera: [
    slide('cam.turn', 'Turning speed', [0.25, 2.5, 0.05], 1, percent),
    slide('cam.zoom', 'Zoom speed', [0.25, 2.5, 0.05], 1, percent),
    off('cam.flipX', 'Reverse left and right'),
    off('cam.flipY', 'Reverse up and down'),
    pick('cam.ease', 'Camera movement', { smooth: 'Smooth', quick: 'Quick', none: 'No easing' }, 'smooth'),
  ],
  chat: [
    on('chat.opens', 'She speaks first', 'After a few hours away she greets you and picks up where you left off. Each time uses about one message of your Claude plan.', { bound: true }),
    pick('chat.length', 'Length of her replies', { short: 'Short', usual: 'Up to her', long: 'Longer' }, 'usual'),
    on('chat.manner', 'Pick up how I write', 'Over time she echoes a little of your style, such as emoji.'),
    pick('chat.enter', 'Enter key', { send: 'Sends the message', line: 'Starts a new line' }, 'send', 'With “new line”, Ctrl+Enter sends. On a Mac, Command+Enter.'),
    off('chat.times', 'Show the time of each message'),
    on('chat.dot', 'Mark new replies', 'A red dot on Chat when she has written while you were on another screen.'),
  ],
  language: [
    pick('lang.her', 'She speaks', {}, 'auto', 'You can also just ask her. Menus are in English for now.', { bound: true }),
  ],
  access: [
    slide('a11y.text', 'Text size', [0.9, 1.5, 0.05], 1, percent),
    off('a11y.captions', 'Captions', 'What she is saying, in large type at the bottom of the picture, on every screen.', { needs: 'voice' }),
    off('a11y.contrast', 'High contrast', 'Solid panels, brighter text and clear outlines.'),
    off('a11y.plain', 'Plain lettering', 'One simple typeface everywhere.'),
    pick('a11y.motion', 'Reduce motion', { auto: 'Same as my device', on: 'On', off: 'Off' }, 'auto', 'The camera moves at once instead of gliding, and the rain outside stands still.'),
  ],
  data: [
    on('data.learn', 'Remember new things about me', 'When off, she adds no memories and writes no notes about your chats. What she already knows stays until you erase it.'),
  ],
};
export const ALL = Object.fromEntries(Object.entries(OPTIONS).flatMap(([section, list]) => list.map(o => [o.id, { ...o, section }])));

// What each preset sets. High is the picture as it was designed.
export const PRESETS = {
  low: { 'gfx.scale': 0.7, 'gfx.adapt': true, 'gfx.shadows': 'low', 'gfx.smooth': '0', 'gfx.contact': false, 'gfx.glow': false, 'gfx.blur': false, 'gfx.grain': false },
  medium: { 'gfx.scale': 0.85, 'gfx.adapt': true, 'gfx.shadows': 'low', 'gfx.smooth': '2', 'gfx.contact': true, 'gfx.glow': true, 'gfx.blur': false, 'gfx.grain': true },
  high: { 'gfx.scale': 1, 'gfx.adapt': true, 'gfx.shadows': 'high', 'gfx.smooth': '4', 'gfx.contact': true, 'gfx.glow': true, 'gfx.blur': true, 'gfx.grain': true },
  ultra: { 'gfx.scale': 1.25, 'gfx.adapt': false, 'gfx.shadows': 'ultra', 'gfx.smooth': '4', 'gfx.contact': true, 'gfx.glow': true, 'gfx.blur': true, 'gfx.grain': true },
};
const PARTS = Object.values(ALL).filter(o => o.part === 'gfx').map(o => o.id);

// The value if it is one this setting can have, else undefined. Saved files and other versions of the page are not trusted.
export function fits(o, v) {
  if (o.type === 'switch') return typeof v === 'boolean' ? v : undefined;
  if (o.type === 'range') return Number.isFinite(v) ? Math.min(o.max, Math.max(o.min, v)) : undefined;
  return Object.hasOwn(o.choices, String(v)) ? String(v) : undefined;
}

const HERE = 'companion.settings';
export class Settings {
  constructor(store = globalThis.localStorage) {
    this.store = store; this.values = {}; this.extra = {}; this.binds = {}; this.offers = new Set(); this.watchers = []; this.doc = null; this.saved = null;
    let here = {}; try { here = JSON.parse(store.getItem(HERE)) ?? {}; } catch { /* starts fresh */ }
    this.take(here);
  }
  // Keeps only what is known. `extra` is for small things without a row on the screen: changed keys, whether the tutorial was seen.
  take({ values = {}, extra = {} } = {}, which = () => true) {
    for (const [id, o] of Object.entries(ALL)) if (!o.bound && which(o)) { const v = fits(o, values?.[id]); if (v === undefined || v === o.start) delete this.values[id]; else this.values[id] = v; }
    if (extra && typeof extra === 'object') this.extra = { ...extra };
  }
  // `doc` is the user's own document; first(doc, live) waits for what is stored and then follows other tabs. A failed read leaves this browser's copy in use, unsaved.
  async open(doc, first) {
    const mine = s => { this.take(s.exists ? s.data() : {}, o => !o.device); this.keepHere(); this.tell(); };
    const seen = doc && await first(doc, s => { if (this.doc && !this.busy && s.exists && !s.metadata?.hasPendingWrites) mine(s); }).catch(() => null);
    if (seen) { this.doc = doc; mine(seen); }
    return !!seen;
  }

  get(id) {
    const o = ALL[id]; if (this.binds[id]) return this.binds[id].get(); if (!o) return this.extra[id];
    if (o.part === 'gfx') { const p = PRESETS[this.get('gfx.preset')] ?? (this.get('gfx.preset') === 'auto' ? PRESETS.high : null); if (p) return p[id]; }
    return this.values[id] ?? o.start;
  }
  set(id, value) {
    const o = ALL[id]; if (this.binds[id]) { this.binds[id].set(value); this.tell(id); return true; }
    const v = fits(o, value); if (v === undefined) return false;
    if (o.part === 'gfx' && this.get('gfx.preset') !== 'custom') { for (const p of PARTS) this.values[p] = this.get(p); this.values['gfx.preset'] = 'custom'; }
    if (v === o.start && o.part !== 'gfx') delete this.values[id]; else this.values[id] = v;
    this.save(o.device); this.tell(id); return true;
  }
  // The graphics to force, or null while Automatic leaves it to the device.
  get graphics() { return this.get('gfx.preset') === 'auto' ? null : Object.fromEntries(PARTS.map(id => [id.slice(4), this.get(id)])); }
  // A volume with the master volume already in it.
  level(id) { return this.get(id) * this.get('sound.master'); }

  // For values kept somewhere else, such as her voice in her own document.
  bind(id, get, set, choices) { this.binds[id] = { get, set }; if (choices) ALL[id].choices = choices; this.tell(id); }
  offer(id) { this.offers.add(id); this.tell(id); }
  // Whether the setting has something to work on here.
  works(id) { const o = ALL[id]; return !(o.bound && !this.binds[id]) && !(o.needs && !this.offers.has(o.needs)) && !(o.offered && !this.offers.has(id)) && !(o.film && this.offers.has('no film')); }
  note(name, value) { if (value === undefined) delete this.extra[name]; else this.extra[name] = value; this.save(false); this.tell(name); }

  // Calls back now and whenever one of these changes. With no ids, after every change.
  watch(ids, fn) { const w = { ids: ids && [ids].flat(), fn }; this.watchers.push(w); if (ids) fn(this.get(w.ids[0])); return () => { this.watchers = this.watchers.filter(x => x !== w); }; }
  tell(id) { for (const w of this.watchers) if (!id || !w.ids || w.ids.includes(id) || (/^gfx\./.test(id) && w.ids.some(x => /^gfx\./.test(x))) || (id === 'sound.master' && w.ids.some(x => /^sound\./.test(x)))) w.fn(w.ids ? this.get(w.ids[0]) : id); }
  changed(section) { return OPTIONS[section]?.some(o => !o.bound && o.id in this.values) ?? false; }
  // Puts one section back as it came.
  restore(section) { for (const o of OPTIONS[section] ?? []) delete this.values[o.id]; this.save(section === 'graphics'); this.tell(); }

  keepHere() { try { this.store.setItem(HERE, JSON.stringify({ values: this.values, extra: this.extra })); } catch { /* it just won't be remembered here */ } }
  save(device) {
    this.keepHere(); if (device || !this.doc) return;
    this.dirty = true; if (this.busy) return; this.busy = true;
    this.writing = (async () => {
      await new Promise(r => setTimeout(r, 400)); // a slider being dragged is one write
      while (this.dirty) { this.dirty = false; try { await this.doc.set({ values: Object.fromEntries(Object.entries(this.values).filter(([id]) => !ALL[id].device)), extra: this.extra }); this.saved = true; } catch (e) { this.saved = false; console.warn('settings', e?.code); } }
      this.busy = false;
    })();
  }
}
export const settings = new Settings((() => { try { return globalThis.localStorage; } catch { return undefined; } })());
