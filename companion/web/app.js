import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Body } from './renderer/body.js';
import { dress, setTheScene } from './renderer/look.js';
import { LIBRARY, EXPRESSIONS, quickMatch } from './moves.js';
import { Mind, explain, opening } from './mind.js';
import { Voice, Reply, Ears, browserDictation, VOICES, explainMic } from './voice.js';

const CHARACTER_BYTES = 16962143;
const $ = id => document.getElementById(id), hot = window.claude?.hot;
const mind = new Mind();
let body = null, sending = false, voice = null, ears = null;
let talking = false, replying = false, turns = 0; // talking: the Talk button is on, so she listens again after each answer

// ---- 3D ----
const canvas = $('view');
const VIEWS = { face: [1.565, 0.78], half: [1.31, 1.85], full: [0.87, 3.8] };
let renderer, camera, controls, scene;
function setView(name) {
  const [y, d] = VIEWS[name], dx = body?.v['body.x'] ?? 0, dz = body?.v['body.z'] ?? 0;
  controls.target.set(dx, y, dz); camera.position.set(dx, y + 0.04, dz + d); controls.update();
  document.querySelectorAll('#views button').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === name));
}
async function download(url, progress) {
  const res = await fetch(url); if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const total = CHARACTER_BYTES, parts = []; let got = 0;
  for (const reader = res.body.getReader(); ;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; progress(Math.min(1, got / total)); }
  return new Blob(parts).text();
}
// The loader would fetch() the model's built-in data, which the security policy blocks, so decode it here and hand it over as a GLB.
function toGLB(gltf) {
  const raw = atob(gltf.buffers[0].uri.split(',')[1]); delete gltf.buffers[0].uri;
  const json = new TextEncoder().encode(JSON.stringify(gltf)), a = Math.ceil(json.length / 4) * 4, b = Math.ceil(raw.length / 4) * 4;
  const out = new Uint8Array(28 + a + b), view = new DataView(out.buffer);
  [0x46546c67, 2, out.length, a, 0x4e4f534a].forEach((v, i) => view.setUint32(i * 4, v, true));
  out.fill(32, 20, 20 + a).set(json, 20); view.setUint32(20 + a, b, true); view.setUint32(24 + a, 0x004e4942, true);
  for (let i = 0; i < raw.length; i++) out[28 + a + i] = raw.charCodeAt(i);
  return out.buffer;
}
async function start3D() {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  scene = new THREE.Scene(); setTheScene(scene, renderer);
  camera = new THREE.PerspectiveCamera(30, 1, 0.05, 40);
  controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.minDistance = 0.45; controls.maxDistance = 6; controls.maxPolarAngle = 1.62;

  const loader = new GLTFLoader();
  // Load textures through <img>, because the page's security policy may refuse the default route.
  loader.register(parser => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager); return { name: 'image-textures' }; });
  const { scene: model } = await loader.parseAsync(toGLB(JSON.parse(await download('character.json', f => { $('loading').textContent = `Loading her… ${Math.round(f * 100)}%`; }))), '');
  dress(model, renderer);
  scene.add(model); body = new Body(model); body.mood = 'warm';
  setView('half'); $('loading').hidden = true;
  const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  new ResizeObserver(size).observe(canvas); size();
  const timer = new THREE.Timer();
  renderer.setAnimationLoop(t => { if (window.__manual) return; timer.update(t); frame(timer.getDelta()); });
}
function frame(dt) { controls.update(); body.mouthShape = voice?.lips() ?? null; body.viewer = camera.position; body.update(dt); renderer.render(scene, camera); }
window.__test = { frame, setView, get body() { return body; }, get voice() { return voice; }, camera: () => camera, controls: () => controls, perform };
document.querySelectorAll('#views button').forEach(b => b.onclick = () => body && setView(b.dataset.view));

function perform(action, opts) {
  if (!body) return;
  if (action === 'STOP') body.stop(); else if (action === 'REST') body.relax(); else body.play(action, opts);
}

// ---- chat ----
const log = $('log');
function add(cls, text) { const p = document.createElement('p'); p.className = cls; p.textContent = text; log.append(p); log.scrollTop = log.scrollHeight; return p; }

