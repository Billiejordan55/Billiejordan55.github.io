// Mira on the desktop. She is drawn, moves, chats and remembers with the same code as in the browser; this file is the window around her.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Body } from '../renderer/body.js';
import { dress, setTheScene, keepPace } from '../renderer/look.js';
import { setFloor } from '../renderer/floor.js';
import { Film } from '../renderer/film.js';
import { LIBRARY, quickMatch } from '../moves.js';
import { Mind, opening } from '../../web/mind.js';
import { Voice, Reply, Ears } from '../../web/voice.js';
import { Talk } from '../../web/talk.js';
import { learnWords, fitToSound } from '../../web/lipsync.js';
import { moodOf } from '../../web/delivery.js';
import { code } from '../../web/language.js';
import { feeling } from '../feeling.js';
import { Holo, Lens, EFFECTS } from './holo.js';
import { complete, drawHer } from './extras.js';
import { localClaude, explain } from './local.js';
import { localVoice, localEars, speaks } from './sound.js';
import { Pace } from './pace.js';

const $ = id => document.getElementById(id), desk = window.desk, canvas = $('view'), log = $('log');
let settings = {}, hasKey = false, body = null, voice = null, talk = null, mind = null, sending = false, pointer = null;

// ---- 3D ----
let renderer, camera, scene, film, holo, lens; const pace = new Pace(), faceAt = new THREE.Vector3();
async function start3D() {
  renderer = new THREE.WebGLRenderer({ canvas, alpha: true, premultipliedAlpha: true, antialias: false });
  renderer.setPixelRatio(keepPace.fine = 2); // her window is small, so even an ordinary screen gets twice the dots: single hairs and her outline stay smooth
  renderer.setClearColor(0, 0);
  scene = new THREE.Scene(); setTheScene(scene, renderer, null, { room: false }); setFloor({ blocks: {}, seats: [], bounds: [-12, 12, -12, 12] }); // no furniture to walk round
  renderer.toneMappingExposure = 1.35;
  camera = new THREE.PerspectiveCamera(24, 1, 0.5, 20); lens = new Lens(camera); lens.view(settings.view);
  film = new Film(renderer, { clear: true }); holo = new Holo(scene);
  const { scene: model } = await new GLTFLoader().loadAsync('character.json');
  await complete(model); dress(model, renderer); scene.add(model); body = new Body(model); body.mood = 'warm';
  fetch('motions.json').then(r => r.ok ? r.json() : Promise.reject(new Error(r.status))).then(m => body.learn(m)).catch(e => console.warn('Recorded movement not loaded.', e));
  fetch('words.txt').then(r => r.ok ? r.text() : Promise.reject(new Error(r.status))).then(learnWords).catch(e => console.warn('Pronunciations not loaded.', e));
  const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setSize(w, h, false); lens.resize(w, h); };
  new ResizeObserver(size).observe(canvas); size(); $('loading').textContent = '';
  renderer.setAnimationLoop(t => { if (window.__manual) return; const dt = pace.step(t, busy()); if (dt) frame(dt); });
}
// Full speed while something is going on, and half as many pictures while she only stands there.
const busy = () => !!(pointer || drag || sending || body?.busy || voice && voice.state !== 'idle' || talk?.on || document.body.classList.contains('open'));
function frame(dt) {
  if (pace.full && !window.__manual) keepPace(renderer, dt);
  body.mouthShape = voice?.lips() ?? null; body.listening = talk?.ears?.state === 'listening' || document.activeElement === $('input') && !!$('input').value;
  const words = log.querySelector(document.body.classList.contains('open') ? 'p' : '.now:not(.old)'); lens.asideTo = !words ? 0 : document.body.dataset.side === 'left' ? 0.15 : -0.15;
  body.viewer = camera.position; body.update(dt); const walked = lens.update(dt, body); holo.update(dt, body, settings.effect);
  if (Math.abs(rest += walked) >= 1) { const px = Math.trunc(rest); rest -= px; desk.walk(px); }
  if (film.on) { film.print.uniforms.ghost.value = EFFECTS[settings.effect] ?? 0; film.print.uniforms.fade.value = lens.v.fade; }
  body.bones.Head.getWorldPosition(faceAt); drawHer({ scene, renderer, camera, film, body, hers: body.root, draw: () => film.render(scene, camera, faceAt.distanceTo(camera.position)) }); feel(dt);
}
let rest = 0;

