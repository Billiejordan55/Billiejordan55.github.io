// Makes the settings do something, sets up the shortcuts, the tutorial and the reset, and joins them to the rest of the page.
import { settings, OPTIONS } from './settings.js';
import { Keys } from './keys.js';
import { Options } from './options.js';
import { Tour } from './tour.js';
import { calm } from './renderer/calm.js';
import { keepPace, shadowSize } from './renderer/look.js';
import { LEVEL } from './renderer/quality.js';
import { nameOf } from './language.js';

const $ = id => document.getElementById(id), root = document.documentElement;
const LANGUAGES = ['en', 'es', 'fr', 'de', 'it', 'pt-BR', 'nl', 'pl', 'sv', 'tr', 'ru', 'uk', 'ar', 'hi', 'id', 'vi', 'ja', 'ko', 'zh-Hans'];
const SHADOWS = { off: 0, low: 0.5, high: 1, ultra: 2 };

// What the message asks this page to open, when it is nothing but that. Erasing is never done from chat, only opened.
export function asksFor(text) {
  const t = text.toLowerCase().replace(/[.!?,]+/g, '').replace(/^(please|hey|ok|okay|can you|could you)\s+/, '').replace(/\s+please$/, '').trim();
  if (/^(open|show|go to)( me)?( the| my)? (settings|options)$/.test(t)) return 'settings';
  if (/^(open|show|start|replay)( me)?( the)? (tutorial|tour)$/.test(t)) return 'tutorial';
  if (/^(open|show)( me)?( the)?( keyboard)? shortcuts$/.test(t)) return 'shortcuts';
  if (/^((do )?a )?(full |factory )?reset( everything| all my data| my data| the app)?$|^(erase|delete|wipe|clear) (everything|all my data|my data|all of my data|my account)$/.test(t)) return 'reset';
  return null;
}

// Text sizes are in pixels all over the page. This lets one number scale them, in every stylesheet of the page's own, whoever wrote it.
export function scaleText(sheets) {
  const visit = rules => { for (const r of rules) {
    const size = r.style?.fontSize; if (size && /\dpx/.test(size) && !size.includes('--text')) r.style.setProperty('font-size', `calc(${size} * var(--text, 1))`, r.style.getPropertyPriority('font-size'));
    if (r.cssRules?.length) visit(r.cssRules);
  } };
  for (const s of sheets) try { visit(s.cssRules); } catch { /* another site's, such as the fonts */ }
}

// The same speech, with the words of each line shown as it is spoken.
function captioned(tts, show) {
  const words = new Map(), note = go => lines => { if (Array.isArray(lines)) for (const l of lines) words.set(l.id, l.text); return go(lines); };
  return { speak: note(l => { return tts.speak(l); }), add: note(l => tts.add(l)), stop: () => tts.stop(),
    onState: fn => tts.onState(s => { if (s.state === 'idle') { words.clear(); show(''); } fn(s); }), onPosition: fn => tts.onPosition(p => { if (words.has(p.id)) show(words.get(p.id)); fn(p); }) };
}

export class Wiring {
  // app gives the page's own parts, those that arrive later as functions. See the end of app.js.
  constructor(app) {
    this.app = app; this.fps = 0; this.leaving = false; this.last = 0;
    this.keys = new Keys({ saved: () => settings.extra.keys ?? {}, save: k => settings.note('keys', Object.keys(k).length ? k : undefined), blocked: () => app.screen() === 'welcome' || !!document.querySelector('dialog[open]') || document.body.classList.contains('shooting') });
    this.shortcuts(); this.keys.listen();
    this.caption = Object.assign(document.createElement('p'), { id: 'caption', hidden: true }); this.caption.setAttribute('aria-hidden', 'true'); // the chat already tells screen readers
    this.meter = Object.assign(document.createElement('p'), { id: 'meter', hidden: true }); this.meter.setAttribute('aria-hidden', 'true');
    this.toast = Object.assign(document.createElement('div'), { id: 'undo-toast', hidden: true }); document.body.append(this.caption, this.meter, this.toast);
    this.options = new Options($('options-page'), { settings, keys: this.keys, vault: () => app.mind.vault && app.mind.db ? app.mind.vault : null, name: () => app.mind.person.name, saver: () => window.claude?.use?.('downloads').catch(() => null) ?? null,
      listen: () => app.sample(), tutorial: () => this.tour.start(), details: () => this.details(), leave: says => this.leave(says) });
    this.tour = new Tour({ steps: () => this.steps(), go: s => { if (s !== app.screen()) app.go(s); }, done: () => { if (!settings.extra.toured) settings.note('toured', true); app.aim(); } });
    $('open-settings-here').onclick = () => app.go('options');
    this.page(); this.sound();
  }