// Splits streamed text into words to show and [[tags]] to act on, even when a tag arrives in pieces.
const LONG_TAG = /^\[\[(be|name|remember|forget):/;
function tagReader(onWords, onTag) {
  let buf = '';
  return (d, end) => {
    buf += d;
    for (;;) {
      const i = buf.indexOf('[[');
      if (i < 0) { const keep = !end && buf.endsWith('[') ? 1 : 0; onWords(buf.slice(0, buf.length - keep)); buf = buf.slice(buf.length - keep); return; }
      onWords(buf.slice(0, i)); buf = buf.slice(i);
      const j = buf.indexOf(']]');
      if (j < 0) {
        if (LONG_TAG.test(buf) && buf.length < 8000) { if (end) buf = ''; return; } // cut off part way: drop it rather than read it out
        if (end || buf.length > 500) { onWords(buf.slice(2)); buf = ''; } return;
      }
      onTag(buf.slice(2, j).trim()); buf = buf.slice(j + 2).replace(/^ /, '');
    }
  };
}
const strip = t => t.replace(/\[\[[\s\S]*?\]\] ?/g, '').trim();

// She has just met this person, so she speaks first and asks who they'd like her to be.
function greet() { mind.opening = mind.justMet ? opening(mind.person.name) : null; if (mind.opening) add('them', mind.opening); }

// Puts a change asked for in chat into use, says so, and lets it be undone.
function change(to) {
  const { name, personality } = mind.person, saved = mind.savePerson(to); showPerson(); syncSettings();
  document.querySelectorAll('#log .undo').forEach(b => b.remove());
  const line = add('note', mind.person.personality === personality ? `Her name is now ${mind.person.name}. ` : 'Her personality has changed. You can see it in Settings. ');
  const b = Object.assign(document.createElement('button'), { className: 'link undo', textContent: 'Undo' });
  b.onclick = async () => { const back = mind.savePerson({ name, personality }); showPerson(); syncSettings(); line.textContent = 'Changed back.'; if (!await back) line.textContent += ' This couldn’t be saved for your next visit.'; };
  line.append(b); log.scrollTop = log.scrollHeight;
  saved.then(ok => { if (!ok && b.isConnected) b.before('This couldn’t be saved for your next visit. '); });
}

async function send(spoken = false) {
  const text = $('input').value.trim();
  if (!text || sending) return;
  $('input').value = ''; grow(); add('me', text); note('');
  const speech = voice && mind.person.speaks !== false ? new Reply(voice) : null;
  if (voice && voice.state !== 'idle') voice.stop();
  const turn = ++turns, over = () => { if (turn === turns) { replying = false; resume(); } };
  const quick = quickMatch(text);
  if (quick) perform(quick);
  sending = replying = true; $('send').disabled = true; showTalk(); mind.aloud = !!speech;
  const bubble = add('them waiting', '…'); let started = false, commanded = !!quick;
  if (!quick) mind.readCommand(text).then(c => {
    if (!c) return;
    commanded = true; perform(c.action === 'stop' ? 'STOP' : c.action === 'rest' ? 'REST' : c.move);
  });
  const changes = [], read = tagReader(w => {
    if (!w || (!started && !w.trim())) return;
    if (!started) { started = true; bubble.className = 'them'; bubble.textContent = ''; w = w.trimStart(); }
    bubble.textContent += w; if (speech) speech.feed(w); else body?.say(w);
    if (log.scrollHeight - log.scrollTop - log.clientHeight < 160) log.scrollTop = log.scrollHeight;
  }, tag => {
    if (/^(remember|forget):/.test(tag)) { mind.memoryTag(tag); return; }
    if (/^(be|name):/.test(tag)) { changes.push(tag); return; } // applied once the whole reply has arrived
    if (LIBRARY[tag] && body && !commanded && !body.busy) perform(tag); // never cuts across something the user asked for
  });
  try {
    await mind.reply(text, d => read(d, false)); read('', true);
    if (started) { bubble.textContent = bubble.textContent.trimEnd(); if (speech) speech.end().then(r => { spoke(r, bubble); over(); }); } else bubble.remove();
    if (!started || !speech) queueMicrotask(over);
    const to = mind.changeFrom(changes); if (to) change(to);
  } catch (e) {
    bubble.remove(); talking = false; replying = false; add('note', explain(e)); if (!$('input').value) { $('input').value = text; grow(); }
  }
  sending = false; $('send').disabled = false; showTalk();
  $(spoken ? 'mic' : 'input').focus({ preventScroll: true });
}
function grow() { const i = $('input'); i.style.height = 'auto'; i.style.height = `${i.scrollHeight + 2}px`; }
$('input').oninput = () => { grow(); clearTimeout(resuming); if (ears && ears.state !== 'idle') ears.cancel(); };
$('input').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } };
$('form').onsubmit = e => { e.preventDefault(); send(); };

