// Her voice and the viewer's microphone. The page never receives any sound: the platform speaks and listens,
// so the mouth is timed from the words and from how much of each line has been heard.
import { delivery } from './delivery.js';
import { withoutEcho } from './echo.js';

export const VOICES = { airy: 'Airy', buttery: 'Buttery', glassy: 'Glassy', rounded: 'Rounded' };

// ---- words to mouth shapes ----
const DIGITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const PAIRS = { th: 'TH', sh: 'CH', ch: 'CH', ph: 'FF', wh: 'U', ck: 'kk', ng: 'nn', qu: 'kk U', oo: 'U', ee: 'I', ea: 'I', ou: 'aa U', ow: 'aa U', oa: 'O', ai: 'E I', ay: 'E I', ey: 'E I', oi: 'O I', oy: 'O I', au: 'O', aw: 'O', ew: 'U', igh: 'aa I' };
const ONE = { a: 'aa', e: 'E', i: 'I', y: 'I', o: 'O', u: 'U', w: 'U', p: 'PP', b: 'PP', m: 'PP', f: 'FF', v: 'FF', t: 'DD', d: 'DD', k: 'kk', g: 'kk', c: 'kk', q: 'kk', x: 'kk SS', j: 'CH', s: 'SS', z: 'SS', n: 'nn', l: 'nn', r: 'RR' };
const VOWELS = { aa: 0.75, E: 0.6, I: 0.55, O: 0.75, U: 0.7 }; // how far each opens the mouth
const LONG = 105, SHORT = 70, COMMA = 190, STOP = 380;

// [{shape, at, ms}] at a normal pace; a null shape is a pause.
export function track(text) {
  const out = []; let at = 0;
  const put = (shape, ms) => { out.push({ shape, at, ms }); at += ms; };
  const words = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f’']/g, '').replace(/\d/g, d => ` ${DIGITS[d]} `);
  for (const [part] of words.matchAll(/[a-z]+|[.!?…]+|[,;:—–]+/g)) {
    if (!/[a-z]/.test(part)) { put(null, /[.!?…]/.test(part) ? STOP : COMMA); continue; }
    const w = part.length > 3 ? part.replace(/e$/, '') : part; // a final e is usually silent
    for (let i = 0; i < w.length;) {
      const n = [3, 2].find(k => PAIRS[w.slice(i, i + k)]) ?? 1;
      const shapes = n > 1 ? PAIRS[w.slice(i, i + n)] : w[i] === w[i - 1] ? '' : ONE[w[i]] ?? '';
      for (const s of shapes.split(' ').filter(Boolean)) put(s, s in VOWELS ? LONG : SHORT);
      i += n;
    }
  }
  while (out.length && !out.at(-1).shape) at -= out.pop().ms;
  return Object.assign(out, { total: at });
}

// Mouth weights at a moment. Neighbouring sounds overlap, as they do in real speech.
export function shapesAt(t, ms) {
  const out = {};
  for (const { shape, at, ms: len } of t) {
    if (!shape) continue;
    const d = Math.abs(ms - at - len / 2) / (len * 0.95);
    if (d < 1) out[shape] = Math.max(out[shape] ?? 0, (VOWELS[shape] ?? 0.8) * (0.5 + 0.5 * Math.cos(d * Math.PI)));
  }
  return out;
}

