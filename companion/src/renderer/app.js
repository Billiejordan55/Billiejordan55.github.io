import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Body } from './body.js';
import { LIBRARY, EXPRESSIONS, quickMatch } from '../moves.js';

const $ = id => document.getElementById(id), api = window.companion;
let body = null, st = null, sending = false;

// ---- 3D ----
const canvas = $('view');
const VIEWS = { face: [1.6, 0.75], half: [1.36, 1.95], full: [0.9, 3.9] };
let renderer, camera, controls, scene;
function setView(name) {
  const [y, d] = VIEWS[name], dx = body?.v['body.x'] ?? 0, dz = body?.v['body.z'] ?? 0;
  controls.target.set(dx, y, dz); camera.position.set(dx, y + 0.04, dz + d); controls.update();
  document.querySelectorAll('#views button').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === name));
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

  const { scene: model } = await new GLTFLoader().loadAsync('character.glb');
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
function frame(dt) { controls.update(); body.viewer = camera.position; body.update(dt); renderer.render(scene, camera); }
window.__test = { frame, setView, get body() { return body; }, camera: () => camera, controls: () => controls, perform, LIBRARY, info: () => renderer.info };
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
      if (j < 0) { if (end || buf.length > 60) { onWords(buf.slice(2)); buf = ''; } return; }
      onTag(buf.slice(2, j).trim()); buf = buf.slice(j + 2).replace(/^ /, '');
    }
  };
}
const strip = t => t.replace(/\[\[[^\]]*\]\] ?/g, '').trim();

let onDelta = null;
api.onText(d => onDelta?.(d));
api.onMemory(m => { st.memory = m; if ($('settings').open) showMemories(); });

async function send() {
  const text = $('input').value.trim();
  if (!text || sending) return;
  $('input').value = ''; grow(); add('me', text);
  const quick = quickMatch(text);
  if (quick) perform(quick);
  if (!st.hasKey) { if (!quick) add('note', 'Add a Claude API key in Settings to chat. Simple commands such as “wave” or “sit down” work without one.'); return; }
  sending = true; $('send').disabled = true;
  const bubble = add('them waiting', '…'); let started = false, commanded = !!quick;
  if (!quick) api.command(text).then(c => {
    if (!c) return;
    commanded = true; perform(c.action === 'stop' ? 'STOP' : c.action === 'rest' ? 'REST' : c.move);
  });
  const read = tagReader(w => {
    if (!w || (!started && !w.trim())) return;
    if (!started) { started = true; bubble.className = 'them'; bubble.textContent = ''; w = w.trimStart(); }
    bubble.textContent += w; body?.say(w);
    if (log.scrollHeight - log.scrollTop - log.clientHeight < 160) log.scrollTop = log.scrollHeight;
  }, tag => {
    if (!LIBRARY[tag] || !body) return;
    if (tag.startsWith('face_') && EXPRESSIONS[tag.slice(5)]) { if (body.busy) return; }
    if (!commanded && !body.busy) perform(tag); // never cuts across something the user asked for
  });
  onDelta = d => read(d, false);
  const r = await api.chat(text); onDelta = null;
  if (r.ok) read('', true); else { bubble.remove(); add('note', r.error); if (!$('input').value) { $('input').value = text; grow(); } }
  if (r.ok && !started) bubble.remove();
  sending = false; $('send').disabled = false; $('input').focus();
}
function grow() { const i = $('input'); i.style.height = 'auto'; i.style.height = `${i.scrollHeight + 2}px`; }
$('input').oninput = grow;
$('input').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } };
$('form').onsubmit = e => { e.preventDefault(); send(); };

// ---- settings ----
function showMemories() {
  $('memories').replaceChildren(...(st.memory.length ? [...st.memory].reverse().map(m => {
    const li = document.createElement('li'), t = document.createElement('span'), b = document.createElement('button');
    t.textContent = m.text; b.type = 'button'; b.textContent = 'Forget'; b.setAttribute('aria-label', `Forget: ${m.text}`);
    b.onclick = async () => { st = await api.forget(m.id); showMemories(); }; li.append(t, b); return li;
  }) : [Object.assign(document.createElement('li'), { className: 'none', textContent: 'Nothing yet.' })]));
}
function openSettings() {
  $('key').value = ''; $('key-state').textContent = st.hasKey ? 'A key is set. Leave this empty to keep it.' : 'Needed for conversation. It is stored encrypted on this PC.';
  $('set-name').value = st.settings.name; $('set-personality').value = st.settings.personality; $('set-model').value = st.settings.chatModel;
  $('settings-error').textContent = ''; $('clear').textContent = 'Erase chat and memories'; showMemories(); $('settings').showModal();
}
function showState() { $('name').textContent = st.settings.name; document.title = st.settings.name; $('input').placeholder = `Message ${st.settings.name}`; }
$('open-settings').onclick = openSettings; $('cancel').onclick = () => $('settings').close(); $('get-key').onclick = () => api.openKeys();
$('settings-form').onsubmit = async e => {
  e.preventDefault();
  const had = st.hasKey, r = await api.settings({ key: $('key').value, name: $('set-name').value, personality: $('set-personality').value, chatModel: $('set-model').value });
  st = r; showState();
  if (!r.kept) { $('settings-error').textContent = 'This PC could not encrypt the key, so it will be forgotten when the app closes.'; $('key').value = ''; return; }
  $('settings').close(); if (!had && st.hasKey) log.querySelectorAll('.note').forEach(n => n.remove());
};
$('clear').onclick = async () => {
  if ($('clear').textContent !== 'Click again to erase everything') { $('clear').textContent = 'Click again to erase everything'; return; }
  st = await api.clear(); log.replaceChildren(); showMemories(); $('clear').textContent = 'Erased';
};

(async () => {
  st = await api.state(); showState();
  for (const m of st.history) add(m.role === 'user' ? 'me' : 'them', strip(m.content));
  if (!st.hasKey) add('note', 'Add a Claude API key in Settings to start talking. You can already try commands such as “wave”, “cross your arms” or “dance”.');
  try { await start3D(); if (!st.history.length) perform('wave'); }
  catch (e) { console.error(e); $('loading').textContent = 'The 3D view could not start. Update the graphics driver, then reopen the app. Text chat still works.'; }
})();
