import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Body } from './renderer/body.js';
import { LIBRARY, EXPRESSIONS, quickMatch } from './moves.js';
import { Mind, explain } from './mind.js';
import { Voice, Reply, Ears, VOICES, explainMic } from './voice.js';

const CHARACTER_BYTES = 16806607;
const $ = id => document.getElementById(id), hot = window.claude?.hot;
const mind = new Mind();
let body = null, sending = false, voice = null, ears = null;

// ---- 3D ----
const canvas = $('view');
const VIEWS = { face: [1.6, 0.75], half: [1.36, 1.95], full: [0.9, 3.9] };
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
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  scene = new THREE.Scene(); scene.background = new THREE.Color('#1d2027'); scene.fog = new THREE.Fog('#1d2027', 5, 11);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.3;
  camera = new THREE.PerspectiveCamera(30, 1, 0.05, 40);
  controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.minDistance = 0.45; controls.maxDistance = 6; controls.maxPolarAngle = 1.62;
  const light = (color, power, x, y, z, shadow) => {
    const l = new THREE.SpotLight(color, power, 0, 0.6, 0.7); l.position.set(x, y, z); l.target.position.set(0, 1, 0); scene.add(l, l.target);
    if (shadow) { l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -0.0002; l.shadow.normalBias = 0.012; l.shadow.camera.near = 1; l.shadow.camera.far = 8; l.shadow.radius = 5; }
  };
  light('#ffe2c8', 27, 1.7, 2.7, 2.7, true); light('#a9c4ff', 9, -2.6, 1.8, 1.8); light('#ffb27d', 36, -1.6, 2.6, -2.4); light('#8fb0ff', 26, 2, 2.4, -2.4);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(12, 64), new THREE.MeshStandardMaterial({ color: '#3a3532', roughness: 0.75 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(24, 9), new THREE.MeshStandardMaterial({ color: '#4a4e5a', roughness: 0.95 })); wall.position.set(0, 4.5, -3.2);
  scene.add(floor, wall);

  const loader = new GLTFLoader();
  // Load textures through <img>, because the page's security policy may refuse the default route.
  loader.register(parser => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager); return { name: 'image-textures' }; });
  const { scene: model } = await loader.parseAsync(toGLB(JSON.parse(await download('character.json', f => { $('loading').textContent = `Loading her… ${Math.round(f * 100)}%`; }))), '');
  model.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true; o.frustumCulled = false;
    for (const t of ['map', 'normalMap']) if (o.material[t]) o.material[t].anisotropy = 8;
    const n = o.material.name;
    if (n.includes('body')) { o.material = Object.assign(new THREE.MeshPhysicalMaterial(), { map: o.material.map, name: n, roughness: 0.52, specularIntensity: 0.55, sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color('#c4694e') }); }
    if (n.includes('high-poly')) { o.material.roughness = 0.12; o.material.color.set('#c9d2cf'); o.castShadow = false; }
    if (n.includes('eyebrow') || n.includes('eyelash')) { o.material.color.set('#20130d'); o.material.roughness = 0.9; o.castShadow = false; }
  });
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
function tagReader(onWords, onTag) {
  let buf = '';
  return (d, end) => {
    buf += d;
    for (;;) {
      const i = buf.indexOf('[[');
      if (i < 0) { const keep = !end && buf.endsWith('[') ? 1 : 0; onWords(buf.slice(0, buf.length - keep)); buf = buf.slice(buf.length - keep); return; }
      onWords(buf.slice(0, i)); buf = buf.slice(i);
      const j = buf.indexOf(']]');
      if (j < 0) { if (end || buf.length > 500) { onWords(buf.slice(2)); buf = ''; } return; }
      onTag(buf.slice(2, j).trim()); buf = buf.slice(j + 2).replace(/^ /, '');
    }
  };
}
const strip = t => t.replace(/\[\[[^\]]*\]\] ?/g, '').trim();