// ---- text to lines ----
// Emoji and typed faces are shown but never read out. One that ends a sentence leaves a full stop, so the next doesn't run on.
const SILENT = '(?:\\p{Extended_Pictographic}|\\p{Emoji_Modifier}|[\\u{1f1e6}-\\u{1f1ff}\\u{e0020}-\\u{e007f}\\u200d\\ufe0f\\u20e3]|(?<=^|\\s)(?:[:;=][\'-]?[)(DPp]|<3|\\^\\^|[xX]D)(?=$|[\\s.!?,]))';
const BETWEEN = new RegExp(`(?<=[\\p{L}\\p{N}])\\s*${SILENT}(?:\\s*${SILENT})*(?=\\s+\\p{Lu})`, 'gu'), ANY = new RegExp(SILENT, 'gu');
export const speakable = t => t.replace(BETWEEN, '.').replace(ANY, '').replace(/\s+/g, ' ').replace(/ (?=[.!?,…])/g, '').trim();
// Where the first full sentence ends, or 0 while it is still being written.
export function firstSentence(t, least = 12) { const m = new RegExp(`^[\\s\\S]{${least},}?(?:[.!?…؟।]["”’»)]*(?=\\s)|[。！？]+[」』”）)]*)`).exec(t); return m ? m[0].length : 0; }
// Whole sentences, grouped. Short lines keep the mouth in step, because each line starts afresh.
export function lines(text, min = 70, max = 1500) {
  const out = []; let line = '';
  for (const s of speakable(text).match(/[^.!?…؟।。！？]+[.!?…؟।。！？]*["”’»)」』）]*\s*|[.!?…؟।。！？]+\s*/g) ?? []) {
    line += s; if (line.length >= min || (line.length >= 12 && /(?:…|\.\.\.)\s*$/.test(line))) { out.push(line); line = ''; }
  }
  if (line) out.length && line.length < 25 ? out[out.length - 1] += line : out.push(line);
  return out.flatMap(l => l.match(new RegExp(`[\\s\\S]{1,${max}}(?=\\s|$)|[\\s\\S]{1,${max}}`, 'g'))).map(l => l.trim()).filter(l => /[\p{L}\p{N}]/u.test(l));
}

// ---- speaking ----
let lineId = 0;
export class Voice {
  constructor(tts, now = () => performance.now()) {
    this.tts = tts; this.now = now; this.state = 'idle'; this.voice = 'airy'; this.pace = 1; this.speed = 1; this.tracks = new Map(); this.at = null; this.said = this.last = ''; this.quietAt = -Infinity;
    this.onState = () => {};
    tts.onState(({ state, reason }) => { this.state = state; if (state === 'idle') { if (reason === 'completed' && this.at) this.learn(this.at); this.at = null; this.quietAt = this.now(); } this.onState(state, reason); });
    tts.onPosition(({ ms, id }) => {
      if (this.at && this.at.id !== id) this.learn(this.at);
      this.at = { id, ms, when: this.now() };
    });
  }
  // A finished line shows how fast this voice really talks.
  learn({ id, ms }) {
    const t = this.tracks.get(id); this.tracks.delete(id);
    if (t?.total > 800 && ms > 500) this.pace += (Math.min(1.8, Math.max(0.55, ms * t.rate / t.total)) - this.pace) * 0.5;
  }
  // Hands over text: `more` continues what she is already saying. Resolves true once spoken, else gives the reason.
  // `language` is the code of the text's language, when it is known. `mood` is how she feels about it, from delivery.js.
  async say(text, more = false, language = null, mood = null) {
    if (!more) this.said = this.last = '';
    const list = lines(text).map(l => {
      const id = `l${++lineId}`, how = delivery(l, { before: this.last, mood }); how.rate = Math.min(1.5, Math.max(0.7, how.rate * this.speed)); this.last = l;
      this.tracks.set(id, Object.assign(track(l), { rate: how.rate })); return { id, text: l, voice: this.voice, ...how, ...(language && { language }) };
    });
    if (!list.length) return true; this.said += ` ${text}`;
    try {
      await this.tts[more ? 'add' : 'speak'](list);
      if (this.at?.id === list.at(-1).id) this.learn(this.at);
      return true;
    } catch (e) { return e?.code ?? 'upstream_error'; } finally { for (const l of list) this.tracks.delete(l.id); }
  }
  // What she is saying, or has only just finished saying, which a microphone may still hear. Null once it is quiet.
  get saying() { return this.said && (this.state !== 'idle' || this.now() - this.quietAt < 1200) ? this.said : null; }
  stop() { return this.tts.stop().catch(() => {}); }
  // The mouth right now, or null when she is silent.
  lips() {
    if (this.state !== 'speaking' || !this.at) return null;
    const t = this.tracks.get(this.at.id); if (!t) return {};
    // Position arrives about ten times a second, so run on between reports, slightly early because lips lead sound.
    return shapesAt(t, (this.at.ms + Math.min(300, this.now() - this.at.when) + 60) * t.rate / this.pace);
  }
}

// Speaks a reply while it is still being written: the first sentence at once, the rest when it is complete.
export class Reply {
  constructor(voice, language = null, { least } = {}) { this.voice = voice; this.language = language; this.text = ''; this.parts = []; this.least = least; this.mood = null; } // least: the shortest first sentence worth saying by itself
  feed(words) {
    this.text += words;
    if (this.parts.length) return;
    const n = firstSentence(this.text, this.least);
    if (n) { this.parts.push(this.voice.say(this.text.slice(0, n), false, this.language, this.mood)); this.text = this.text.slice(n); }
  }
  // Resolves true, or the code of the first thing that went wrong.
  async end() {
    const began = this.parts.length > 0;
    if (began) { const early = await Promise.race([this.parts[0], Promise.resolve(null)]); if (early && early !== true) return early; }
    this.parts.push(this.voice.say(this.text, began, this.language, this.mood)); this.text = '';
    return (await Promise.all(this.parts)).find(r => r !== true) ?? true;
  }
}

// ---- listening ----
// The browser's own speech recognition, given the same shape as claude.ai's dictation. Unlike dictation it can
// start again without a click, which is what lets a conversation keep going.
export function browserDictation(Recognition, lang) {
  const on = { partial: () => {}, final: () => {}, state: () => {} };
  let hers = []; // for each stretch of speech heard while she was talking, what she was saying
  let rec = null, ended = null, state = 'idle';
  const set = (s, reason) => { state = s; on.state({ state: s, reason }); };
  const self = {
    handsFree: true, saying: () => null,
    onPartial: f => { on.partial = f; }, onFinal: f => { on.final = f; }, onState: f => { on.state = f; },
    start({ language = lang } = {}) {
      if (state !== 'idle') return Promise.resolve();
      rec = new Recognition(); Object.assign(rec, { continuous: true, interimResults: true, lang: language });
      let reason = 'ended', finish; hers = []; ended = new Promise(r => { finish = r; });
      set('starting');
      return new Promise((resolve, reject) => {
        rec.onstart = () => { if (state === 'starting') set('listening'); resolve(); };
        rec.onresult = e => {
          let guess = '';
          for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; hers[i] ??= self.saying(); const text = hers[i] ? withoutEcho(r[0].transcript, hers[i]) : r[0].transcript; if (r.isFinal) on.final({ text: ` ${text.trim()}` }); else guess += text; }
          on.partial({ text: guess });
        };
        rec.onerror = e => { reason = { 'no-speech': 'ended', aborted: 'stopped', 'not-allowed': 'not_granted', 'service-not-allowed': 'not_granted', 'language-not-supported': 'unavailable' }[e.error] ?? 'upstream_error'; };
        rec.onend = () => { rec = null; if (state === 'finishing') reason = 'stopped'; set('idle', reason); finish(); reject({ code: reason }); }; // ignored once started
        try { rec.start(); } catch { reason = 'upstream_error'; rec.onend(); }
      });
    },
    async stop() { if (!rec) return; set('finishing'); rec.stop(); await Promise.race([ended, new Promise(r => setTimeout(r, 3000))]); if (rec && state === 'finishing') { rec.abort(); await ended; } },
  };
  return self;
}

// Hears one turn: it ends by itself once the viewer has stopped talking.
export class Ears {
  constructor(dictation, { quiet = 1300, patience = 12000, language = () => null } = {}) {
    this.d = dictation; this.language = language; this.refused = new Set(); this.quiet = quiet; this.patience = patience; this.state = 'idle';
    this.onState = this.onWords = this.onDone = () => {};
    this.settled = this.guess = '';
    dictation.onPartial(({ text }) => { this.guess = text; if (text) this.heard(); });
    dictation.onFinal(({ text }) => { this.settled += text; this.guess = ''; if (text.trim()) this.heard(); });
    dictation.onState(({ state, reason }) => {
      this.state = state; if (state === 'listening') this.wait(this.patience);
      if (state === 'idle') clearTimeout(this.timer);
      this.onState(state, reason);
      if (state === 'idle' && ['ended', 'time_limit'].includes(reason) && !this.ending && !this.cancelled) this.onDone(this.words); // it closed by itself
    });
  }
  get words() { return (this.settled + (this.guess && this.settled && !/^\s/.test(this.guess) ? ' ' : '') + this.guess).trim(); }
  wait(ms) { clearTimeout(this.timer); this.timer = setTimeout(() => this.finish(), ms); }
  // Someone who stops on “and” or “um” hasn't finished.
  heard() { this.onWords(this.words); if (this.state === 'listening') this.wait(this.quiet + (/\b(?:and|but|or|so|because|the|a|to|um|uh|like|my|i)[,…]?$/i.test(this.words) ? 900 : 0)); }
  // Must be called straight from a click. Rejects with {code}.
  start() { this.settled = this.guess = ''; this.cancelled = false; const l = this.language(); this.using = l && !this.refused.has(l) ? l : null; return this.d.start(this.using ? { language: this.using } : undefined); }
  // Ends the turn and hands over the words.
  async finish() {
    clearTimeout(this.timer); if (this.ending) return; this.ending = true;
    try { await this.d.stop(); } catch { /* the words so far still count */ }
    this.ending = false; if (!this.cancelled) this.onDone(this.words); // with any last guess that never settled
  }
  cancel() { this.cancelled = true; clearTimeout(this.timer); return this.d.stop().catch(() => {}); }
}

export function explainMic(code) {
  switch (code) {
    case 'not_granted': return 'The microphone is blocked. You can allow it in this page’s Permissions menu, or keep typing.';
    case 'unavailable': return 'Voice input isn’t available for this account or language. You can keep typing.';
    case 'rate_limited': return 'The microphone is busy. Wait a moment, then try again.';
    case 'dismissed': case 'stopped': case 'viewer_stopped': case 'hidden': case 'no_gesture': return '';
    default: return 'The microphone stopped working. Try again, or keep typing.';
  }
}