// ---- voice ----
const note = t => { $('voice-status').textContent = t; };
function spoke(result, bubble) {
  if (result === true || result === 'stopped') return;
  if (result === 'not_granted' || result === 'unavailable') { note('Her voice isn’t available right now.'); return; }
  if (result === 'rate_limited') note('She has talked a lot. Her voice will be back in a while.');
  const text = bubble.textContent, b = Object.assign(document.createElement('button'), { className: 'replay', textContent: 'Hear it' });
  b.onclick = () => { b.remove(); voice.say(text).then(r => spoke(r, bubble)); }; bubble.append(b);
}
function showSpeaks() { const on = mind.person.speaks !== false; $('speaks').setAttribute('aria-pressed', on); $('speaks').textContent = on ? 'Voice on' : 'Voice off'; }
async function startVoice() {
  const use = n => window.claude?.use?.(n).catch(() => null) ?? null;
  use('tts')?.then(tts => {
    if (!tts) return;
    voice = new Voice(tts); if (mind.person.voice in VOICES) voice.voice = mind.person.voice;
    voice.onState = s => { $('hush').hidden = s === 'idle'; showTalk(); if (s === 'idle') resume(); };
    $('set-voice').replaceChildren(...Object.entries(VOICES).map(([value, name]) => Object.assign(document.createElement('option'), { value, textContent: name })));
    showSpeaks(); $('speaks').hidden = $('voice').hidden = $('voice-settings').hidden = false;
  });
  // The browser's recognition can keep a conversation going. Dictation needs a press for each turn, so it is the fallback.
  const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  const [d, allowed] = await Promise.all([use('dictation'), use('permissions')?.then(p => p?.state?.('speech')).catch(() => null)]);
  if (window.claude && Recognition && allowed !== 'unavailable') engines.push(new Ears(browserDictation(Recognition, navigator.language), { patience: 60000 }));
  if (d) engines.push(new Ears(d));
  engines.forEach(connect); useEngine();
}

// ---- conversation ----
const engines = [], QUIET_LIMIT = 10 * 60 * 1000;
let resuming = 0, lastWords = 0, pressedAt = 0;
const paused = () => sending || replying || document.hidden || $('settings').open || (voice && voice.state !== 'idle') || !!$('input').value.trim();
function useEngine() { ears = engines[0] ?? null; $('mic').hidden = !ears; if (ears) { $('voice').hidden = false; $('speaks').hidden = !voice; } }
function showTalk() {
  if (!ears) return;
  $('mic').setAttribute('aria-pressed', talking); $('mic').textContent = talking ? 'Stop talking' : 'Talk';
  if (talking) note(ears.state === 'listening' ? 'Listening…' : ears.state === 'starting' ? 'Starting the microphone…' : sending ? 'Thinking…' : voice && voice.state !== 'idle' ? 'Speaking…' : '');
}
function connect(e) {
  e.onWords = w => { lastWords = Date.now(); if (talking && !e.cancelled) { $('input').value = w; grow(); } };
  e.onDone = w => {
    if (w) { $('input').value = w; send(true); return; }
    if (talking && Date.now() - lastWords > QUIET_LIMIT) { talking = false; showTalk(); note('The microphone turned off after ten quiet minutes.'); } else resume();
  };
  e.onState = (s, reason) => { if (e !== ears) return; if (reason === 'viewer_stopped') talking = false; showTalk(); };
}
async function listen() {
  const using = ears, began = Date.now();
  try { await using.start(); } catch (e) {
    if (!talking || e?.code === 'stopped' || e?.code === 'ended') return;
    if (e?.code === 'no_gesture') { talking = false; showTalk(); note('Press Talk to answer.'); $('mic').focus({ preventScroll: true }); return; }
    if (using.d.handsFree && engines.length > 1) {
      engines.shift(); useEngine();
      if (Date.now() - began < 1500 && Date.now() - pressedAt < 3000) { listen(); return; } // refused at once, with nothing asked: use the other way in the same press
      talking = false; showTalk(); note('Keeping the microphone on isn’t available here. Press Talk for each turn.'); return;
    }
    talking = false; if (e?.code === 'unavailable') { engines.shift(); useEngine(); } showTalk(); note(explainMic(e?.code));
  }
}
// Listens again once nothing is in the way. Called whenever something that was in the way ends.
function resume() { clearTimeout(resuming); if (talking) resuming = setTimeout(() => { if (talking && ears?.state === 'idle' && !paused()) listen(); }, 250); }
const hold = () => { if (ears && ears.state !== 'idle') { ears.cancel(); $('input').value = ''; grow(); } };
document.addEventListener('visibilitychange', () => { if (!talking) return; if (document.hidden) hold(); else resume(); });
$('settings').addEventListener('close', resume);
$('mic').onclick = () => {
  if (talking) { talking = false; clearTimeout(resuming); if (ears.state !== 'idle') ears.finish(); showTalk(); note(''); return; }
  talking = true; pressedAt = lastWords = Date.now();
  if (sending) { showTalk(); return; }
  if (voice && voice.state !== 'idle') voice.stop(); // talking over her stops her
  turns++; replying = false; showTalk(); listen();
};
$('hush').onclick = () => voice.stop();
$('speaks').onclick = () => { const on = mind.person.speaks === false; if (!on) voice.stop(); mind.savePerson({ speaks: on }); showSpeaks(); };
$('try-voice').onclick = () => {
  const saved = voice.voice; voice.voice = $('set-voice').value;
  voice.say(`Hi, I’m ${$('set-name').value.trim() || mind.person.name}. This is how I’d sound.`).then(r => { if (r !== true && r !== 'stopped') $('settings-error').textContent = 'That voice couldn’t be played. Wait a moment, then try again.'; });
  voice.voice = saved;
};