// ---- is the pointer on her? ----
// The window lets clicks through wherever the picture is empty, so this looks at the picture itself, right after it is drawn.
const dots = new Uint8Array(9 * 9 * 4); let lately = 0, moved = false, held = null;
function solidAt({ x, y }) {
  const e = document.elementFromPoint(x, y); if (e && e !== canvas && e !== document.body && e !== document.documentElement) return !(e === log);
  const gl = renderer?.getContext(); if (!gl || !body) return false; const k = canvas.width / canvas.clientWidth;
  renderer.setRenderTarget(null); gl.readPixels(Math.round(x * k) - 4, canvas.height - Math.round(y * k) - 4, 9, 9, gl.RGBA, gl.UNSIGNED_BYTE, dots);
  for (let i = 3; i < dots.length; i += 4) if (dots[i] > 90) return true; return false;
}
function feel(dt) {
  lately += dt; if (drag || !pointer || (!moved && lately < 0.15)) return; lately = 0; moved = false;
  const now = solidAt(pointer); if (now !== held) desk.solid(held = now);
}
desk.onPointer(p => { pointer = p; moved = true; if (!p && held !== false && !drag) desk.solid(held = false); wake(); });

// ---- moving, turning and resizing her ----
let drag = null;
canvas.addEventListener('pointerdown', e => { if (e.button === 1) e.preventDefault(); canvas.setPointerCapture(e.pointerId); drag = { button: e.button, x: e.screenX, y: e.screenY, last: e.screenX, far: false }; });
canvas.addEventListener('pointermove', e => {
  if (!drag) return;
  if (!drag.far && Math.hypot(e.screenX - drag.x, e.screenY - drag.y) > 4) { drag.far = true; if (drag.button === 0) desk.drag({ x: drag.x, y: drag.y }); }
  if (drag.far && drag.button !== 0) lens.turn(e.screenX - drag.last); drag.last = e.screenX;
});
const drop = e => {
  if (!drag) return; const d = drag; drag = null; if (d.far && d.button === 0) desk.drag(null);
  if (!d.far && e.type === 'pointerup') { if (d.button === 2) desk.menu(); else if (d.button === 0) open(!document.body.classList.contains('open')); }
};
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, drop);
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => { e.preventDefault(); desk.size(Math.exp(Math.max(-150, Math.min(150, -e.deltaY)) * 0.0008)); }, { passive: false });
desk.onSide(s => { document.body.dataset.side = s; });

function perform(m) { if (!body) return; if (m === 'STOP') body.stop(); else if (m === 'REST') body.relax(); else body.play(m); }

// ---- chat ----
function open(on) {
  document.body.classList.toggle('open', on); $('form').hidden = !on; wake();
  if (on) { desk.focus(); $('input').focus(); fitForm(); log.scrollTop = log.scrollHeight; } else if (talk?.on) talk.press();
}
const fitForm = () => document.body.style.setProperty('--form', `${$('form').offsetHeight}px`);
addEventListener('keydown', e => { if (e.key === 'Escape') open(false); });
// With the chat closed, only her latest words show, and they fade once there has been time to read them.
let fading = null;
function wake() { const p = log.querySelector('.now'); if (!p) return; p.classList.remove('old'); clearTimeout(fading); fading = setTimeout(() => { if (pointer || sending || voice && voice.state !== 'idle') wake(); else p.classList.add('old'); }, 6000 + p.textContent.length * 55); }
function add(cls, text) {
  const p = document.createElement('p'); p.className = cls; p.textContent = text; log.append(p); while (log.children.length > 80) log.firstChild.remove();
  if (cls !== 'me') { log.querySelectorAll('.now').forEach(o => o.classList.remove('now')); p.classList.add('now'); wake(); } log.scrollTop = log.scrollHeight; return p;
}
function withButton(p, label, f) { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: label, onclick: () => f(b) }); p.append(document.createElement('br'), b); return p; }
const trouble = e => { const p = add('note', explain(e)); if (['no_key', 'bad_key', 'no_model', 'sampling_disabled'].includes(e?.code)) withButton(p, 'Open Settings', () => desk.openSettings()); };

