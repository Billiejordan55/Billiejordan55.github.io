// The phone's own built-in voice, for phones where claude.ai's voice isn't offered. It has the same shape as the `tts` that voice.js uses, so her lips and the buttons work as usual.
// The names are women's voices that iPhones, Android and computers ship with, best first. Nothing is downloaded.
const NAMES = /karen|matilda|catherine|samantha|ava|allison|zoe|serena|kate|moira|tessa|fiona|victoria|google uk english female|google us english|sonia|natasha|jenny|aria|zira|hazel|susan|am[eé]lie|audrey|anna|helena|m[oó]nica|paulina|alice|luciana|joana|kyoko|yuna|tingting|meijia|milena|female/i;
const base = tag => (tag || '').replace('_', '-').toLowerCase();
export function pickVoice(voices, language, home = 'en') {
  const want = base(language || home), kin = want.split('-')[0], near = base(home).startsWith(kin) ? base(home) : want;
  const score = v => (base(v.lang) === want ? 4 : 0) + (base(v.lang) === near ? 2 : 0) + (NAMES.test(v.name) ? 5 : 0) + (/premium|enhanced|natural/i.test(`${v.name} ${v.voiceURI ?? ''}`) ? 3 : 0) - (/compact|eloquence/i.test(v.voiceURI ?? '') ? 1 : 0);
  return voices.filter(v => base(v.lang).split('-')[0] === kin).sort((a, b) => score(b) - score(a))[0] ?? null;
}

export function phoneVoice(synth, Utterance, { home = 'en', now = () => performance.now() } = {}) {
  const on = { state: () => {}, position: () => {} }; let state = 'idle', queue = [], live = null, beat = 0, wait = 0, guard = 0;
  const set = (s, reason) => { if (s === state) return; state = s; on.state({ state: s, reason }); };
  const settle = (line, code) => { const j = line.job; if (j.done) return; if (code) { j.done = true; j.reject({ code }); } else if (!--j.left) { j.done = true; j.resolve(); } };
  const clear = code => { const lines = [...(live ? [live.line] : []), ...queue]; live = null; queue = []; clearInterval(beat); clearTimeout(wait); clearTimeout(guard); for (const l of lines) settle(l, code); };
  function next() {
    clearInterval(beat); clearTimeout(guard); const line = queue.shift(); if (!line) { set('idle', 'completed'); return; }
    const u = new Utterance(line.text), voice = pickVoice(synth.getVoices(), line.language, home), run = live = { line, u, from: 0 }; // `live` also keeps the utterance from being thrown away while it plays, which would lose its end
    if (voice) u.voice = voice; u.lang = voice?.lang ?? line.language ?? home; u.rate = line.rate ?? 1; u.pitch = 1.05;
    u.onstart = () => { if (live !== run) return; clearTimeout(guard); run.from = now(); set('speaking'); on.position({ ms: 0, id: line.id }); beat = setInterval(() => on.position({ ms: now() - run.from, id: line.id }), 100); };
    const over = code => { if (live !== run) return; clearInterval(beat); clearTimeout(guard); live = null; if (code) { clear(code); settle(line, code); set('idle', code); } else { settle(line); next(); } };
    u.onend = () => over(); u.onerror = e => over(e.error === 'not-allowed' ? 'no_gesture' : 'unavailable');
    const go = () => { synth.speak(u); guard = setTimeout(() => { if (live === run) { synth.cancel(); over('unavailable'); } }, 6000); }; // some phones refuse without a word
    if (line.gapBeforeMs && state === 'speaking') wait = setTimeout(go, line.gapBeforeMs); else go();
  }
  const add = lines => new Promise((resolve, reject) => {
    const job = { left: lines.length, resolve, reject, done: false }; if (!lines.length) { resolve(); return; }
    queue.push(...lines.map(l => ({ ...l, job }))); if (!live) next();
  });
  const stop = async (reason = 'stopped') => { const was = live || queue.length; clear('stopped'); if (was || synth.speaking) synth.cancel(); set('idle', reason); };
  return { onState: f => { on.state = f; }, onPosition: f => { on.position = f; }, add, speak: lines => { stop(); return add(lines); }, stop: () => stop() };
}
