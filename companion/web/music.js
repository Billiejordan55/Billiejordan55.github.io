// The music she and the user listen to together: what plays, how loud, what she is told about it, and the panel for choosing.
// The tracks are made by music/make.py. Each is fetched only when it is played.
import { TRACKS } from './tracks.js';

const byId = Object.fromEntries(TRACKS.map(t => [t.id, t]));
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const sentence = s => s[0].toUpperCase() + s.slice(1);
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// Words people use for each track, besides its title.
const WORDS = {
  'late-noodles': 'lofi|lo fi|lo-fi|chill|chilled|mellow|hip hop|study|cosy|cozy|laid back',
  'rain-on-glass': 'ambient|calm|calming|relaxing|quiet|peaceful|slow|soothing|soft|sleepy|dreamy|atmospheric|cinematic',
  'low-lamp': 'jazz|jazzy|swing|romantic|smooth|classy',
  'salt-air': 'bossa|bossa nova|summery|sunny|beachy|breezy|latin',
  'neon-avenue': 'synthwave|synth|synthy|electronic|eighties|80s|retro|energetic|driving|fast',
  'second-floor': 'disco|funky|funk|dance|dancing|upbeat|party|groovy|happy|lively',
};
const PLACES = { beach: 'salt-air', cafe: 'low-lamp', adventure: 'salt-air', apartment: 'late-noodles' };
const plain = t => t.toLowerCase().replace(/[.!?,“”"]+/g, '').replace(/\s+/g, ' ').trim().replace(/^(hey |ok |okay |now |mira )+/, '')
  .replace(/^(please |can you |could you |will you |would you |can we |let's |lets )+/, '').replace(/( please| for me| for us| now| mira)+$/, '').trim();
export function named(text) {
  const t = plain(text).replace(/-/g, ' ').replace(/^the /, '');
  return TRACKS.find(k => k.id.replace(/-/g, ' ') === t)?.id ?? Object.keys(WORDS).find(id => new RegExp(`^(${WORDS[id]})$`).test(t)) ?? null;
}

// Plain requests are answered at once, without waiting for her reply. Gives { do, id? }, or null for anything less clear-cut.
export function musicCommand(text, playing = false) {
  const t = plain(text), it = '(?:music|song|track|tune|tunes)';
  if (new RegExp(`^(?:(?:stop|pause|kill|cut|(?:turn|switch) off) (?:the |this |that )?${it}|(?:turn|switch) (?:the |this |that )?${it} off|(?:stop|pause) playing (?:the )?${it}|${it} off)$`).test(t) || (playing && /^(?:stop|pause) playing$/.test(t))) return { do: 'stop' };
  if (new RegExp(`^(?:(?:next|skip|change|skip to the next)(?: (?:the|this|that))? ${it}|(?:play )?(?:another|a different|the next) (?:${it}|one)|play something else)$`).test(t) || (playing && /^(?:next|skip(?: this(?: one)?)?)$/.test(t))) return { do: 'next' };
  if (new RegExp(`^(?:turn (?:the |this )?${it} up|(?:turn up|louder) (?:the )?${it}|make (?:the )?${it} louder)$`).test(t) || (playing && /^(?:turn it up|louder|a bit louder|make it louder)$/.test(t))) return { do: 'louder' };
  if (new RegExp(`^(?:turn (?:the |this )?${it} down|(?:turn down|quieter) (?:the )?${it}|make (?:the )?${it} quieter)$`).test(t) || (playing && /^(?:turn it down|quieter|a bit quieter|make it quieter)$/.test(t))) return { do: 'quieter' };
  if (new RegExp(`^(?:(?:play|put on|turn on|start|resume)(?: me| us)?(?: some| a| the| any)?(?: background| nice| good)? ${it}|(?:put|turn) (?:some |the )?${it} (?:back )?on|${it} on|listen to (?:some )?${it}(?: together)?)$`).test(t)) return { do: 'play' };
  if (/^(?:dance (?:with me|to this|to it|to (?:the|this) (?:music|song|track)|together)|have a dance)$/.test(t)) return { do: 'dance' };
  const asked = new RegExp(`^(?:play|put on)(?: me| us)?(?: something| some| a| an)?(?: more| a bit)? (.+?)(?: ${it})?$`).exec(t), id = asked && named(asked[1]);
  return id ? { do: 'play', id } : null;
}

export class Music {
  // audio: an <audio> element. load(id): resolves to an address it can play. busy(): 'speaking', 'listening', 'heard' or null.
  constructor(audio, { load = fetchTrack, busy = () => null, kept = null, hour = () => new Date().getHours() } = {}) {
    Object.assign(this, { audio, load, busy, kept, hour }); this.watchers = new Set();
    this.id = null; this.state = 'off'; this.message = ''; this.level = this.master = 1; this.t = 0; this.asked = 0; this.news = null; this.waiting = null; this.urls = new Map();
    const v = parseFloat(kept?.get('music-volume') ?? ''); this.volume = v >= 0 && v <= 1 ? v : 0.6;
    audio.preload = 'auto'; audio.addEventListener('ended', () => this.ended());
    // Something else stopped it, such as a keyboard's pause key or the system.
    audio.addEventListener('pause', () => { if (this.state === 'playing' && !audio.ended) this.set('paused'); });
    audio.addEventListener('play', () => { if (this.state === 'paused' && audio.src) { this.set('playing'); this.run(); } });
  }
  get track() { return byId[this.id] ?? null; }
  get playing() { return this.state === 'playing'; }
  get on() { return this.state === 'playing' || this.state === 'loading'; }
  watch(f) { this.watchers.add(f); return () => this.watchers.delete(f); }
  set(state, message = '') { this.state = state; this.message = message; for (const f of this.watchers) f(); }

  // With no track named: carries on with a paused one, or picks one to suit the hour.
  async play(id, by = 'them') {
    if (!byId[id]) id = this.id && this.state !== 'off' ? this.id : this.forNow();
    if (id === this.id && this.on) return true;
    const turn = ++this.asked, fresh = id !== this.id || this.state !== 'paused';
    this.id = id; this.news = { by, did: fresh ? 'put it on' : 'carried on with it' }; this.set('loading');
    try {
      if (fresh || !this.audio.src) {
        this.audio.pause(); const url = await this.address(id); if (turn !== this.asked) return false;
        this.audio.src = url; this.t = 0;
      }
      this.level = Math.min(this.level, this.goal()); this.mix(); await this.audio.play();
    } catch (e) {
      if (turn !== this.asked) return false;
      if (e?.name === 'NotAllowedError') { this.set('paused', 'Press Play to start it. The browser needs a click first.'); return false; }
      console.warn('music', id, e?.message); this.set('off', 'That track couldn’t be loaded. Try again in a moment.'); return false;
    }
    if (turn !== this.asked) return false;
    this.set('playing'); this.run();
    this.address(this.after(id)).catch(() => {}); // so the next one starts without a gap
    return true;
  }
  address(id) {
    if (!this.urls.has(id)) { const p = this.load(id); this.urls.set(id, p); p.catch(() => this.urls.delete(id)); }
    return this.urls.get(id);
  }
  pause(by = 'them') { if (!this.on) return; this.asked++; this.set('paused'); this.audio.pause(); this.news = { by, did: 'turned it off' }; clearTimeout(this.waiting); }
  toggle() { if (this.on) this.pause(); else this.play(); }
  next(by = 'them') { return this.play(this.after(this.id), by); }
  ended() {
    if (!this.playing) return;
    const wanted = this.wanted ?? this.after(this.id); this.wanted = null; const turn = this.asked;
    this.waiting = setTimeout(() => { if (turn === this.asked) this.play(wanted, 'itself'); }, 1200); // a breath between tracks
  }
  after(id) { return TRACKS[(TRACKS.findIndex(t => t.id === id) + 1) % TRACKS.length].id; }
  forNow() { const h = this.hour(); return h < 6 || h >= 22 ? 'rain-on-glass' : h < 11 ? 'salt-air' : h < 18 ? 'late-noodles' : 'low-lamp'; }
  // A place she and the user have gone to can line up a track that fits, but never starts music by itself.
  suggest(place) { const id = PLACES[place]; if (id && this.on && id !== this.id) this.wanted = id; }
  setVolume(v) { this.volume = clamp(v, 0, 1); this.kept?.set('music-volume', String(this.volume)); this.mix(); for (const f of this.watchers) f(); }

  setMaster(v) { this.master = clamp(v, 0, 1); this.mix(); } // the app's overall volume, on top of the music's own

  // Carries out a command from musicCommand(), or a tag she wrote. Returns whether it meant anything.
  act({ do: what, id }, by = 'them') {
    if (what === 'play') this.play(id, by); else if (what === 'stop') this.pause(by); else if (what === 'next') this.next(by);
    else if (what === 'louder' || what === 'quieter') { this.setVolume(this.volume + (what === 'louder' ? 0.2 : -0.2)); this.news = { by, did: `made it ${what}` }; }
    else if (what === 'dance') { if (!this.on) this.play('second-floor', by); } else return false;
    return true;
  }
  tag(text) {
    const t = text.replace(/^music:/, '').trim().toLowerCase(), what = { stop: 'stop', off: 'stop', pause: 'stop', next: 'next', louder: 'louder', quieter: 'quieter', play: 'play', on: 'play' }[t], id = named(t);
    return what || id ? this.act(what ? { do: what } : { do: 'play', id }, 'you') : false;
  }

  // ---- loudness ----
  // Lower while she speaks or the microphone is open, and nearly gone once the user is heard, so it doesn't blur their words.
  goal() { return Math.min({ speaking: 0.25, listening: 0.35, heard: 0.1 }[this.busy()] ?? 1, this.hushed ? 0.12 : 1); }
  hush(on) { this.hushed = on; } // for anything else in the room that needs to be heard, such as a film
  mix() { this.audio.volume = clamp(this.level * this.master * this.volume ** 1.6, 0, 1); }
  // Runs on a timer rather than with the 3D view, so it still works in a hidden tab or without one.
  run() { clearInterval(this.timer); let last = performance.now(); this.timer = setInterval(() => { const now = performance.now(); this.tick((now - last) / 1000); last = now; if (!this.playing) clearInterval(this.timer); }, 50); this.timer.unref?.(); }
  tick(dt) { const g = this.goal(); this.level += (g - this.level) * (1 - Math.exp(-dt * (g < this.level ? 9 : 1.6))); if (Math.abs(g - this.level) < 0.005) this.level = g; this.mix(); }

  // ---- what her body moves to ----
  now(dt = 0) {
    if (!this.playing || this.audio.ended) return null;
    const heard = this.audio.currentTime; this.t += dt; // the player reports its position in steps, so run on between them
    if (Math.abs(heard - this.t) > 0.15) this.t = heard; else this.t += (heard - this.t) * Math.min(1, dt * 4);
    const { bpm, mood } = this.track; return { bpm, beat: this.t * bpm / 60, energy: this.part().energy, mood };
  }
  part(at = this.audio.currentTime) { return this.track.parts.findLast(p => p.at <= at) ?? this.track.parts[0]; }

  // ---- what she knows ----
  describe() {
    const T = this.track, news = this.news; this.news = null;
    const who = news && { them: 'the user', you: 'you', itself: 'the player' }[news.by];
    let now = 'No music is playing.';
    if (T && this.on) {
      const at = this.state === 'loading' ? 0 : this.audio.currentTime, later = T.parts.find(p => p.at > at);
      now = `Playing now: “${T.title}”, ${T.about}. It is ${clock(at)} into ${clock(T.seconds)}. What can be heard at this moment: ${this.part(at).hear}.${later ? ` Coming up in ${Math.round(later.at - at)} seconds: ${later.hear}.` : ''}`;
    } else if (T && this.state === 'paused') now = `“${T.title}” is paused.`;
    if (news && news.by !== 'itself') now += ` Since your last message, ${who} ${news.did}.`;
    return `Music: the two of you can listen to music together, and you sway along to it. ${now}
You can put these on, and there is nothing else:
${TRACKS.map(t => `- ${t.id}: “${t.title}”, ${t.about}`).join('\n')}
- To start or change it, write [[music: late-noodles]] or another name from the list. There are also [[music: next]], [[music: stop]], [[music: louder]] and [[music: quieter]]. If you say you are putting something on, the tag must be there. These tags are never shown.
- When they ask for music or name a mood, pick the closest one and say which in a few words. Only change the music when they ask or agree. If something the user did just now is described above, it is already done, so don't write a tag for it.
- All of it is instrumental and was made for this app, so there are no singers, lyrics, artists or albums. If they ask for a song you don't have, say so and offer the nearest thing.
- You follow the music through these notes. Have a taste of your own and say what you like in it, but only mention sounds described here. Bring it up when it fits, not in every reply.`;
  }
}

async function fetchTrack(id) {
  const res = await fetch(`music/${id}.mp3`); if (!res.ok) throw new Error(`${res.status}`);
  return URL.createObjectURL(new Blob([await res.arrayBuffer()], { type: 'audio/mpeg' }));
}

// ---- the panel ----
export function musicPanel(music, button) {
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const title = el('h2'), about = el('p', { id: 'music-about' }), status = el('p', { id: 'music-status' });
  const play = el('button', { type: 'button', className: 'primary', onclick: () => music.toggle() }), next = el('button', { type: 'button', textContent: 'Next', onclick: () => music.next() });
  const volume = el('input', { type: 'range', id: 'music-volume', min: 0, max: 100, step: 1, oninput: () => music.setVolume(volume.value / 100) });
  const list = el('ul', {}, ...TRACKS.map(t => el('li', {}, el('button', { type: 'button', value: t.id, onclick: () => music.play(t.id) }, el('span', { textContent: t.title }), el('small', { textContent: sentence(t.about.split(';')[0]) })))));
  const panel = el('section', { id: 'music-panel', hidden: true }, title, about, status, el('div', { className: 'row' }, play, next, el('label', {}, 'Volume', volume)), list);
  status.setAttribute('role', 'status'); panel.setAttribute('aria-label', 'Music'); button.setAttribute('aria-controls', panel.id); (button.closest('#views') ?? button.parentElement).append(panel);
  const show = on => {
    panel.hidden = !on; button.setAttribute('aria-expanded', on); if (!on) return;
    const b = panel.parentElement.getBoundingClientRect(), below = b.top < innerHeight / 2; // the buttons sit at the top or the bottom, depending on the screen
    Object.assign(panel.style, below ? { top: `${b.bottom + 8}px`, bottom: 'auto', maxHeight: `${innerHeight - b.bottom - 24}px` } : { bottom: `${innerHeight - b.top + 8}px`, top: 'auto', maxHeight: `${b.top - 24}px` });
    panel.style.left = `${Math.max(12, Math.min(b.left, innerWidth - panel.offsetWidth - 12))}px`;
  };
  const draw = () => {
    const t = music.track; title.textContent = t ? t.title : 'Music'; about.textContent = t ? `${sentence(t.about)}.` : 'Pick something, or just ask her to put some on.';
    status.textContent = music.message || (music.state === 'loading' ? 'Loading…' : ''); status.hidden = !status.textContent;
    play.textContent = music.on ? 'Pause' : 'Play'; button.classList.toggle('playing', music.playing); if (document.activeElement !== volume) volume.value = Math.round(music.volume * 100);
    list.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.value === music.id && music.on));
  };
  button.setAttribute('aria-expanded', false); button.onclick = () => { show(panel.hidden); if (!panel.hidden) play.focus({ preventScroll: true }); };
  addEventListener('pointerdown', e => { if (!panel.hidden && !panel.contains(e.target) && !button.contains(e.target)) show(false); });
  panel.addEventListener('keydown', e => { if (e.key === 'Escape') { show(false); (button.checkVisibility() ? button : document.getElementById('open-more')).focus(); } });
  addEventListener('resize', () => show(!panel.hidden)); music.watch(draw); draw();
  return { show };
}