  // ---- things that need nothing else ----
  page() {
    scaleText(document.styleSheets); addEventListener('load', () => scaleText(document.styleSheets));
    const css = (id, name) => settings.watch(id, on => root.classList.toggle(name, !!on));
    settings.watch('a11y.text', v => { root.style.setProperty('--text', v); root.style.setProperty('--nav-text', Math.min(v, 1.2)); /* the menu is narrow */ requestAnimationFrame(() => this.app.aim()); });
    css('a11y.contrast', 'contrast'); css('a11y.plain', 'plain'); css('chat.times', 'times');
    settings.watch('a11y.motion', v => { calm.forced = v === 'auto' ? null : v === 'on'; root.classList.toggle('calm', calm.matches); });
    settings.watch('a11y.captions', on => { if (!on) this.say(''); });
    settings.watch('gfx.meter', on => { this.meter.hidden = !on; });
    const { mind } = this.app;
    settings.watch('chat.manner', v => { mind.echo = v; }); settings.watch('chat.length', v => { mind.length = v; }); settings.watch('data.learn', v => { mind.keeps = v; });
    settings.bind('chat.opens', () => mind.person.opens !== false, v => { mind.savePerson({ opens: v }); this.app.refresh(); });
    settings.bind('lang.her', () => { const l = mind.person.language; if (l && !(l in this.languages())) this.languages()[l] = nameOf(l); return l ?? 'auto'; }, v => mind.savePerson({ language: v === 'auto' ? null : v }), this.languages());
  }
  languages() { return this.tongues ??= { auto: 'Whatever I write in', ...Object.fromEntries(LANGUAGES.map(l => [l, nameOf(l)])) }; }