// Splits streamed text into words to show and [[tags]] to act on, even when a tag arrives in pieces.
const LONG = /^\[\[(be|name|remember|forget|done|in|language|open|do|go|room|wear):/;
function tagReader(onWords, onTag) {
  let buf = '';
  return (d, end) => {
    buf += d;
    for (;;) {
      const i = buf.indexOf('[[');
      if (i < 0) { const keep = !end && buf.endsWith('[') ? 1 : 0; onWords(buf.slice(0, buf.length - keep)); buf = buf.slice(buf.length - keep); return; }
      onWords(buf.slice(0, i)); buf = buf.slice(i); const j = buf.indexOf(']]');
      if (j < 0) { if (LONG.test(buf) && buf.length < 8000) { if (end) buf = ''; return; } if (end || buf.length > 500) { onWords(buf.slice(2)); buf = ''; } return; }
      onTag(buf.slice(2, j).trim()); buf = buf.slice(j + 2).replace(/^ /, '');
    }
  };
}
const strip = t => t.replace(/\[\[[\s\S]*?\]\] ?/g, '').trim();

async function send() {
  const text = $('input').value.trim(); if (!text || sending) return;
  $('input').value = ''; grow(); add('me', text); const f = feeling(text); if (f) body?.feel(f.look, f.strength);
  const quick = quickMatch(text); if (quick) { perform(quick); mind.lastMove = `the ready-made move ${quick}`; }
  if (!hasKey) { if (!quick) trouble({ code: 'no_key' }); return; }
  if (voice?.state !== 'idle') voice?.stop();
  let speech = voice && settings.speaks ? new Reply(voice) : null; const answered = talk?.sent() ?? (() => {}); let speaking = null, started = false, commanded = !!quick;
  sending = true; $('send').disabled = true; mind.aloud = !!speech; const bubble = add('them waiting', '…');
  if (!quick) mind.readCommand(text, body?.describe()).then(c => { if (c) { commanded = true; perform(c.action === 'stop' ? 'STOP' : c.action === 'rest' ? 'REST' : c.move); } });
  const changes = [], read = tagReader(w => {
    if (!w || (!started && !w.trim())) return;
    if (!started) { started = true; bubble.classList.remove('waiting'); bubble.textContent = ''; w = w.trimStart(); }
    bubble.textContent += w; if (speech) speech.feed(w); else body?.say(w); log.scrollTop = log.scrollHeight; wake();
  }, tag => {
    if (/^(remember|forget|done|language):/.test(tag)) return; // mind.reply() deals with these
    if (/^open:/.test(tag)) { desk.openSettings(); return; }
    if (/^(do|go|room|wear):/.test(tag)) return; // only in the browser version
    if (/^in:/.test(tag)) { const l = code(tag.slice(3)); if (l) { bubble.lang = l; if (speech && speaks(l)) speech.language = l; else speech = null; } return; } // in other languages she only writes
    if (speech) speech.mood = moodOf(tag) ?? speech.mood;
    if (/^face_/.test(tag)) { body?.feel(tag.slice(5), 0.85, 30); return; }
    if (/^(be|name):/.test(tag)) changes.push(tag); else if (LIBRARY[tag] && body && !commanded && !body.busy) perform(tag);
  });
  try {
    await mind.reply(text, d => read(d, false)); read('', true);
    if (started) { bubble.textContent = bubble.textContent.trimEnd(); if (speech) speaking = speech.end().then(spoke); } else bubble.remove();
    const to = mind.changeFrom(changes); if (to) change(to);
  } catch (e) { bubble.remove(); talk?.off(); trouble(e); if (!$('input').value) { $('input').value = text; grow(); } }
  sending = false; $('send').disabled = false; Promise.resolve(speaking).then(answered); wake();
}
function change(to) {
  const { name, personality } = mind.person; mind.savePerson(to);
  withButton(add('note', mind.person.personality === personality ? `My name is now ${mind.person.name}.` : 'My personality has changed.'), 'Undo', b => { mind.savePerson({ name, personality }); b.parentElement.textContent = 'Changed back.'; });
}
function grow() { const i = $('input'); i.style.height = 'auto'; i.style.height = `${i.scrollHeight + 2}px`; fitForm(); }
$('input').oninput = () => { grow(); talk?.typed(); };
$('input').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } };
$('form').onsubmit = e => { e.preventDefault(); send(); };