// ---- settings ----
function showMemories() {
  $('memories').replaceChildren(...(mind.memory.length ? [...mind.memory].reverse().map(m => {
    const li = document.createElement('li'), t = document.createElement('span'), b = document.createElement('button');
    t.textContent = m.text; b.type = 'button'; b.textContent = 'Forget'; b.setAttribute('aria-label', `Forget: ${m.text}`);
    b.onclick = () => mind.forget(m.id); li.append(t, b); return li;
  }) : [Object.assign(document.createElement('li'), { className: 'none', textContent: 'Nothing yet.' })]));
}
// What each field held when it was filled in, so a change made in chat or another tab is never overwritten by a stale field.
const FIELDS = { name: $('set-name'), personality: $('set-personality') }; let shown = {};
function syncSettings() {
  if (!$('settings').open) return;
  for (const [k, el] of Object.entries(FIELDS)) if (el.value === shown[k]) { el.value = mind.person[k]; shown[k] = el.value; }
}
function openSettings(saved) {
  hold();
  $('set-name').value = saved?.name ?? mind.person.name; $('set-personality').value = saved?.personality ?? mind.person.personality;
  shown = {}; for (const [k, el] of Object.entries(FIELDS)) { const typed = el.value; el.value = mind.person[k]; shown[k] = el.value; el.value = typed; }
  if (voice) $('set-voice').value = saved?.voice ?? voice.voice;
  $('settings-error').textContent = ''; $('clear').textContent = 'Erase chat and memories'; showMemories(); $('settings').showModal();
}
function showPerson() { $('name').textContent = mind.person.name; $('input').placeholder = `Message ${mind.person.name}`; }
$('open-settings').onclick = () => openSettings(); $('cancel').onclick = () => $('settings').close();
$('settings-form').onsubmit = async e => {
  e.preventDefault();
  if (voice) voice.voice = $('set-voice').value;
  const edited = { voice: voice?.voice };
  for (const [k, el] of Object.entries(FIELDS)) if (el.value !== shown[k]) edited[k] = el.value;
  const kept = await mind.savePerson(edited); showPerson();
  if (kept) $('settings').close(); else $('settings-error').textContent = 'This is in use now, but it could not be saved for your next visit.';
};
$('clear').onclick = async () => {
  const b = $('clear');
  if (b.textContent !== 'Click again to erase everything') { b.textContent = 'Click again to erase everything'; return; }
  if (await mind.clear()) { log.replaceChildren(); showMemories(); greet(); b.textContent = 'Erased'; } else $('settings-error').textContent = 'Not everything could be erased. Try again.';
};

// ---- start ----
async function start(saved) {
  if (saved?.draft) { $('input').value = saved.draft; grow(); }
  mind.onChange = () => { showPerson(); syncSettings(); if ($('settings').open) showMemories(); };
  hot?.snapshot?.(() => ({ draft: $('input').value, settings: $('settings').open ? { name: $('set-name').value, personality: $('set-personality').value, voice: $('set-voice').value } : null }));
  const scene3D = start3D().catch(e => { console.error(e); $('loading').textContent = 'The 3D view could not start in this browser. Text chat still works.'; });
  $('send').disabled = true; const ready = await mind.start(); $('send').disabled = false;
  startVoice(); showPerson(); const earlier = mind.history.map(m => [m.role === 'user' ? 'me' : 'them', strip(m.content)]).filter(m => m[1]);
  for (const m of earlier) add(...m);
  if (!ready.canChat) add('note', 'Chat needs a signed-in Claude account. Simple commands such as “wave” or “sit down” still work.');
  else if (!ready.canSave) add('note', 'Saved chats can’t be reached, so she won’t remember this visit.');
  greet();
  if (saved?.settings) openSettings(saved.settings);
  await scene3D; if (body && !earlier.length) perform('wave');
}
if (hot?.ready) hot.ready(start); else start(hot?.data);
