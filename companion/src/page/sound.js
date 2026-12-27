// Her voice and the microphone, in the shape that web/voice.js expects from claude.ai. The speaking and listening happen in speech.js.
export const VOICES = { 4: 'Gentle and soft-spoken', 0: 'Calm and low', 1: 'Bright and playful', 3: 'Crisp and confident', 2: 'Clear announcer' };

// The languages her voice can speak. With no language known, it is English.
export const speaks = l => !l || ['en', 'ko', 'es', 'pt', 'fr'].includes(l.split('-')[0]);

// Lines are worked out one ahead, so there is no gap between them.
export function localVoice(desk, { context = () => new AudioContext(), onSound = () => {} } = {}) {
  let ctx = null, queue = [], run = 0, state = 'idle', playing = null, tick = null, n = 0; const made = new Map(), on = { state: () => {}, position: () => {} };
  const set = (s, reason) => { if (s !== state || reason) { state = s; on.state({ state: s, reason }); } };
  desk.onSpeech(m => {
    if (m.kind === 'said') { made.get(m.id)?.resolve(m); made.delete(m.id); }
    if (m.kind === 'gone' || m.kind === 'error') { for (const w of made.values()) w.reject({ code: 'upstream_error' }); made.clear(); }
  });
  const make = line => line.sound ??= new Promise((resolve, reject) => { const id = `s${++n}`; made.set(id, { resolve, reject }); desk.speech({ kind: 'say', id, text: line.text, voice: +line.voice || 0, speed: line.rate ?? 1, lang: line.language?.split('-')[0] ?? 'en' }); }).then(s => { onSound(line.id, s.samples, s.rate); return s; });
  const play = (line, sound) => new Promise(done => {
    ctx ??= context(); ctx.resume?.(); const b = ctx.createBuffer(1, sound.samples.length, sound.rate); b.copyToChannel(sound.samples, 0);
    const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); const from = ctx.currentTime, total = b.duration * 1000;
    const at = () => Math.min(total, Math.max(0, (ctx.currentTime - from - (ctx.outputLatency || 0)) * 1000));
    const end = () => { clearInterval(tick); playing = null; on.position({ ms: total, id: line.id }); done(); };
    s.onended = end; playing = { stop: () => { clearInterval(tick); s.onended = null; try { s.stop(); } catch { /* already over */ } playing = null; done(); } };
    s.start(); set('speaking'); on.position({ ms: 0, id: line.id }); tick = setInterval(() => on.position({ ms: at(), id: line.id }), 50);
  });
  async function go() {
    const mine = run; let bad = null, spoken = false;
    while (queue.length && mine === run) {
      const line = queue[0];
      try { const sound = make(line); if (queue[1]) make(queue[1]).catch(() => {}); const s = await sound; if (mine !== run) return; if (line.gapBeforeMs && spoken) await new Promise(r => setTimeout(r, line.gapBeforeMs)); if (mine !== run) return; spoken = true; await play(line, s); }
      catch (e) { bad = e; }
      if (mine !== run) return; queue.shift(); if (bad) { for (const l of [line, ...queue]) l.done.reject(bad); queue = []; break; } line.done.resolve();
    }
    if (mine === run) set('idle', bad ? 'error' : 'completed');
  }
  const add = list => {
    const waits = list.map(l => { const line = { ...l }; const p = new Promise((resolve, reject) => { line.done = { resolve, reject }; }); queue.push(line); return p; });
    if (state === 'idle') { set('loading'); go(); } return Promise.all(waits);
  };
  const stop = async () => { run++; const left = queue; queue = []; playing?.stop(); if (state !== 'idle') set('idle', 'stopped'); for (const l of left) l.done.reject({ code: 'stopped' }); };
  return { onState: f => { on.state = f; }, onPosition: f => { on.position = f; }, speak: list => { stop(); return add(list); }, add, stop };
}

// The microphone is open only between start() and stop(), and its sound goes no further than this PC.
export function localEars(desk) {
  const on = { partial: () => {}, final: () => {}, state: () => {} }; let state = 'idle', close = null, begun = null, shut = null, run = 0;
  const set = (s, reason) => { state = s; on.state({ state: s, reason }); };
  desk.onSpeech(m => {
    if (m.kind === 'ready') begun?.(); if (m.kind === 'deaf') shut?.();
    if (m.kind === 'talking' && state === 'listening') on.partial({ text: '…' });
    if (m.kind === 'heard' && ['listening', 'finishing'].includes(state)) on.final({ text: ` ${m.text}` });
    if ((m.kind === 'gone' || m.kind === 'error') && state !== 'idle') { shut?.(); close?.(); set('idle', 'upstream_error'); }
  });
  return {
    handsFree: true, onPartial: f => { on.partial = f; }, onFinal: f => { on.final = f; }, onState: f => { on.state = f; },
    async start() {
      if (state !== 'idle') return; const mine = ++run; set('starting');
      const ready = new Promise(r => { begun = r; }); desk.speech({ kind: 'listen' }); let stream;
      const fail = code => { set('idle', code); throw { code }; };
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }); }
      catch (e) { if (mine === run && state !== 'idle') fail(e.name === 'NotAllowedError' ? 'not_granted' : 'no_microphone'); return; }
      const ctx = new AudioContext({ sampleRate: 16000 }); close = () => { close = null; stream.getTracks().forEach(t => t.stop()); ctx.close(); };
      await ctx.audioWorklet.addModule('worklet.js'); await ready;
      if (mine !== run || state !== 'starting') { close?.(); return; }
      const tap = new AudioWorkletNode(ctx, 'tap', { numberOfOutputs: 0 }); tap.port.onmessage = e => { if (state === 'listening') desk.speech({ kind: 'hear', samples: e.data }); };
      ctx.createMediaStreamSource(stream).connect(tap); set('listening');
    },
    async stop() {
      if (state === 'idle') return; const was = state; run++; close?.();
      if (was === 'listening') { set('finishing'); const end = new Promise(r => { shut = r; }); desk.speech({ kind: 'deaf' }); await Promise.race([end, new Promise(r => setTimeout(r, 4000))]); shut = null; on.partial({ text: '' }); } // a noise that turned out to hold no words
      if (state !== 'idle') set('idle', 'stopped');
    },
  };
}