// She has just met this person, or they have been away a while: she speaks first.
async function greet() {
  if (!hasKey || sending) return;
  if (mind.justMet) { if (!mind.opening) add('them', mind.opening = opening(mind.person.name)); return; }
  if (!mind.cameBack || mind.looking) return;
  const line = await mind.welcomeBack(); if (!line) return; add('them', line);
  if (voice && settings.speaks && voice.state === 'idle' && speaks(mind.language)) { const s = new Reply(voice, mind.language); s.feed(line); s.end().then(spoke); } else body?.say(line);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) greet(); else { voice?.stop(); talk?.pause(); } });

// ---- voice ----
let quietly = false;
function spoke(r) { if (r === true || r === 'stopped' || quietly) return; quietly = true; add('note', 'My voice isn’t working on this PC right now, so I’ll write instead.'); }
function startVoice(can) {
  if (can.canSpeak) {
    voice = new Voice(localVoice(desk, { onSound: (id, samples, rate) => { // the sound is here before it plays, so her lips can follow it exactly
      const t = voice.tracks.get(id); if (t && !t.fitted) voice.tracks.set(id, Object.assign(fitToSound(t, samples, rate), { rate: 1 }));
    } }));
    voice.voice = settings.voice; voice.onState = s => { $('hush').hidden = s === 'idle'; showTalk(); if (s === 'idle') talk?.resume(); };
  }
  if (!can.canHear || !navigator.mediaDevices) return;
  talk = new Talk([new Ears(localEars(desk), { patience: 60000 })], {
    voice: () => voice, blocked: () => sending || document.hidden || !!$('input').value.trim(),
    draft: w => { $('input').value = w; grow(); }, send: w => { $('input').value = w; send(); }, show: showTalk,
  });
  $('mic').hidden = false;
}
function showTalk() {
  if (!talk) return; $('mic').setAttribute('aria-pressed', talk.on); $('mic').textContent = talk.on ? 'End talk' : 'Talk';
  $('voice-status').textContent = /in this page’s Permissions/.test(talk.status) ? 'Windows is blocking the microphone. Allow it for desktop apps in Windows Settings, under Privacy, Microphone.' : talk.status; fitForm();
}
$('mic').onclick = () => { if (hasKey) talk.press(); else trouble({ code: 'no_key' }); };
$('hush').onclick = () => voice.stop();

// ---- from the menu and the settings window ----
desk.onAct((what, x) => { if (what === 'perform') perform(x); if (what === 'open') open(true); if (what === 'note') add('note', x); });
desk.onSettings(async (s, key) => {
  settings = s; lens?.view(s.view); if (voice) voice.voice = s.voice; if (!s.speaks) voice?.stop();
  if (key !== undefined && key !== hasKey) { hasKey = key; mind.sample = hasKey ? await window.claude.use('sample') : null; if (hasKey) { log.querySelectorAll('.note').forEach(n => n.remove()); greet(); } }
});
const showName = () => { document.title = mind.person.name; $('input').placeholder = `Message ${mind.person.name}`; };

(async () => {
  const st = await desk.state(); ({ settings, hasKey } = st); document.body.dataset.side = st.side;
  window.claude = localClaude(desk, { docs: st.docs, hasKey: () => hasKey }); mind = new Mind(); mind.onChange = showName;
  const drawn = start3D().catch(async e => { console.error(e); if (!await desk.badLook()) $('loading').textContent = 'She couldn’t be drawn. Update the graphics driver, then open the app again.'; });
  await mind.start(); showName(); startVoice(st);
  for (const m of mind.history) { const t = strip(m.content); if (t) add(m.role === 'user' ? 'me' : 'them', t); } log.querySelectorAll('.now').forEach(o => o.classList.remove('now'));
  await drawn; if (body && !mind.history.length) perform('wave');
  if (hasKey) greet(); else withButton(add('note', 'Hi, I’m Mira. Drag me anywhere, scroll to resize me and right-click for more. To talk with me, add a Claude API key.'), 'Open Settings', () => desk.openSettings());
})();
window.__test = { frame, open, perform, solidAt, pace, get body() { return body; }, get voice() { return voice; }, get talk() { return talk; }, get mind() { return mind; }, lens: () => lens, film: () => film, renderer: () => renderer, settings: () => settings, set: s => { settings = { ...settings, ...s }; lens.view(settings.view); } };