  sound() {
    const { music } = this.app;
    if (music?.setVolume) { settings.bind('sound.music', () => music.volume, v => music.setVolume(v)); settings.offer('sound.music'); music.watch(() => settings.tell('sound.music')); settings.watch('sound.master', v => music.setMaster(v)); }
    settings.watch('sound.chime', on => { if (on && this.asked) this.chime(); this.asked = true; }); // heard once when turned on
  }
  chime() {
    const loud = settings.level('sound.effects'); if (!loud) return;
    try {
      const c = this.audio ??= new AudioContext(); c.resume();
      [[659, 0], [880, 0.13]].forEach(([hz, wait]) => { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + wait + 0.02; o.frequency.value = hz; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud * 0.22, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7); o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.75); });
    } catch { /* no sound here */ }
  }
  // A reply or a greeting has arrived.
  wrote() { if (settings.get('sound.chime') && (document.hidden || this.app.screen() !== 'chat')) this.chime(); }
  get marks() { return settings.get('chat.dot'); }

  // ---- once the 3D is there ----
  picture({ renderer, scene, film, follow, you }) {
    if (!film.on) settings.offer('no film');
    const own = { adapt: keepPace.adapt, fps: keepPace.fps, ease: keepPace.ease, quality: { ...film.quality } }; let forced = false; // what the device was given
    const fine = g => Math.min(devicePixelRatio, LEVEL.ratio) * g.scale;
    settings.watch('gfx.preset', () => {
      const g = settings.graphics; film.bright = settings.get('gfx.light'); keepPace.fps = +settings.get('gfx.fps') || own.fps;
      if (!g) { if (forced) { forced = false; Object.assign(keepPace, { fine: null, adapt: own.adapt, ease: own.ease }); film.quality = { ...own.quality }; shadowSize(scene, 1, renderer); } return; }
      forced = true; keepPace.fine = fine(g); keepPace.adapt = g.adapt; keepPace.ease = null;
      film.quality = { contact: g.contact, glow: g.glow, blur: +g.blur, grain: g.grain, samples: +g.smooth }; shadowSize(scene, SHADOWS[g.shadows], renderer);
    });
    addEventListener('resize', () => { if (forced) keepPace.fine = fine(settings.graphics); });
    const feel = follow.feel; for (const k of ['turn', 'zoom', 'flipX', 'flipY']) settings.watch(`cam.${k}`, v => { feel[k] = v; });
    settings.watch('cam.ease', v => { feel.ease = { smooth: 1, quick: 2.5, none: 0 }[v]; });
    const WALK = { 'walk.ahead': 'ahead', 'walk.back': 'back', 'walk.left': 'left', 'walk.right': 'right', 'walk.run': 'run', 'walk.sit': 'sit' };
    if (you?.keyFor) {
      for (const [id, label, key] of [['walk.ahead', 'Walk forward', 'KeyW'], ['walk.back', 'Walk back', 'KeyS'], ['walk.left', 'Walk left', 'KeyA'], ['walk.right', 'Walk right', 'KeyD'], ['walk.run', 'Run, held down', 'ShiftLeft'], ['walk.sit', 'Sit or stand', 'KeyE']]) this.keys.add({ id, label, group: 'Your character', key });
      you.keyFor = code => WALK[this.keys.idFor(code)]; const hint = () => document.querySelectorAll('#hint kbd').forEach((k, i) => { const id = ['walk.ahead', 'walk.left', 'walk.back', 'walk.right', 'walk.run', 'walk.sit'][i]; if (id) k.textContent = this.keys.name(this.keys.key(id)); });
      const was = this.keys.onChange; this.keys.onChange = () => { was(); hint(); }; settings.watch('keys', hint);
    }
    this.renderer = renderer;
  }
  // Whether to skip this frame, to stay under the limit.
  skips(t) { const fps = keepPace.fps; if (!fps) return false; if (t - this.last < 1000 / fps - 2) return true; this.last = Math.max(this.last + 1000 / fps, t - 1000 / fps); return false; }
  drew(dt) {
    if (dt > 0 && dt < 1) this.fps += (1 / dt - this.fps) * (this.fps ? 0.05 : 1); if (this.meter.hidden || (this.tick = (this.tick ?? 0) + 1) % 20) return;
    const c = this.renderer?.domElement; this.meter.textContent = `${Math.round(this.fps)} a second, ${c?.width} × ${c?.height}`;
  }

  // ---- her voice and the microphone ----
  speech(tts) { return captioned(tts, t => this.say(t)); }
  say(text) { const on = !!text && settings.get('a11y.captions'); this.caption.textContent = on ? text : ''; this.caption.hidden = !on; }
  // plain: the phone's own voice is standing in for hers, so there is none to choose.
  voice(voice, names, plain) {
    settings.offer('voice'); const { mind } = this.app;
    settings.watch('voice.rate', v => { voice.speed = v; });
    settings.bind('voice.speaks', () => this.app.aloud(), v => { if (v !== this.app.aloud()) $('speaks').click(); });
    if (!plain) settings.bind('voice.voice', () => voice.voice, v => { voice.voice = v; mind.savePerson({ voice: v }); this.app.refresh(); }, names);
    this.options.draw();
  }
  talk(talk) {
    settings.offer('mic'); settings.watch('mic.quiet', v => { if (talk.call) talk.usualQuiet = +v; else for (const e of talk.engines) e.quiet = +v; }); // a call has its own, shorter pause
    settings.watch('mic.idle', v => { talk.quietLimit = +v * 6e4; });
  }
  get sendsSpeech() { return settings.get('mic.send'); }

  // Whether this key press sends the message.
  sends(e) { return e.key === 'Enter' && !e.isComposing && (settings.get('chat.enter') === 'send' ? !e.shiftKey : e.ctrlKey || e.metaKey); }

  // ---- shortcuts ----
  shortcuts() {
    const { app } = this, k = this.keys, chat = () => app.screen() === 'chat', shown = id => () => !$(id).hidden;
    const add = (id, label, group, key, run, when) => k.add({ id, label, group, key, run, when });
    [['chat', 'Chat'], ['store', 'Store'], ['memories', 'Memories'], ['profile', 'Profile'], ['options', 'Settings']].forEach(([s, name], i) => add(`go.${s}`, name, 'Screens', `Digit${i + 1}`, () => app.go(s)));
    add('go.keys', 'This list of shortcuts', 'Screens', 'Slash', () => this.open('shortcuts'));
    add('talk', 'Start or end talking', 'With her', 'KeyT', () => { if (!chat()) app.go('chat'); $('mic').click(); }, shown('mic'));
    add('call', 'Call her, or hang up', 'With her', 'KeyC', () => { const on = !$('call').hidden; if (!chat()) app.go('chat'); $(on ? 'hang-up' : 'start-call').click(); }, () => !$('start-call').hidden || !$('call').hidden);
    add('speaks', 'Her voice on or off', 'With her', 'KeyM', () => $('speaks').click(), shown('speaks'));
    add('fold', 'Show or hide the chat', 'With her', 'KeyH', () => $('fold').click(), chat);
    add('blackjack', 'Play blackjack', 'With her', 'KeyB', () => $('play').click());
    add('do', 'Things to do together', 'With her', 'KeyG', () => { if (!chat()) app.go('chat'); $('do').click(); });
    add('view', 'Reset the view', 'Picture', 'KeyR', () => $('reset-view').click());
    add('photo', 'Take a photo', 'Picture', 'KeyP', () => { if (!chat()) app.go('chat'); $('open-photo').click(); });
    if (app.music) add('music', 'Play or pause music', 'Picture', 'KeyN', () => app.music.toggle());
    addEventListener('keydown', e => { // Enter goes to the message box and Escape comes back, whatever the other keys are
      if (e.defaultPrevented || document.querySelector('dialog[open]') || app.screen() === 'welcome' || document.body.classList.contains('shooting')) return;
      const at = document.activeElement;
      if (e.key === 'Enter' && chat() && (at === $('view') || at === document.body)) { e.preventDefault(); $('input').focus({ preventScroll: true }); app.toWalking(); }
      else if (e.key === 'Escape' && at === $('input')) $('view').focus({ preventScroll: true });
      else if (e.key === 'Escape' && !chat()) { app.go('chat'); $('view').focus({ preventScroll: true }); }
    });
  }

  // ---- opening things, also for her and for typed requests ----
  open(what) {
    if (what === 'tutorial') { this.tour.start(); return true; }
    const section = { settings: null, shortcuts: 'keys', reset: 'data' }[what]; if (section === undefined) return false;
    this.app.go('options'); if (section) this.options.show(section);
    if (what === 'reset') $('reset-part')?.focus(); return true;
  }
  shown() { if (this.options.section === 'data') this.options.look(); }
  // True if the message only asked for a screen. `note` adds a line to the chat.
  hears(text, note) {
    const what = asksFor(text); if (!what) return false; this.open(what);
    note({ reset: 'Opened Settings. Nothing is erased unless you confirm it there.', settings: 'Opened Settings.', shortcuts: 'Opened your shortcuts.', tutorial: 'Started the tutorial.' }[what]); return true;
  }

  // ---- the tutorial ----
  steps() {
    const phone = matchMedia('(hover: none)').matches, name = this.app.mind.person.name, key = id => this.keys.name(this.keys.key(id)), body = !!this.app.you()?.body;
    return [
      { title: `This is ${name}`, text: phone ? `Drag with one finger to look around her, and pinch to zoom.${body ? ' Push the circle, or tap the floor, to walk there yourself.' : ''} Tap anything, or ${name}, to see what happens.` : `Drag to look around, and scroll to zoom.${body ? ` Walk with ${['walk.ahead', 'walk.left', 'walk.back', 'walk.right'].map(key).join(', ')}, or click the floor.` : ''} Click anything, or ${name}, to see what happens. ${key('view')} brings the view back.` },
      { at: '#form', title: 'Say anything', text: 'Write to her here, and tell her to move in plain words: “wave”, “sit down”, “spin twice slowly”. She remembers what matters between visits.' },
      ...($('mic').hidden ? [] : [{ at: '#mic', title: 'Or talk out loud', text: `Press Talk once and it stays on, so you can go back and forth. Press it again to stop.${phone ? '' : ` The shortcut is ${key('talk')}.`}` }]),
      { at: '[data-go=memories]', title: 'What she knows', text: 'See everything she remembers about you, add to it, or make her forget something.' },
      { at: '[data-go=profile]', title: 'Make her yours', text: 'Her name and personality are up to you. You can also just tell her how you want her to be.' },
      { at: '[data-go=store]', title: 'Things for her and her place', text: 'Decorate, dress her up or give her something. Coins are play money: nothing here costs real money.' },
      { at: getComputedStyle($('nav-settings')).display === 'none' ? '[data-go=profile]' : '#nav-settings', title: 'Settings', text: `Graphics, sound, text size and${phone ? '' : ' shortcuts and'} your data are ${getComputedStyle($('nav-settings')).display === 'none' ? 'in Settings, at the top of Profile' : 'in here'}. This tutorial is there too, under Help and about.` },
    ];
  }

  // ---- what is stored ----
  // Call once the user's own data has been read. `fresh`: nothing of theirs was there, so they are new.
  async stored(fresh) {
    const { mind } = this.app, v = mind.vault;
    await settings.open(mind.db && mind.settings, (doc, live) => mind.first(doc, live)); this.options.draw();
    if (v && mind.db) { this.follow(v); this.remind(v); }
    if (fresh && !settings.extra.toured) this.app.inside.then(() => setTimeout(() => { if (this.app.screen() === 'chat' && !document.querySelector('dialog[open]') && !settings.extra.toured && !$('input').value) this.tour.start(); }, 900));
  }
  // A reset in another tab or on another device: stop saving here at once, so that this page can't put the old things back.
  follow(v) {
    let seen = null; const key = d => `${d.batch}${d.undoing ?? ''}`;
    v.trash.where('head', '==', true).onSnapshot(s => {
      const now = s.docs.map(d => d.data()).filter(Boolean).map(key); if (s.metadata?.fromCache) return;
      if (seen && !v.gate.closed && now.some(k => !seen.has(k))) { v.gate.closed = true; this.app.stop(); this.stale(); }
      seen = new Set([...(seen ?? []), ...now]);
    }, e => console.warn('reset watch', e?.code));
  }
  stale() {
    const d = Object.assign(document.createElement('dialog'), { className: 'reset' }), b = Object.assign(document.createElement('button'), { type: 'button', className: 'primary', textContent: 'Reload', onclick: () => this.leave(p) }), p = Object.assign(document.createElement('p'), { textContent: 'You reset or restored your data in another window. Reload this one to carry on.' });
    d.append(Object.assign(document.createElement('h2'), { textContent: 'Your data changed' }), p, b); d.addEventListener('cancel', e => e.preventDefault()); document.body.append(d); d.showModal();
  }
  // For a day after a reset, a line on the first screens says it can be undone.
  async remind(v) {
    const head = await v.undoable().catch(() => null); if (!head || Date.now() - head.at > 864e5 || settings.extra.hushed === head.batch) return;
    const say = Object.assign(document.createElement('span'), { textContent: head.why === 'restore' ? 'Your backup is restored.' : 'Your reset is done.' }), undo = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Undo', onclick: () => { this.toast.hidden = true; this.open('reset'); this.options.undoBar.scrollIntoView({ block: 'nearest' }); } });
    const ok = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Fine', onclick: () => { this.toast.hidden = true; settings.note('hushed', head.batch); } }); this.toast.replaceChildren(say, undo, ok); this.toast.hidden = false;
  }
  leave(says) {
    this.leaving = true; this.app.stop(); try { history.replaceState(null, '', location.pathname + location.search); } catch { /* the hash stays */ }
    setTimeout(() => { if (says) says.textContent = 'All done. Reload the page to carry on.'; }, 5000); setTimeout(() => location.reload(), 600);
  }
  details() {
    const gl = this.renderer?.getContext(), info = gl?.getExtension('WEBGL_debug_renderer_info');
    return [`Page: ${document.lastModified}`, `Browser: ${navigator.userAgent}`, `Window: ${innerWidth} × ${innerHeight} at ${devicePixelRatio}`, `Graphics: ${info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown'}`, `Frames a second: ${Math.round(this.fps)}`, `Drawing at: ${this.renderer?.domElement.width} × ${this.renderer?.domElement.height}`, ...OPTIONS.graphics.map(o => `${o.label}: ${settings.get(o.id)}`)].join('\n');
  }
}