async function send(spoken = false) {
  const text = $('input').value.trim();
  if (!text || sending) return;
  $('input').value = ''; grow(); add('me', text); note('');
  const speech = voice && mind.person.speaks !== false ? new Reply(voice) : null;
  if (voice && voice.state !== 'idle') voice.stop();
  const quick = quickMatch(text);
  if (quick) perform(quick);
  sending = true; $('send').disabled = $('mic').disabled = true; mind.aloud = !!speech;
  const bubble = add('them waiting', '…'); let started = false, commanded = !!quick;
  if (!quick) mind.readCommand(text).then(c => {
    if (!c) return;
    commanded = true; perform(c.action === 'stop' ? 'STOP' : c.action === 'rest' ? 'REST' : c.move);
  });
  const read = tagReader(w => {
    if (!w || (!started && !w.trim())) return;
    if (!started) { started = true; bubble.className = 'them'; bubble.textContent = ''; w = w.trimStart(); }
    bubble.textContent += w; if (speech) speech.feed(w); else body?.say(w);
    if (log.scrollHeight - log.scrollTop - log.clientHeight < 160) log.scrollTop = log.scrollHeight;
  }, tag => {
    if (/^(remember|forget):/.test(tag)) { mind.memoryTag(tag); return; }
    if (LIBRARY[tag] && body && !commanded && !body.busy) perform(tag); // never cuts across something the user asked for
  });
  try {
    await mind.reply(text, d => read(d, false)); read('', true);
    if (started) { bubble.textContent = bubble.textContent.trimEnd(); if (speech) speech.end().then(r => spoke(r, bubble)); } else bubble.remove();
  } catch (e) {
    bubble.remove(); add('note', explain(e)); if (!$('input').value) { $('input').value = text; grow(); }
  }
  sending = false; $('send').disabled = $('mic').disabled = false;
  $(spoken ? 'mic' : 'input').focus({ preventScroll: true }); // after talking, the space bar starts the next turn
}
function grow() { const i = $('input'); i.style.height = 'auto'; i.style.height = `${i.scrollHeight + 2}px`; }
$('input').oninput = () => { grow(); if (ears && ears.state !== 'idle') ears.cancel(); };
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
    voice.onState = s => { $('hush').hidden = s === 'idle'; };
    $('set-voice').replaceChildren(...Object.entries(VOICES).map(([value, name]) => Object.assign(document.createElement('option'), { value, textContent: name })));
    showSpeaks(); $('speaks').hidden = $('voice').hidden = $('voice-settings').hidden = false;
  });
  use('dictation')?.then(d => {
    if (!d) return;
    ears = new Ears(d);
    ears.onWords = w => { if (!ears.cancelled) { $('input').value = w; grow(); } };
    ears.onDone = w => { if (w) { $('input').value = w; send(true); } else note('I didn’t hear anything.'); };
    ears.onState = (s, reason) => {
      $('mic').setAttribute('aria-pressed', s !== 'idle'); $('mic').textContent = s === 'idle' ? 'Talk' : 'Done';
      note({ starting: 'Starting the microphone…', listening: 'Listening…', finishing: '' }[s] ?? (reason === 'stopped' ? '' : explainMic(reason)));
      if (reason === 'unavailable') $('mic').hidden = true;
    };
    $('voice').hidden = $('mic').hidden = false; $('speaks').hidden = !voice;
  });
}
$('mic').onclick = () => {
  if (ears.state !== 'idle') { ears.finish(); return; }
  if (voice && voice.state !== 'idle') voice.stop(); // talking over her stops her
  ears.start().catch(e => note(explainMic(e?.code)));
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
function openSettings(saved) {
  $('set-name').value = saved?.name ?? mind.person.name; $('set-personality').value = saved?.personality ?? mind.person.personality;
  if (voice) $('set-voice').value = saved?.voice ?? voice.voice;
  $('settings-error').textContent = ''; $('clear').textContent = 'Erase chat and memories'; showMemories(); $('settings').showModal();
}
function showPerson() { $('name').textContent = mind.person.name; $('input').placeholder = `Message ${mind.person.name}`; }
$('open-settings').onclick = () => openSettings(); $('cancel').onclick = () => $('settings').close();
$('settings-form').onsubmit = async e => {
  e.preventDefault();
  if (voice) voice.voice = $('set-voice').value;
  const kept = await mind.savePerson({ name: $('set-name').value, personality: $('set-personality').value, voice: voice?.voice }); showPerson();
  if (kept) $('settings').close(); else $('settings-error').textContent = 'This is in use now, but it could not be saved for your next visit.';
};
$('clear').onclick = async () => {
  const b = $('clear');
  if (b.textContent !== 'Click again to erase everything') { b.textContent = 'Click again to erase everything'; return; }
  if (await mind.clear()) { log.replaceChildren(); showMemories(); b.textContent = 'Erased'; } else $('settings-error').textContent = 'Not everything could be erased. Try again.';
};

// ---- start ----
async function start(saved) {
  if (saved?.draft) { $('input').value = saved.draft; grow(); }
  mind.onChange = () => { showPerson(); if ($('settings').open) showMemories(); };
  hot?.snapshot?.(() => ({ draft: $('input').value, settings: $('settings').open ? { name: $('set-name').value, personality: $('set-personality').value, voice: $('set-voice').value } : null }));
  const scene3D = start3D().catch(e => { console.error(e); $('loading').textContent = 'The 3D view could not start in this browser. Text chat still works.'; });
  $('send').disabled = true; const ready = await mind.start(); $('send').disabled = false;
  startVoice(); showPerson(); const earlier = mind.history.map(m => [m.role === 'user' ? 'me' : 'them', strip(m.content)]).filter(m => m[1]);
  for (const m of earlier) add(...m);
  if (!ready.canChat) add('note', 'Chat needs a signed-in Claude account. Simple commands such as “wave” or “sit down” still work.');
  else if (!ready.canSave) add('note', 'Saved chats can’t be reached, so she won’t remember this visit.');
  if (saved?.settings) openSettings(saved.settings);
  await scene3D; if (body && !earlier.length) perform('wave');
}
if (hot?.ready) hot.ready(start); else start(hot?.data);
