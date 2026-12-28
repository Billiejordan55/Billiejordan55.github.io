import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Body } from './renderer/body.js';
import { dress, setTheScene, keepPace, reflect } from './renderer/look.js';
import { Film } from './renderer/film.js';
import { LEVEL } from './renderer/quality.js';
import { canUnpack, unpack, unpackMotions } from './renderer/unpack.js';
import { fitPhone, Stick } from './touch.js';
import { phoneVoice } from './phonevoice.js';
import { loadDog, Petting, askOfDog, DOG_ACTS } from './renderer/dog.js';
import { alsoHere, touchRoom, watchRoom } from './renderer/room.js';
import { setBlock, roomOf } from './renderer/floor.js';
import { PLACE } from './renderer/cards.js';
import { FollowCamera } from './renderer/camera.js';
import { You, EMOTES, askedToWalk } from './renderer/you.js';
import { LIBRARY, EXPRESSIONS, quickMatch } from './moves.js';
import { feeling } from './feeling.js';
import { Mind, explain, opening, dayPart } from './mind.js';
import { COMPANIONS, FIRST, bring, madeOnes } from './companions.js';
import { Select } from './select.js';
import { Create } from './create.js';
import { Store } from './shop.js';
import { code, hearing } from './language.js';
import { learnWords } from './lipsync.js';
import { validDay, dayName } from './recall.js';
import { Voice, Reply, Ears, browserDictation, VOICES } from './voice.js';
import { Talk } from './talk.js';
import { PLACES, Places, place, onPlace } from './renderer/places.js';
import { OUT, whereTo } from './outings.js';
import { Adventure } from './adventure.js';
import { SPOTS, roomName, roomRules, whichRoom, askedToSit } from './rooms.js';
import { Table } from './table.js';
import { Activities } from './activities.js';
import { React } from './react.js';
import { Wallet } from './wallet.js';
import { setUp as setUpAchievements } from './achievements.js';
import { GOODS, slotOf, sceneNamed, surroundings } from './goods.js';
import { FIRST_OUTFIT, clothesRules, hasOutfit, outfitNamed, outfitNow, outfitOf, packFor, putOn } from './clothes.js';
import { Wardrobe } from './renderer/wardrobe.js';
import { Stage } from './renderer/props.js';
import { Photo } from './photo.js';
import { moodOf } from './delivery.js';
import { Wiring } from './wiring.js';
import { Music, musicCommand, musicPanel } from './music.js';
import { Groove } from './renderer/groove.js';
import { Record } from './renderer/record.js';

// How English words are said, for her lips. Until it arrives, or without it, they follow spelling rules.
fetch('words.txt').then(r => r.ok ? r.text() : Promise.reject(new Error(`words.txt: ${r.status}`))).then(learnWords).catch(e => console.warn('Pronunciations not loaded.', e));
const small = LEVEL.small && canUnpack(); // phones download smaller copies, made by avatar/pack-phone.py
const CHARACTER_BYTES = small ? 3434525 : 20307019; // Mira's
const MADE_BYTES = small ? 2236325 : 3143534; // the body everyone made in the creator shares, see maker/body.py
const $ = id => document.getElementById(id), hot = window.claude?.hot;
const mind = new Mind(), wallet = new Wallet({ slotOf }), achievements = setUpAchievements($, wallet);
const did = (what, id) => dispatchEvent(new CustomEvent('companion:did', { detail: { what, id } })); // see achievements.js
mind.surroundings = () => [clothesRules(wallet), place.id === 'home' && you ? roomRules(roomOf(you.them), you.spot && roomOf(you.spot)) : '', surroundings(wallet, Date.now(), place.id === 'home', mind.who), adventure?.describe() ?? ''].filter(Boolean).join('\n\n');
const isMira = () => mind.who === FIRST; // anyone else was made by the user, see create.js
let body = null, wardrobe = null, stage = null, you = null, sending = false, voice = null, talk = null, table = null, music = null, doing = null, wiring = null;

// ---- screens ----
// Screen names double as address hashes, so no element may have one as its id, or the browser scrolls the page to it.
const SCREENS = { chat: 'chat-page', store: 'store-page', memories: 'memories-page', profile: 'profile-page', options: 'options-page' }; // `settings` is a name claude.ai keeps for itself
const upright = matchMedia('(max-width: 640px), (max-width: 860px) and (orientation: portrait)');
const sideways = matchMedia('(min-width: 641px) and (max-height: 500px) and (orientation: landscape)');
const kept = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* it just won't be remembered */ } } };
let screen = 'welcome', entered; const inside = new Promise(r => { entered = r; });
// The screens before the app itself: the welcome page, choosing who to be with, and making someone.
const front = (s = screen) => ['welcome', 'select', 'create'].includes(s);
function go(to) {
  if (!SCREENS[to] && !front(to)) to = 'chat';
  screen = document.body.dataset.view = to;
  if (front(to)) music?.pause(); for (const id of ['nav', 'views', 'chat-page', 'stage']) $(id).inert = to === 'select' || to === 'create' && id !== 'stage';
  achievements.opened(to);
  if (to !== 'chat' && talk?.on) talk.press(); // the conversation ends when they leave it
  if (to !== 'store') store.close();
  for (const id of Object.values(SCREENS).slice(1)) $(id).hidden = SCREENS[to] !== id;
  document.querySelectorAll('#nav button').forEach(b => { if (b.dataset.go === (to === 'options' && !$('nav-settings').getClientRects().length ? 'profile' : to)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  if (to === 'chat') { document.querySelector('[data-go=chat]').classList.remove('new'); $('log').scrollTop = $('log').scrollHeight; }
  if (!front(to)) { kept.set('entered', '1'); entered(); if (location.hash.slice(1) !== to && (location.hash || to !== 'chat')) location.hash = to; }
  if (to === 'options') wiring?.shown();
  aim();
}
document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
$('do').onclick = () => { go('chat'); doing.showMenu(); };
$('play').onclick = () => { if (table.open && screen === 'chat') { table.leave(); return; } go('chat'); table.start(); };
document.querySelectorAll('[data-enter]').forEach(b => b.onclick = () => { go('select'); select.open(); });
$('leave').onclick = () => { kept.set('entered', ''); go('welcome'); };
addEventListener('hashchange', () => { if (!front() && location.hash.slice(1) !== screen) go(location.hash.slice(1)); });
function fold(on) { document.body.classList.toggle('folded', on); $('fold').textContent = on ? 'Show chat' : 'Hide chat'; $('fold').setAttribute('aria-pressed', on); $('log').scrollTop = $('log').scrollHeight; kept.set('folded', on ? '1' : ''); aim(); }
$('fold').onclick = () => fold(!document.body.classList.contains('folded'));

// The canvas fills the window, and she is framed in whatever part of it the current screen leaves clear.
let follow = null, photo = null;
function aim() {
  if (screen === 'create') return; // it has a camera of its own
  if (photo?.on) { photo.aim(); return; }
  const w = innerWidth, h = innerHeight, box = id => $(id).getBoundingClientRect(), folded = document.body.classList.contains('folded');
  let [left, right, top, bottom] = [0, w, 0, h];
  if (front()) { const b = $('welcome').firstElementChild.getBoundingClientRect(); if (upright.matches) bottom = b.top + 20; else left = Math.min(b.right, w * 0.6); }
  else {
    const b = box(SCREENS[screen]);
    if (upright.matches) { top = screen === 'chat' ? box('views').top : 0; bottom = screen === 'chat' ? (onCall ? b.top : folded ? box('form').top - 40 : b.top + 40) : b.top; if (screen === 'chat' && (table?.open || doing?.on)) bottom = box(table?.open ? 'table' : 'doing').top; }
    else { left = box('nav').right; if (screen !== 'chat' || !folded) right = b.left; if (screen === 'chat' && (table?.open || doing?.on)) { if (sideways.matches) right = box(table?.open ? 'table' : 'doing').left; else bottom = box(table?.open ? 'table' : 'doing').top; } }
  }
  document.body.style.setProperty('--panel-top', `${h - box('chat-page').top}px`);
  if (follow) follow.inset = { left, top, right: w - right, bottom: h - bottom };
  document.body.style.setProperty('--mid-x', `${(left + right) / 2}px`); document.body.style.setProperty('--mid-y', `${(top + bottom) / 2}px`);
}

// ---- 3D ----
const canvas = $('view');
// How to walk is shown until they have walked once, and never again on this device.
if (kept.get('walked')) $('hint').hidden = true;
function walked() { $('hint').classList.add('done'); kept.set('walked', '1'); }
// The Claude app lays a round sound button of its own over the bottom right corner, so the bar leaves that corner free.
document.body.classList.toggle('in-app', /; wv\)|\bClaude\//.test(navigator.userAgent) || (/iPhone|iPad/.test(navigator.userAgent) && !/Safari\//.test(navigator.userAgent)));
let renderer, camera, scene, film, places = null;
async function download(url, total, progress) {
  const res = await fetch(url); if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const parts = []; let got = 0;
  for (const reader = res.body.getReader(); ;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; progress(Math.min(1, got / total)); }
  return new Blob(parts).text();
}
const loader = new GLTFLoader();
// Load textures through <img>, because the page's security policy may refuse the default route.
loader.register(parser => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager); return { name: 'image-textures' }; });
const BODY_FILE = `maker/body${small ? '-phone' : ''}.json`, motions = () => fetch(small ? 'motions-phone.json' : 'motions.json').then(r => r.ok ? r.json() : Promise.reject(new Error(`motions.json: ${r.status}`))).then(m => small ? unpackMotions(m) : m);
// The loader would fetch() the model's built-in data, which the security policy blocks, so decode it here and hand it over as a GLB.
async function toGLB(gltf) {
  let raw; if (gltf.packed) raw = (await unpack(gltf)).data; else { raw = Uint8Array.from(atob(gltf.buffers[0].uri.split(',')[1]), c => c.charCodeAt(0)); delete gltf.buffers[0].uri; }
  const json = new TextEncoder().encode(JSON.stringify(gltf)), a = Math.ceil(json.length / 4) * 4, b = Math.ceil(raw.length / 4) * 4;
  const out = new Uint8Array(28 + a + b), view = new DataView(out.buffer);
  [0x46546c67, 2, out.length, a, 0x4e4f534a].forEach((v, i) => view.setUint32(i * 4, v, true));
  out.fill(32, 20, 20 + a).set(json, 20); view.setUint32(20 + a, b, true); view.setUint32(24 + a, 0x004e4942, true);
  out.set(raw, 28 + a);
  return out.buffer;
}
let gotRenderer; const drawing = new Promise(r => { gotRenderer = r; });
async function start3D() {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, keepPace.max));
  scene = new THREE.Scene(); film = new Film(renderer); gotRenderer(renderer);
  const kit = mind.known.then(who => who !== FIRST && import('./renderer/maker.js').then(m => m.openKit(renderer, 'maker/', small).then(k => [m.Made, k]))); kit.catch(() => {});
  const hers = mind.known.then(who => who === FIRST ? [`character${small ? '-phone' : ''}.json`, CHARACTER_BYTES] : [BODY_FILE, MADE_BYTES]).then(([url, size]) => download(url, size, f => { $('loading').textContent = `Loading her… ${Math.round(f * 100)}%`; }));
  setTheScene(scene, renderer, hers);
  camera = new THREE.PerspectiveCamera(30, 1, 0.05, 40);
  follow = new FollowCamera(camera, canvas, scene); watchRoom(() => follow.subject);

  const { scene: model } = await loader.parseAsync(await toGLB(JSON.parse(await hers)), '');
  const made = await kit; let look = null;
  if (made) { look = new made[0](made[1], model, renderer); dress(model, renderer); await look.wear(COMPANIONS[mind.who].look); look.stand(); } else dress(model, renderer);
  scene.add(model, new THREE.Group().add(record.disc)); record.disc.parent.userData.home = true; body = new Body(model); body.mood = 'warm'; follow.body = body; table.attach(body, scene, renderer, follow);
  you = new You({ scene, renderer, camera, canvas, follow, her: body, playing: what => !front() && (what === 'seen' || !sheet() && !table.open), onWalk: () => walked(),
    load: async kind => { const r = await fetch(`you/${kind}${small ? '-phone' : ''}.json`); if (!r.ok) throw new Error(`you/${kind}.json: ${r.status}`); return (await loader.parseAsync(await toGLB(await r.json()), '')).scene; },
    recordings: async kind => { const r = await fetch(`you/${kind}-motions${small ? '-phone' : ''}.json`); if (!r.ok) throw new Error(`you/${kind}-motions.json: ${r.status}`); return small ? unpackMotions(await r.json()) : r.json(); } });
  you.stepAside(table.open); doing.attach({ body, scene, camera, canvas, you, follow });
  wardrobe = new Wardrobe(model, renderer, look ? { shapes: 'maker/wardrobe/' } : {}); wardrobe.small = LEVEL.small; wardrobe.ready = async ms => { look?.worn(ms); const g = new THREE.Group(); g.add(...ms); await renderer.compileAsync(g, camera, scene).catch(() => {}); g.remove(...ms); };
  stage = new Stage(scene, camera); stage.body = body; stage.people = () => [body, you.body]; stage.rename(mind.person.name); store.dress();
  react = new React({ scene, camera, canvas, body, you, doing, perform, stage: () => stage, things: () => doing.things, dog: () => dog, music: () => music, fuss: tellDog, speak: aside, write: remarkOn,
    ready: () => screen === 'chat' && !table.open && !photo?.on && !places?.going && doing.on !== 'draw', quiet: () => sending || onCall || !!talk?.call || (voice && voice.state !== 'idle'), english: () => !mind.language || /^en/.test(mind.language),
    think: (what, where) => mind.notice(what, where), noted: (what, line) => mind.noted(what, line) }); you.first = e => react.click(e);
  // Her recorded movement arrives after she does. Until then she moves with computed motion.
  motions().then(m => body.learn(m)).catch(e => console.warn('Recorded movement not loaded.', e));
  loadDog(scene, renderer).then(d => { dog = d; petting = new Petting(d, body); you.others.push(d); $('see-dog').hidden = false; }).catch(e => console.warn('Ruby could not be loaded.', e));
  $('loading').hidden = true;
  adventure = doing.adventure = new Adventure({ you, body, follow, film, scene, dog: () => dog, wallet, say: line => { remarkOn(line); aside(line); }, aside, note: t => add('note', t), did: (what, id) => dispatchEvent(new CustomEvent('companion:did', { detail: { what, id } })), name: () => mind.person.name }); adventure.board = () => doing.start('board'); react.more = () => adventure.world ? [...adventure.world.horses.map((horse, i) => ({ item: { id: `horse-${i}`, tip: adventure.riding.riding ? 'Get off' : 'Ride', act: () => adventure.riding.toggle() }, horse })), ...adventure.things.all.map(ball => ({ item: ball.item, ball }))] : [];
  places = new Places({ scene, renderer, camera, body, cover, atHome: [home => { if (!home) { if (table.open) table.leave(); if (doing.on) doing.end(false); } stage.home(home); }] });
  const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setSize(w, h, false); aim(); follow.resize(w, h); };
  new ResizeObserver(size).observe(canvas); size();
  // A phone may throw the picture away while the page is in the background. three.js brings back everything but the reflections.
  canvas.addEventListener('webglcontextrestored', () => { reflect(scene, renderer); renderer.shadowMap.needsUpdate = true; if (places.home) { places.home.environment = scene.environment; goOut('home'); } });
  if (LEVEL.small) keepPace.ease = () => { const q = film.quality; if (q.contact) q.contact = false; else if (q.samples > 2) q.samples = 2; else q.blur = 0; };
  new Stick($('stick'), (x, y) => you.steer(x, y), () => walked());
  wiring.picture({ renderer, scene, film, follow, you });
  const timer = new THREE.Timer();
  renderer.setAnimationLoop(t => { if (window.__manual || creator.on || wiring.skips(t)) return; timer.update(t); const dt = timer.getDelta(); frame(dt); wiring.drew(dt); });
}
const STOOL = { ...PLACE.seat, z: PLACE.seat.z - 0.42, high: PLACE.seat.y, id: 'stool', by: 'at the card table' }; // where they stand before sitting down on it
function frame(dt) { if (!window.__manual) keepPace(renderer, dt); body.mouthShape = voice?.lips() ?? null; body.listening = talk?.ears?.state === 'listening' && !talk.speaking || document.activeElement === $('input') && !!$('input').value; if (you.body) you.body.listening = !!body.mouthShape; if (you.aside && table.cards?.shown > 0.98) you.sitAt(STOOL); you.update(dt); if (dog) dogFrame(dt); react?.before(dt); photo?.ready(); table.before(dt, !!(photo?.on && photo.pose)); doing.before(dt, !!(photo?.on && photo.pose)); adventure?.before(dt); body.music = music.now(dt); if (scenePlaying && !body.busy) nextInScene(); body.update(dt); groove.update(body, photo?.on && photo.pose ? null : body.music, dt); record.update(dt, music.playing, music.track); table.after(dt); doing.after(dt); adventure?.after(dt); places?.update(dt); follow.update(dt); stage.tick(dt); react?.after(dt); draw(); }
// Ruby, her dog. She arrives after everything else, and the page works without her.
let dog = null, petting = null, glance = { at: 9, until: 0 }; const PAWS = [['finger_L', 0.07], ['finger_R', 0.07], ['toe_L', 0.07], ['toe_R', 0.07], ['torso', 0.17]], spotAt = new THREE.Vector3();
function dogWorld() {
  const hips = body.bones.Hips.getWorldPosition(new THREE.Vector3()), eyes = camera.position, dx = eyes.x - hips.x, dz = eyes.z - hips.z, far = Math.hypot(dx, dz) || 1, u = [dx / far, dz / far];
  const mira = { x: hips.x, z: hips.z, y: body.bones.Head.getWorldPosition(spotAt).y, turn: body.v['body.turn'] * Math.PI / 180 };
  if (you.spot) {
    const s = you.spot, t = s.turn * Math.PI / 180, fx = Math.sin(t), fz = Math.cos(t), them = { x: s.x, z: s.z, turn: t, y: you.eyes?.y ?? 1.6 }; if (follow.within > 0.5) return { mira, you: them, caller: them };
    // Seen from behind them, she sits ahead and to the side that Mira isn't on, not hidden by their legs.
    const by = (mira.x - s.x) * -fz + (mira.z - s.z) * fx > 0 ? -1 : 1; return { mira, you: them, caller: { ...them, spot: [s.x + fx * 0.75 - fz * by * 0.72, s.z + fz * 0.75 + fx * by * 0.72] } };
  }
  // Someone without a body here is looking in through the camera, so "come here" means beside Mira, where they can see her.
  const beside = s => [hips.x + u[0] * 0.4 + u[1] * 0.68 * s, hips.z + u[1] * 0.4 - u[0] * 0.68 * s], side = dog.x * u[1] - dog.z * u[0] >= hips.x * u[1] - hips.z * u[0] ? 1 : -1;
  return { mira, caller: { x: eyes.x, z: eyes.z, y: eyes.y, spot: beside(side) } };
}
function dogFrame(dt) {
  dog.update(dt, dogWorld()); dog.seenFrom(camera.position); petting.update(dt); touchRoom(PAWS.map(([n, r]) => { dog.bones[n].getWorldPosition(spotAt); return [spotAt.x, spotAt.y, spotAt.z, r]; }));
  // Mira looks at her now and then, and all the while she pets her.
  const near = Math.hypot(dog.x - body.v['body.x'], dog.z - body.v['body.z']) < 2.2; glance.at -= dt; glance.until -= dt; if (glance.at < 0) { glance.at = 14 + Math.random() * 20; if (near && !voice?.lips()) glance.until = 2.2; }
  if (!met && !front()) { const p = dog.headAt().project(camera); if (Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && p.z < 1) { met = true; didWith('met'); } }
  if (petting.on || glance.until > 0) body.viewer = dog.headAt();
}
const didWith = id => dispatchEvent(new CustomEvent('companion:did', { detail: { what: 'ruby', id } })); let met = false;
function tellDog(what) { if (!dog) return; didWith(what); if (what === 'pet') { if (table?.open) dog.do('praise'); else if (!petting.on) petting.start(); } else { petting.stop(); dog.do(what); } }
const faceAt = new THREE.Vector3();
function draw() { body.bones.Head.getWorldPosition(faceAt); film.render(scene, camera, store.looking ? follow.now.zoom : doing.focus(camera.position) ?? Math.max(faceAt.distanceTo(camera.position), you.body ? follow.now.zoom : 0)); photo?.drawn(); }
photo = new Photo({ body: () => body, you: () => window.__test.you, follow: () => follow, film: () => film, renderer: () => renderer, camera: () => camera, draw, name: () => mind.person.name, reframe: aim });
$('open-photo').onclick = () => { if (talk?.on) talk.press(); photo.open(); };
window.__test = { photo, get adventure() { return adventure; }, get creator() { return creator; }, get select() { return select; }, get wardrobe() { return wardrobe; }, get dressing() { return dressing; }, get music() { return music; }, get dog() { return dog; }, get petting() { return petting; }, get react() { return react; }, tellDog, frame, draw, film: () => film, go, fold, get body() { return body; }, get you() { return you; }, get voice() { return voice; }, get talk() { return talk; }, get table() { return table; }, get doing() { return doing; }, get places() { return places; }, place, goOut, visit, camera: () => camera, scene: () => scene, renderer: () => renderer, follow: () => follow, perform, wallet, store: () => store, stage: () => stage };
$('reset-view').onclick = () => { if (you?.body && !table.open) you.follow(you.watching); else follow?.view('half'); };
$('look-at').onclick = () => { you.follow(!you.watching); showYou(); };
$('see-dog').onclick = () => {
  follow.peek(() => dog.headAt().lerp(spotAt.set(dog.x, 0.3, dog.z), 0.55));
  // From where the view is now, or as near to that as it can be without anyone standing in front of her.
  const people = [you.spot, { x: body.v['body.x'], z: body.v['body.z'] }].filter(Boolean), clear = yaw => people.every(p => { const x = p.x - dog.x, z = p.z - dog.z, along = x * Math.sin(yaw) + z * Math.cos(yaw); return along < 0 || along > 3.2 || Math.abs(x * Math.cos(yaw) - z * Math.sin(yaw)) > 0.55; });
  const g = follow.goal, turn = [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2, 1.6, -1.6, 2, -2, 2.5, -2.5, 3.1].find(a => clear(g.yaw + a)); g.yaw += turn ?? 0;
};
// The extras wait behind one button. Choosing one closes the list, except the voice, whose words show what it is now.
function showMore(open) { $('more').hidden = !open; $('open-more').setAttribute('aria-expanded', open); }
$('open-more').onclick = () => showMore($('more').hidden);
$('more').addEventListener('click', e => { const b = e.target.closest('button'); if (b && b.id !== 'speaks') showMore(false); });
document.addEventListener('pointerdown', e => { if ($('more').hidden || e.target.closest('#more, #open-more')) return; showMore(false); if (e.target === canvas) e.stopImmediatePropagation(); }, true); // that tap only closes the list, and nobody walks
$('views').addEventListener('keydown', e => { if (e.key === 'Escape' && !$('more').hidden) { e.stopPropagation(); showMore(false); $('open-more').focus(); } });
const MOVES = { wave: 'Wave', wave_big: 'Big wave', cheer: 'Cheer', laugh: 'Laugh', laugh_hard: 'Laugh hard', giggle: 'Giggle', face_smile: 'Smile', face_wink: 'Wink', wave_small: 'Little wave', wave_goodbye: 'Wave goodbye', roll_eyes: 'Roll eyes', gasp: 'Gasp', blow_kiss: 'Blow a kiss', nod: 'Nod', shrug: 'Shrug', hand_on_heart: 'Hand on heart', cross_arms: 'Cross arms', clap: 'Clap', hug: 'Hug', think: 'Think', tuck_hair: 'Tuck hair', look_around: 'Look around', stretch: 'Stretch', yawn: 'Yawn', roll_neck: 'Roll neck', act_annoyed: 'Annoyed', dance: 'Dance', dance_silly: 'Silly dance', dance_wild: 'Wild dance', dance_slow: 'Slow dance', disco: 'Disco', robot: 'Robot', salsa: 'Salsa', waltz: 'Waltz', twist: 'Twist', macarena: 'Macarena', charleston: 'Charleston', ballet: 'Ballet', spin: 'Spin', handstand: 'Handstand', cartwheel: 'Cartwheel', leap: 'Leap', flying_kick: 'Flying kick', backflip: 'Backflip', splits: 'Splits', push_ups: 'Push-ups', bow: 'Bow', sit: 'Sit', crouch: 'Crouch', lie_down: 'Lie down', REST: 'Stand normally' };
$('moves').append(...Object.entries(MOVES).filter(([m]) => m === 'REST' || LIBRARY[m]).map(([m, name]) => Object.assign(document.createElement('button'), { type: 'button', textContent: name, onclick: () => { perform(m); if (m !== 'REST') did('move'); } })));
// Scenes that were bought join the ready-made moves.
function showScenes() { document.querySelectorAll('#moves .scene').forEach(b => b.remove()); $('moves').prepend(...Object.values(GOODS).filter(g => g.kind === 'scene' && wallet.owns(g.id) && g.moves.every(m => LIBRARY[m])).map(g => Object.assign(document.createElement('button'), { type: 'button', className: 'scene', textContent: g.name, onclick: () => playScene(g) }))); }
$('open-moves').onclick = () => { const open = $('moves').hidden; $('moves').hidden = !open; $('open-moves').setAttribute('aria-expanded', open); $('log').scrollTop = $('log').scrollHeight; aim(); };

// ---- her clothes ----
// Asks for the outfit once. The one she has on stays until the new one is ready, and stays for good if it can't be fetched.
let dressing = null;
function wear(id) {
  if (!wardrobe || id === (dressing ?? wardrobe.worn)) return; dressing = id;
  wardrobe.wear(id).then(() => { if (dressing === id) { dressing = null; renderer.shadowMap.needsUpdate = true; } }).catch(e => { console.warn(e); if (dressing !== id) return; dressing = null; if (screen === 'store') store.tell('That outfit couldn’t be fetched. Try again.'); else add('note', 'Her clothes couldn’t be fetched, so she’s still in what she had on.'); });
}
// They asked her to change. False if it isn't theirs yet.
function changeInto(id) { if (outfitNow(wallet.using) === id) return true; if (!hasOutfit(wallet, id) || !wallet.ready) return false; packFor(null); if (!putOn(wallet, id)) return false; store.dress(); dispatchEvent(new CustomEvent('companion:did', { detail: { what: 'outfit', id } })); return true; }

let scenePlaying = null;
function playScene(g) { if (!body) return; perform('REST'); scenePlaying = { ...g, left: [...g.moves] }; if (!g.late) stage.moment(g.effect, 12); }
function nextInScene() {
  const s = scenePlaying, move = s.left.shift(); if (s.late && !s.left.length) stage.moment(s.effect, 12);
  perform(move); scenePlaying = s.left.length ? s : null; // perform() ends a scene, because anything else asked for should
}

// ---- music ----
music = new Music(new Audio(), { kept, busy: () => talk?.on && talk.ears?.state === 'listening' && talk.ears.words ? 'heard' : voice && voice.state !== 'idle' ? 'speaking' : talk?.on ? 'listening' : null });
let played = false; music.watch(() => { if (music.playing && !played) did('music', music.track?.id); played = music.playing; });
musicPanel(music, $('open-music')); mind.music = () => music.describe();
const groove = new Groove(), record = new Record(), dance = () => { if (body?.danceTo) body.danceTo(); else perform('dance'); };

// ---- going out ----
const cover = on => new Promise(r => { const c = $('cover'); if (on === c.classList.contains('on')) return r(); c.classList.toggle('on', on); setTimeout(r, on ? 520 : 60); });
$('places').append(...Object.entries(OUT).map(([id, { name }]) => Object.assign(document.createElement('button'), { type: 'button', textContent: name, value: id, onclick: () => { showPlaces(false); goOut(id); } })));
function showPlaces(open) { $('places').hidden = !open; $('open-places').setAttribute('aria-expanded', open); document.querySelectorAll('#places button').forEach(b => b.setAttribute('aria-pressed', b.value === place.id)); }
$('open-places').onclick = () => showPlaces($('places').hidden);
document.addEventListener('pointerdown', e => { if (!$('places').hidden && !e.target.closest('#places, #open-places')) showPlaces(false); });
$('places').onkeydown = e => { if (e.key === 'Escape') { showPlaces(false); $('open-more').focus(); } };
// Resolves to whether they got there. The scenery for each place is fetched when they go.
async function goOut(id) {
  if (!places || (id === place.id && !places.going)) return !!places;
  mind.going = id; $('going').textContent = OUT[id].heading; const there = await places.goTo(id);
  if (mind.going !== id) return there; // somewhere else was picked on the way
  mind.going = null; $('going').textContent = ''; if (!there) add('note', `${OUT[id].name} couldn’t be loaded. Check your connection, then try again.`); return there;
}
onPlace(({ id }) => { const kit = id === 'adventure' ? 'traveller' : null; packFor(kit, wallet.using); store.dress(); you?.dress(kit); if (body) { body.seat = null; body.level = body.high = 0; } you?.arrive(); follow?.face(180); kept.set('place', id); petting?.stop(); dog?.arrive(); music?.suggest(id === 'home' ? 'apartment' : id); mind.place = document.body.dataset.place = id; dispatchEvent(new CustomEvent('companion:did', { detail: { what: 'place', id } })); });
document.body.dataset.place = 'home';
// To another room of the apartment, on foot: she leads the way, and the user's own character comes too. The camera follows as always.
async function visit(id) {
  if (!SPOTS[id] || !you) return false; if ((place.id !== 'home' || places?.going) && !await goOut('home')) return false;
  if (table.open) table.leave(); if (doing.on) doing.end(false); petting?.stop(); scenePlaying = null; const { her, you: them, alone } = SPOTS[id], w = you.them, solo = !you.body, face = solo ? alone : her[2];
  you.follows = false; body.interrupt(); w.goTo(her[0], her[1], { face, then: () => { w.face = face; } });
  if (solo) follow.face(face + 180); else you.walk(them[0], them[1], () => { you.walker.face = them[2]; if (!you.watching) follow.face(them[2]); }); // and the view comes round to the best of the room
  did('room', id); return true;
}

function perform(action, opts) {
  if (!body) return; scenePlaying = null; petting?.stop();
  if (opts) body.play(action, opts); else you.perform(action);
}

// ---- clicking things ----
let react = null, remarked = null, adventure = null;
// What she says about something they clicked. Only the latest stays in the chat.
function remarkOn(line) {
  if (remarked?.isConnected && remarked === $('log').lastElementChild) remarked.remove(); remarked = add('them', line); if (!voice || !aloud()) body?.say?.(line);
}

// Sitting down for a film, a book or cards means the sofa, whichever room they are in.
function sofa(action) { if (you && action === 'sit') you.sofa = true; perform(action); }

// ---- blackjack ----
// A line of hers that is heard but not kept as chat. She never talks over a reply.
const aside = text => { if (!voice || voice.state !== 'idle' || sending || !aloud() || screen !== 'chat') return; const said = talk?.sent() ?? (() => {}); voice.say(text).finally(said); };
const CARDS = [PLACE.table.x - PLACE.table.width / 2, PLACE.table.x + PLACE.table.width / 2, PLACE.table.z - PLACE.table.depth / 2, PLACE.seat.z + 0.18]; // the floor the card table and its stool cover
table = new Table({
  wallet, goHome: () => goOut('home'), sit: () => sofa('sit'), move: name => { if (body && !body.busy) perform(name); }, kept, name: () => mind.person.name,
  speak: aside,
  remark: what => sending ? null : mind.remark(what),
  changed: on => { setBlock('cards', on ? CARDS : null); mind.table = on ? () => table.describe() : null; $('play').setAttribute('aria-pressed', on); if (on && (upright.matches || sideways.matches)) fold(true); aim(); },
});
new ResizeObserver(aim).observe($('chat-page'));
fitPhone(() => { aim(); if (document.activeElement === $('input')) $('log').scrollTop = $('log').scrollHeight; });
new ResizeObserver(aim).observe($('table'));
table.onOpen = () => { if (doing.on) doing.end(false); you?.stepAside(true); }; table.onClose = () => you?.stepAside(false);

// ---- things to do in the apartment ----
doing = new Activities({ rooms: Object.keys(SPOTS).map(id => ({ id, name: roomName(id), go: () => visit(id) })), goHome: () => place.id === 'home' && !places?.going ? null : goOut('home'), out: () => place.id !== 'home', trips: Object.entries(OUT).map(([id, { name }]) => ({ id, name, go: () => goOut(id) })), travel: id => goOut(id), where: () => place.id === 'home' && you ? ['home', roomOf(you.spot ?? you.them)] : place.id, blackjack: () => table.start(), name: () => mind.person.name, wardrobe: () => { go('store'); store.show('outfit'); },
  speak: aside, perform: sofa, kept, ready: () => screen === 'chat' && !!body, record: () => music, hush: on => music?.hush(on),
  changed: on => { mind.doing = on ? () => doing.describe() : null; if (on && (upright.matches || sideways.matches)) fold(true); aim(); },
});
doing.onStart = () => { scenePlaying = null; if (table.open) table.leave(); }; doing.turnedTo = () => showYou();
new ResizeObserver(aim).observe($('doing'));

// ---- the user's own character ----
const sheet = () => screen !== 'chat';
const BODIES = ['man', 'woman', 'none'];
function showYou() {
  const kind = mind.person.you ?? 'man', has = !!you?.body; document.body.classList.toggle('embodied', has);
  document.querySelectorAll('[data-you]').forEach(b => b.setAttribute('aria-pressed', b.dataset.you === kind));
  $('look-at').hidden = !has; $('look-at').replaceChildren(you?.watching ? 'See yourself' : 'See ', ...(you?.watching ? [] : [Object.assign(document.createElement('span'), { className: 'her', textContent: mind.person.name })])); $('your-moves').hidden = !has;
}
// Resolves once the character is standing in the room. A failed download leaves things as they were.
async function embody(kind, save) {
  if (save) mind.savePerson({ you: kind }); showYou(); await scene3D; if (!you) return;
  $('you-status').textContent = kind === 'none' ? '' : 'Loading your character…';
  try { if (await you.choose(kind === 'none' ? null : kind)) { alsoHere(you.body?.bones ?? null); $('you-status').textContent = ''; if (you.body && document.activeElement === $('input') && !$('input').value) canvas.focus({ preventScroll: true }); } } catch (e) { console.warn(e); $('you-status').textContent = 'Your character couldn’t be loaded. Try again.'; }
  showYou();
}
document.querySelectorAll('[data-you]').forEach(b => b.onclick = () => { embody(b.dataset.you, true); });
$('emotes').append(...Object.entries(EMOTES).map(([m, name]) => Object.assign(document.createElement('button'), { type: 'button', textContent: name, onclick: () => you.emote(m) })), Object.assign(document.createElement('button'), { type: 'button', textContent: 'Sit or stand', onclick: () => you.sit() }));
// Enter goes to the message box. Sending, or Escape, comes back from it, so talking and walking need no mouse.
let toWalking = false; $('input').addEventListener('blur', () => { toWalking = false; });

// ---- chat ----
const log = $('log');
function add(cls, text, at = Date.now()) { const p = document.createElement('p'); p.className = cls; if (at && /me|them/.test(cls)) p.dataset.time = new Date(at).toLocaleString(undefined, { ...(new Date(at).toDateString() !== new Date().toDateString() && { day: 'numeric', month: 'short' }), hour: 'numeric', minute: '2-digit' }); p.dir = 'auto'; p.textContent = text; log.append(p); log.scrollTop = log.scrollHeight; return p; }

// Splits streamed text into words to show and [[tags]] to act on, even when a tag arrives in pieces.
const LONG_TAG = /^\[\[(be|name|remember|forget|done|go|wear|in|language):/;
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
function greet() { mind.opening = mind.justMet ? opening(mind.person.name, Date.now(), COMPANIONS[mind.who].hello) : null; if (mind.opening) add('them', mind.opening); }

// They have been away a while, so she speaks first and picks up where they left off.
async function comeBack() {
  if (sending || !mind.cameBack || mind.looking) return;
  const old = mind.unanswered && [...log.querySelectorAll('.them')].at(-1), bubble = add('them waiting', '…'), line = await mind.welcomeBack();
  if (!line) { bubble.remove(); return; }
  old?.remove(); if (body && !body.busy) perform(/night|late/.test(dayPart()) ? 'face_smile' : 'wave');
  bubble.className = 'them'; bubble.textContent = line; log.scrollTop = log.scrollHeight;
  if (screen !== 'chat' && wiring.marks) document.querySelector('[data-go=chat]').classList.add('new'); wiring.wrote();
  // A browser stays silent until the page has been clicked, so before that the line is only shown.
  if (!voice || voice.state !== 'idle' || !aloud() || !navigator.userActivation?.hasBeenActive) { body?.say(line); return; }
  const answered = talk?.sent() ?? (() => {}), speech = new Reply(voice, mind.language); speech.feed(line);
  speech.end().then(r => spoke(r, bubble)).finally(answered);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && !front()) comeBack(); });
function drawLog() {
  const earlier = mind.history.map(m => [m.role === 'user' ? 'me' : 'them', strip(m.content), m.t ?? 0]).filter(m => m[1]);
  log.replaceChildren(); for (const m of earlier) add(...m); return earlier;
}

// Puts a change asked for in chat into use, says so, and lets it be undone.
function change(to) {
  const { name, personality } = mind.person, saved = mind.savePerson(to); showPerson(); syncSettings();
  document.querySelectorAll('#log .undo').forEach(b => b.remove());
  const line = add('note', mind.person.personality === personality ? `Her name is now ${mind.person.name}. ` : 'Her personality has changed. You can see it in her profile. ');
  const b = Object.assign(document.createElement('button'), { className: 'link undo', textContent: 'Undo' });
  b.onclick = async () => { const back = mind.savePerson({ name, personality }); showPerson(); syncSettings(); line.textContent = 'Changed back.'; if (!await back) line.textContent += ' This couldn’t be saved for your next visit.'; };
  line.append(b); log.scrollTop = log.scrollHeight;
  saved.then(ok => { if (!ok && b.isConnected) b.before('This couldn’t be saved for your next visit. '); });
}

let interrupted = ''; // said on a call while she was still working out her last answer
async function send(spoken = false, gift = null) {
  const text = gift?.say ?? $('input').value.trim();
  if (text && sending && talk?.call) { interrupted = `${interrupted} ${text}`.trim(); $('input').value = ''; return; }
  if (!text && toWalking) canvas.focus({ preventScroll: true });
  if (!text || sending) return;
  if (toWalking) canvas.focus({ preventScroll: true });
  const emote = you?.body && text.match(/^\/(\w+)$/)?.[1].toLowerCase(); // "/wave", as in a game: a move of their own, not a message
  if (emote) { if (emote === 'sit' || emote === 'stand') you.sit(); else if (!you.emote(emote)) { note(`Try /${Object.keys(EMOTES).join(', /')} or /sit.`); return; } $('input').value = ''; grow(); note(''); return; }
  if (!gift) { $('input').value = ''; grow(); } add('me', text); note(''); you?.say(text); sense(text);
  const speech = voice && (talk?.call || mind.person.speaks !== false) ? new Reply(voice, null, { least: talk?.call ? 4 : 12 }) : null;
  if (voice && voice.state !== 'idle') voice.stop();
  const answered = talk?.sent() ?? (() => {}); let speaking = null;
  const said = mind.person.name === 'Mira' ? text : text.replaceAll(mind.person.name, 'Mira'); // ready-made requests know her by that name
  if (!gift && wiring.hears(text, t => add('note', t))) { answered(); return; } // “open settings”, “reset everything”: opens the screen, nothing more
  if (!gift && adventure?.hear(said)) mind.lastMove = 'getting off the horses';
  const toDog = !gift && dog && askOfDog(said); mind.dog = dog?.describe() ?? null;
  if (!gift && !toDog && table.hear(said)) { answered(); return; } // “hit me”, “stand”, “let’s play blackjack”
  const asked = gift || toDog ? null : outfitNamed(said), changed = asked && changeInto(asked); // “wear the dress”
  if (asked && !changed) add('note', GOODS[asked].reward ? `The ${GOODS[asked].name.toLowerCase()} is unlocked by an achievement.` : `The ${GOODS[asked].name.toLowerCase()} is in the store, for ${GOODS[asked].price} play coins.`);
  if (changed) mind.lastMove = `changing into ${GOODS[asked].tell}`;
  const chair = gift || toDog || asked || table.open || doing.on ? null : askedToSit(said);
  if (chair && you?.perform('sit', chair) === false) { remarkOn(chair.beside || you.seated ? 'There’s no room left next to you, so I’ll stand right here.' : 'That one’s taken, so I’ll stand right here.'); answered(); return; }
  if (chair) { did('move'); mind.lastMove = 'the ready-made move sit'; scenePlaying = null; petting?.stop(); }
  const out = gift || toDog || asked || chair ? null : whereTo(said) ?? whichRoom(said); if (OUT[out]) goOut(out); else if (out) visit(out);
  const tune = gift || toDog || out || asked || chair ? null : musicCommand(said, music.on), show = gift || toDog || tune || out || asked || chair ? null : sceneNamed(said, id => wallet.owns(id)), began = gift || toDog || tune || show || out || asked || chair ? null : doing.hear(said), quick = toDog || tune || began || out || asked || chair ? null : gift?.move ?? show?.id ?? ((you?.body && askedToWalk(said)) || quickMatch(said));
  if (began === 'done') { answered(); return; } // “next page”, “let’s stop”
  if (toDog) tellDog(toDog); else if (dog && /\bruby\b/i.test(text)) dog.do('look');
  if (tune) { const ready = tune.do === 'dance' && (music.playing || music.play('second-floor')); // she starts once the beat is there to follow, and stops with it
    if (ready) { Promise.resolve(ready).then(() => { if (body) body.music = music.now(); dance(); }); mind.lastMove = 'the ready-made move dance'; } else music.act(tune); }
  if (show) { playScene(show); mind.lastMove = `a short performance called ${show.name}`; }
  else if (quick === 'dance' && music.on) { dance(); mind.lastMove = 'the ready-made move dance'; }
  else if (quick) { perform(quick); if (!gift && !['STOP', 'REST'].includes(quick)) did('move'); mind.lastMove = `the ready-made move ${quick}`; }
  sending = true; $('send').disabled = true; mind.aloud = !!speech; mind.calling = !!talk?.call;
  const bubble = add('them waiting', '…'); let started = false, commanded = !!(quick || tune || toDog || began || out || asked || chair);
  if (!commanded) mind.readCommand(text, body && (you.body ? body.describe().replace(/(, )?body\.(x|z|turn) -?[\d.]+/g, '').replace(/^, /, '') || 'standing normally, facing the user' : body.describe())).then(c => {
    if (!c) return;
    commanded = true; perform(c.action === 'stop' ? 'STOP' : c.action === 'rest' ? 'REST' : c.move); if (c.action === 'move') did('move');
  });
  const changes = [], read = tagReader(w => {
    if (!w || (!started && !w.trim())) return;
    if (!started) { started = true; bubble.className = 'them'; bubble.textContent = ''; w = w.trimStart(); }
    bubble.textContent += w; if (speech) speech.feed(w); else body?.say(w);
    if (log.scrollHeight - log.scrollTop - log.clientHeight < 160) log.scrollTop = log.scrollHeight;
  }, tag => {
    if (/^(remember|forget|done):/.test(tag)) return; // memory, which mind.reply() deals with
    if (/^language:/.test(tag)) return; // mind.reply() keeps it
    if (/^in:/.test(tag)) { const l = code(tag.slice(3)); if (l) { bubble.lang = l; if (speech) speech.language = l; } return; }
    if (/^(be|name):/.test(tag)) { changes.push(tag); return; } // applied once the whole reply has arrived
    if (/^ruby:/.test(tag)) { const what = tag.slice(5).trim(); if (!toDog && DOG_ACTS.includes(what)) tellDog(what); return; }
    if (speech) speech.mood = moodOf(tag) ?? speech.mood;
    if (/^face_/.test(tag) && body) { body.feel(tag.slice(5), 0.85, 30); return; } // her mood while she talks
    if (/^go:/.test(tag)) { const to = tag.slice(3).trim(); if (!out && OUT[to]) goOut(to); return; }
    if (/^room:/.test(tag)) { const to = tag.slice(5).trim(); if (!out) visit(to); return; }
    if (/^wear:/.test(tag)) { const id = tag.slice(5).trim(); if (!asked && hasOutfit(wallet, id)) changeInto(id); return; }
    if (tag === 'play') { table.start(); return; }
    if (/^open:/.test(tag)) { wiring.open(tag.slice(5).trim()); return; }
    if (/^do:/.test(tag)) { if (!began) doing.tag(tag.slice(3)); return; }
    if (/^music:/.test(tag)) { if (!tune) music.tag(tag); return; } // what they asked for outright is already done
    if (LIBRARY[tag] && body && !commanded && !body.busy) perform(tag); // never cuts across something the user asked for
  });
  try {
    await mind.reply(text, d => read(d, false), { spoken }); read('', true); did('chat'); if (!gift) wallet.chatted(); if (started && screen !== 'chat' && wiring.marks) document.querySelector('[data-go=chat]').classList.add('new'); if (started) wiring.wrote();
    if (started) { bubble.textContent = bubble.textContent.trimEnd(); if (speech) speaking = speech.end().then(r => spoke(r, bubble)); } else bubble.remove();
    const to = mind.changeFrom(changes); if (to) change(to);
  } catch (e) {
    bubble.remove(); talk?.off(); add('note', explain(e)); if (!$('input').value) { $('input').value = text; grow(); }
  }
  sending = false; $('send').disabled = false; Promise.resolve(speaking).then(answered);
  if (interrupted) { $('input').value = interrupted; interrupted = ''; send(true); return; }
  if (!talk?.call && (document.activeElement === $('send') || document.activeElement === document.body)) (you?.body ? canvas : $(spoken && !talk?.on ? 'mic' : 'input')).focus({ preventScroll: true });
}
function grow() { const i = $('input'); i.style.height = 'auto'; i.style.height = `${i.scrollHeight + 2}px`; }
// Her face follows what they write or say while they are still at it.
let senseSoon = 0;
function sense(text) { clearTimeout(senseSoon); const f = feeling(text); if (f) body?.feel(f.look, f.strength); }
function senseDraft(words = $('input').value) { clearTimeout(senseSoon); senseSoon = setTimeout(() => { const f = feeling(words); if (f) body?.feel(f.look, f.strength * 0.75, 12); }, 450); }
$('input').oninput = () => { grow(); talk?.typed(); senseDraft(); };
$('input').onkeydown = e => { if (wiring.sends(e)) { e.preventDefault(); send(); } };
$('form').onsubmit = e => { e.preventDefault(); send(); };

// ---- voice ----
const note = t => { $('voice-status').textContent = t; };
function spoke(result, bubble) {
  if (result === true || result === 'stopped') return;
  // Her voice won't start here while the microphone is open, so from now on they take turns.
  if (result === 'busy' && talk?.call && talk.over) { talk.over = false; talk.ears.cancel().then(() => voice.say(bubble.textContent, false, bubble.lang || null)).then(r => spoke(r, bubble)).finally(() => talk.resume()); return; }
  if (result === 'not_granted' || result === 'unavailable') { add('note', 'Her voice isn’t available right now.'); return; }
  if (result === 'rate_limited') add('note', 'She has talked a lot. Her voice will be back in a while.');
  const text = bubble.textContent, b = Object.assign(document.createElement('button'), { className: 'replay', textContent: 'Hear it' });
  b.onclick = () => { b.remove(); voice.say(text, false, bubble.lang || null).then(r => spoke(r, bubble)); }; bubble.append(b);
}
let simple = false; // true when the phone's own voice stands in for hers
const aloud = () => simple ? kept.get('phone-voice') === '1' : mind.person.speaks !== false;
function showSpeaks() { const on = aloud(); $('speaks').setAttribute('aria-pressed', on); $('speaks').textContent = simple ? (on ? 'Phone voice on' : 'Phone voice off') : on ? 'Voice on' : 'Voice off'; }
let restoreVoice = null; // a voice picked but not saved before the page reloaded
async function startVoice() {
  const use = n => window.claude?.use?.(n).catch(() => null) ?? null;
  use('tts')?.then(tts => {
    // On a phone without her own voice, the phone's voice can read instead. It is plainer, so it stays off until asked for.
    simple = !tts && LEVEL.small && !!window.speechSynthesis && !!window.SpeechSynthesisUtterance;
    if (simple) tts = phoneVoice(speechSynthesis, SpeechSynthesisUtterance, { home: navigator.language });
    if (!tts) return;
    voice = new Voice(wiring.speech(tts)); if (mind.person.voice in VOICES) voice.voice = mind.person.voice;
    voice.pace = Math.min(1.8, Math.max(0.55, +kept.get('pace') || 1)); // how fast this voice turned out to talk last time
    voice.onState = s => { if (s === 'idle') kept.set('pace', voice.pace.toFixed(3)); $('hush').hidden = s === 'idle'; showTalk(); if (s === 'idle' || talk?.call) talk?.resume(); };
    $('set-voice').replaceChildren(...Object.entries(VOICES).map(([value, name]) => Object.assign(document.createElement('option'), { value, textContent: name })));
    $('set-voice').value = shownVoice = voice.voice; if (restoreVoice) $('set-voice').value = restoreVoice;
    showSpeaks(); showEdits(); $('speaks').hidden = $('voice').hidden = false; $('voice-settings').hidden = simple; wiring.voice(voice, VOICES, simple);
  });
  // The browser's recognition can stay on for a whole conversation. Dictation needs a press for each turn, so it comes second.
  const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition, engines = [];
  const [d, allowed] = await Promise.all([use('dictation'), use('permissions')?.then(p => p?.state?.('speech')).catch(() => null)]);
  const listenIn = () => hearing(mind.language);
  if (window.claude && Recognition && allowed !== 'unavailable') { const heard = browserDictation(Recognition, navigator.language); heard.saying = () => voice?.saying ?? null; engines.push(new Ears(heard, { patience: 60000, language: listenIn })); }
  if (d) engines.push(new Ears(d, { language: listenIn }));
  if (!engines.length) return;
  talk = new Talk(engines, {
    voice: () => voice, blocked: () => sending && !talk.call || document.hidden || screen !== 'chat' || !talk.call && !!$('input').value.trim(),
    draft: w => { if (talk.call) $('call-heard').textContent = w; else { $('input').value = w; grow(); } senseDraft(w); }, send: w => { $('call-heard').textContent = ''; $('input').value = w; if (talk.call || wiring.sendsSpeech) send(true); else { grow(); talk.off('Check it, then send.'); $('input').focus({ preventScroll: true }); } }, show: showTalk, ended: callEnded,
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) talk.pause(); else talk.resume(); });
  $('voice').hidden = false; showTalk(); wiring.talk(talk);
}
function showTalk() {
  if (!talk) return;
  $('mic').hidden = !talk.ears; $('mic').setAttribute('aria-pressed', talk.on); $('mic-label').textContent = talk.on ? 'End talk' : 'Talk'; note(talk.status);
  $('start-call').hidden = !talk.canCall; showCall();
}
// ---- calls ----
// The chat folds away to its latest line, so a call is mostly her.
let onCall = false, folded = false, ticking;
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
function showCall() {
  if (talk.call !== onCall) {
    onCall = talk.call; $('call').hidden = !onCall; clearInterval(ticking);
    if (onCall) { folded = document.body.classList.contains('folded'); ticking = setInterval(showCall, 1000); if (!you?.body) follow?.view('half'); $('hang-up').focus({ preventScroll: true }); }
    document.body.classList.toggle('calling', onCall); document.body.classList.toggle('folded', onCall || folded); aim(); log.scrollTop = log.scrollHeight;
  }
  if (!onCall) return;
  $('call-status').textContent = talk.status; $('call-time').textContent = talk.answered ? clock(Math.round((Date.now() - talk.startedAt) / 1000)) : '';
  $('mute').setAttribute('aria-pressed', talk.muted); $('mute-label').textContent = talk.muted ? 'Unmute' : 'Mute';
}
function callEnded(seconds, why) { $('call-heard').textContent = ''; interrupted = ''; add('note', why || (seconds ? `Call ended, ${clock(seconds)}.` : 'Call ended.')); }
const HELLO = ['Hey, you.', 'Hi! There you are.', 'Hello? Oh, hey.', 'Hey. I was hoping you’d call.'];
$('start-call').onclick = () => { $('input').value = ''; grow(); talk.startCall(() => { if (/^en|^$/.test(mind.language ?? '')) voice.say(HELLO[Math.floor(Math.random() * HELLO.length)], false, 'en'); body?.play('face_smile'); }); };
$('hang-up').onclick = () => talk.hangUp();
$('mute').onclick = () => talk.mute(!talk.muted);
$('mic').onclick = () => talk.press();
$('hush').onclick = () => voice.stop();
$('speaks').onclick = () => {
  if (simple) { const on = !aloud(); kept.set('phone-voice', on ? '1' : ''); showSpeaks(); if (on) { add('note', 'Her own voice isn’t available on this phone, so its built-in voice reads for her.'); voice.say('Okay, you can hear me now.', false, 'en').then(r => { if (r !== true && r !== 'stopped') add('note', 'This phone’s voice didn’t start. Check that the sound is up and try again.'); }); } else voice.stop(); return; }
  const on = mind.person.speaks === false; if (!on) voice.stop(); mind.savePerson({ speaks: on }); showSpeaks(); };
$('try-voice').onclick = () => {
  const saved = voice.voice; voice.voice = $('set-voice').value;
  voice.say(`Hi, I’m ${$('set-name').value.trim() || mind.person.name}. This is how I’d sound.`, false, 'en').then(r => { if (r !== true && r !== 'stopped') $('settings-error').textContent = 'That voice couldn’t be played. Wait a moment, then try again.'; });
  voice.voice = saved;
};

// ---- memories and profile ----
const longDate = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
// A day and month to choose from, with no year: these dates come round every year.
function dayPicker(value = '') {
  const month = make('select', { ariaLabel: 'Month' }, make('option', { value: '', textContent: 'Month' }), ...Array.from({ length: 12 }, (_, i) => make('option', { value: String(i + 1).padStart(2, '0'), textContent: new Date(2024, i, 1).toLocaleDateString(undefined, { month: 'long' }) })));
  const day = make('select', { ariaLabel: 'Day' }, make('option', { value: '', textContent: 'Day' }), ...Array.from({ length: 31 }, (_, i) => make('option', { value: String(i + 1).padStart(2, '0'), textContent: i + 1 })));
  [month.value, day.value] = value ? value.split('-') : ['', ''];
  return { parts: [day, month], get value() { return `${month.value}-${day.value}`; }, clear() { month.value = day.value = ''; } };
}
function rows(id, items, none) {
  if ($(id).querySelector('form')) return; // someone is typing in it; it is drawn again when they finish
  $(id).replaceChildren(...(items.length ? items.map(({ text, small, day, forget, sure, edit }) => {
    const li = make('li'), t = make('span', { textContent: text }); if (small) t.append(make('small', { textContent: small }));
    const b = make('button', { type: 'button', textContent: 'Forget', ariaLabel: `Forget: ${text}` });
    b.onclick = () => { if (sure && b.textContent === 'Forget') { b.textContent = sure; b.setAttribute('aria-label', `${sure}: ${text}`); return; } forget(); };
    const change = make('button', { type: 'button', textContent: 'Edit', ariaLabel: `Edit: ${text}` });
    change.onclick = () => {
      const field = make('textarea', { value: text, rows: 2, maxLength: 600, ariaLabel: 'What she remembers' }), pick = day && dayPicker(day), wrong = make('small', { role: 'status' });
      const cancel = make('button', { type: 'button', textContent: 'Cancel' }), form = make('form', {}, field, make('div', { className: 'row' }, ...(pick ? pick.parts : []), make('button', { className: 'primary', textContent: 'Save' }), cancel), wrong);
      const done = () => { form.remove(); showMemories(); };
      cancel.onclick = done;
      form.onsubmit = async e => {
        e.preventDefault(); if (!field.value.trim()) { wrong.textContent = 'Write something, or use Forget to remove it.'; return; }
        if (pick && !validDay(pick.value)) { wrong.textContent = 'Choose a day and month that exist.'; return; }
        if (await edit(field.value, pick?.value) || !mind.db) done(); else wrong.textContent = 'That couldn’t be saved. Try again.';
      };
      li.replaceChildren(form); field.focus();
    };
    li.append(t, change, b); return li;
  }) : [make('li', { className: 'none', textContent: none })]));
}
function showMemories() {
  const editing = (name, id) => (text, day) => mind.edit(name, id, text, day), dates = mind.memory.filter(m => validDay(m.day)).sort((a, b) => a.day < b.day ? -1 : 1);
  rows('memory-list', mind.memory.filter(m => !validDay(m.day)).reverse().map(m => ({ text: m.text, small: isNaN(new Date(m.at)) ? '' : longDate(m.at), edit: editing('memory', m.id), forget: () => mind.forget(m.id) })), 'Nothing yet. Tell her about yourself, or add something here.');
  rows('date-list', dates.map(m => ({ text: m.text, small: `Every year on ${dayName(m.day)}`, day: m.day, edit: editing('memory', m.id), forget: () => mind.forget(m.id) })), 'None yet.');
  rows('ahead-list', mind.coming.filter(a => !a.asked).map(a => ({ text: a.text, small: a.on ? longDate(`${a.on}T00:00`) : '', edit: editing('ahead', a.id), forget: () => mind.drop('ahead', a.id) })), 'Nothing right now.');
  rows('past-list', [...mind.past].reverse().map(p => ({ text: p.text, small: longDate(p.at), sure: 'Delete this chat?', edit: editing('past', p.id), forget: () => mind.forgetPast(p.id).then(drawLog) })), 'Nothing yet. She writes a short note once a chat is over.');
  const on = mind.person.opens !== false; $('opens').setAttribute('aria-pressed', on); $('opens').textContent = on ? 'Speaks first: on' : 'Speaks first: off';
}
const newDay = dayPicker(); $('add-date').querySelector('button').before(...newDay.parts);
$('add-date').onsubmit = async e => {
  e.preventDefault(); const text = $('new-date').value.trim();
  if (!text || !validDay(newDay.value)) { $('date-status').textContent = text ? 'Choose a day and month that exist.' : 'Say what the date is, such as “My birthday”.'; return; }
  const how = await mind.learn(text, { typed: true, day: newDay.value });
  if (how !== 'failed') { $('new-date').value = ''; newDay.clear(); }
  $('date-status').textContent = { failed: 'That couldn’t be saved. Try again.', known: 'She already knows that.', visit: 'She’ll remember that for this visit only.' }[how] ?? 'She’ll remember that every year.';
};
$('opens').onclick = () => { mind.savePerson({ opens: mind.person.opens === false }); showMemories(); };
$('add-memory').onsubmit = async e => {
  e.preventDefault(); const text = $('new-memory').value.trim(); if (!text) return;
  const how = await mind.memoryTag(`remember: ${text}`, true);
  if (how !== 'failed') $('new-memory').value = '';
  $('memory-status').textContent = { failed: 'That couldn’t be saved. Try again.', known: 'She already knows that.', visit: 'She’ll remember that for this visit only.' }[how] ?? 'She’ll remember that.';
};

const PRESETS = {
  'Herself': '', // filled in once it is known who she is
  'A friend': 'You are their close friend. Easy-going, funny and loyal. You remember the small things, ask about them later, and say so when you think they’re wrong.',
  'A partner': 'You are their partner. Affectionate, attentive and playful, glad whenever they turn up. You have your own opinions and moods, and you care about their life outside this app.',
  'A coach': 'You are their coach. Direct, encouraging and hard to fool. You help them pick one clear next step, then ask how it went. No lectures.',
  'A thinking partner': 'You are someone to think out loud with. Curious, precise and unhurried. You ask the question they skipped, offer the strongest case against, and say when you’re unsure.',
};
$('presets').append(...Object.entries(PRESETS).map(([name, text]) => Object.assign(document.createElement('button'), { type: 'button', textContent: name, value: text, onclick: () => { $('set-personality').value = text; showEdits(); } })));

// What each field held when it was filled in, so a change made in chat or another tab is never overwritten by a stale field.
const FIELDS = { name: $('set-name'), personality: $('set-personality') }; const shown = { name: '', personality: '' }; let shownVoice = '';
function showEdits() {
  $('save-bar').hidden = Object.entries(FIELDS).every(([k, el]) => el.value === shown[k]) && $('set-voice').value === shownVoice;
  document.querySelectorAll('#presets button').forEach(b => b.setAttribute('aria-pressed', b.value === $('set-personality').value));
}
function syncSettings() {
  for (const [k, el] of Object.entries(FIELDS)) if (el.value === shown[k]) { el.value = mind.person[k]; shown[k] = el.value; }
  if (voice && $('set-voice').value === shownVoice) $('set-voice').value = shownVoice = voice.voice;
  showEdits();
}
$('settings-form').oninput = () => { $('settings-error').textContent = ''; showEdits(); };
$('cancel').onclick = () => { for (const [k, el] of Object.entries(FIELDS)) el.value = shown[k] = mind.person[k]; $('set-voice').value = shownVoice; $('settings-error').textContent = ''; showEdits(); };
function showPerson() { $('name').textContent = mind.person.name; document.querySelectorAll('.her').forEach(e => { e.textContent = mind.person.name; }); $('input').placeholder = `Message ${mind.person.name}`; stage?.rename(mind.person.name); store.dress(); }
$('settings-form').onsubmit = async e => {
  e.preventDefault();
  const edited = {}; if (voice) edited.voice = voice.voice = shownVoice = $('set-voice').value;
  for (const [k, el] of Object.entries(FIELDS)) if (el.value !== shown[k]) edited[k] = el.value;
  const saving = mind.savePerson(edited); for (const [k, el] of Object.entries(FIELDS)) el.value = shown[k] = mind.person[k];
  showPerson(); showEdits();
  $('settings-error').textContent = await saving ? 'Saved.' : 'This is in use now, but it could not be saved for your next visit.';
};
wiring = new Wiring({ mind, music, go, aim, inside, screen: () => front() ? 'welcome' : screen, you: () => you, aloud, doing: () => doing, sample: () => $('try-voice').onclick(), refresh: () => { syncSettings(); showMemories(); }, toWalking: () => { toWalking = !!you?.body; }, stop: () => { voice?.stop(); talk?.off(); music?.pause(); } });
window.__test.wiring = wiring;

// ---- store ----
const store = new Store($, wallet, {
  wear, fits: g => isMira() || g.kind !== 'worn', // glasses, earrings and the like are made for her head
   room: () => mind.person.room, setRoom: id => mind.savePerson({ room: id }), scene: () => scene, stage: () => stage, follow: () => follow, her: () => body, alone: yes => { if (you) you.hidden = yes; }, can: move => !!LIBRARY[move], act: playScene,
  give: g => { if (sending) return 'She’s still answering. Try again in a moment.'; if (!wallet.give(g.id, g.price, mind.who)) return 'You don’t have enough coins for that yet.'; go('chat'); send(false, g); },
});
wallet.watch(() => { store.draw(); showScenes(); table.draw(); });

// ---- who to be with, and where ----
let loaded = false; // whether what is saved for this user has been read
const select = new Select($('select'), {
  now: () => ({ ready: loaded && wallet.ready, who: mind.who, place: kept.get('place') ?? place.id, unlocked: mind.person.unlocked ?? [], names: { [FIRST]: mind.shared.name ?? COMPANIONS[FIRST].name, [mind.who]: mind.person.name }, pictures: mind.pictures }),
  unlock: id => { mind.savePerson({ unlocked: [...new Set([...(mind.person.unlocked ?? []), id])] }); },
  leave: () => go(kept.get('entered') && kept.get('companion') ? 'chat' : 'welcome'),
  create: id => { go('create'); creator.open(id, COMPANIONS[id] ?? null, COMPANIONS[id] ? wallet.state.outfits[id] ?? FIRST_OUTFIT : null); },
  // Whoever is here now can't be taken away under the page, so it starts again with Mira.
  async remove(id) {
    if (sending) return 'Wait until the last reply has arrived, then try again.'; const here = id === mind.who; await Promise.allSettled([mind.write, wallet.writing]);
    if (mind.vault && mind.db) { const r = await mind.vault.forget(id); if (!r.ok) return 'She couldn’t be deleted. Check your connection, then try again.'; } else { mind.vault?.setLocal(mind.vault.without(id)); const { [id]: _, ...rest } = madeOnes(); keepMade(rest); if (here) kept.set('companion', FIRST); }
    wiring.leave(select.told); return new Promise(() => {});
  },
  // The same companion only goes to the place. Someone else has their own model, chats and memories, so the page starts again with them.
  async enter(who, at) {
    if (who !== mind.who && sending) return 'Wait until the last reply has arrived, then try again.';
    kept.set('companion', who); kept.set('place', at); if (who !== mind.who && kept.get('companion') !== who) return `This browser doesn’t let the page remember a choice, so only ${mind.person.name} can be here.`;
    const saved = mind.savePerson({ companion: who });
    if (who === mind.who) { go('chat'); if (at !== place.id || places?.going) goOut(at); if (!upright.matches && !you?.body) $('input').focus({ preventScroll: true }); return ''; }
    kept.set('entered', '1'); await Promise.race([Promise.all([saved, mind.write]), new Promise(r => setTimeout(r, 4000))]); wiring.leave(select.told); return new Promise(() => {});
  },
});
// A copy of the characters for the next start, and the only one where nothing else can be saved.
function keepMade(made) { kept.set('made', JSON.stringify(made)); if (!mind.db) kept.set('pictures', JSON.stringify(Object.fromEntries(Object.entries(mind.pictures).filter(([id]) => made[id])))); }
const creator = new Create($('create'), {
  small, wallet, renderer: () => drawing, film: () => film, load: async () => (await loader.parseAsync(await toGLB(JSON.parse(await download(BODY_FILE, MADE_BYTES, () => {}))), '')).scene,
  leave: id => { go('select'); select.open(COMPANIONS[id] ? id : null); },
  // Resolves to a reason if she could not be saved.
  async save(id, c, outfit, picture) {
    const here = id === mind.who, saved = await mind.create(id, c, picture); keepMade(madeOnes()); if (!saved && !kept.get('made')) return 'She couldn’t be saved here. Check your connection, then try again.';
    if (outfit !== FIRST_OUTFIT && !wallet.owns(outfit)) wallet.buy(outfit, 0); wallet.dressUp(id, outfit === FIRST_OUTFIT ? null : outfit); await wallet.writing; did('made', id);
    if (here) { showPerson(); syncSettings(); wiring.leave(creator.told); return new Promise(() => {}); } // she is standing in the room, so the page starts again with her new self
    go('select'); select.open(id); return '';
  },
});
{ let last = 0; const draw = t => { requestAnimationFrame(draw); if (creator.on && !window.__manual) creator.frame(Math.min(0.1, (t - last) / 1000)); last = t; }; requestAnimationFrame(draw); }
$('switch').onclick = $('switch-here').onclick = () => { if (talk?.on) talk.press(); if (table.open) table.leave(); if (doing.on) doing.end(false); go('select'); select.open(); };

// ---- start ----
let scene3D = null;
// These count whenever they happened, so people who were here before achievements get them too.
function lookBack() {
  if (mind.history.some(m => m.role === 'assistant' && !m.opener) && mind.history.some(m => m.role === 'user')) did('chat');
  if (mind.memory.length) did('memory');
  if (mind.person.name !== mind.base.name || mind.person.personality !== mind.base.personality) did('shape');
}
async function start(saved) {
  if (saved?.draft) { $('input').value = saved.draft; grow(); }
  mind.onChange = () => { showPerson(); syncSettings(); showMemories(); lookBack(); };
  hot?.snapshot?.(() => wiring.leaving ? {} : ({ draft: $('input').value, memory: $('new-memory').value, screen, settings: $('save-bar').hidden ? null : { name: $('set-name').value, personality: $('set-personality').value, voice: $('set-voice').value } }));
  if (saved?.memory) $('new-memory').value = saved.memory;
  fold(!!kept.get('folded')); go(saved?.screen ?? (!kept.get('entered') ? 'welcome' : kept.get('companion') ? location.hash.slice(1) : 'select')); // whoever was here before there was a choice is shown it once
  const local = k => { try { return JSON.parse(kept.get(k)) ?? {}; } catch { return {}; } }; bring(local('made')); mind.pictures = local('pictures');
  if (screen === 'select') select.open(); scene3D = start3D().catch(e => { console.error(e); $('loading').textContent = 'The 3D view could not start in this browser. Text chat still works.'; });
  $('send').disabled = true; const ready = await mind.start(COMPANIONS[kept.get('companion')] ? kept.get('companion') : null); $('presets').firstElementChild.value = mind.base.personality; document.body.classList.toggle('only-hers', !isMira()); wallet.who = isMira() ? null : mind.who; loaded = true; if (mind.db) keepMade(madeOnes()); mind.portraits().then(() => { if (screen === 'select' && !select.busy) select.show(select.step); }); if (screen === 'select' && !select.touched) select.open(); else select.draw(); $('send').disabled = false;
  showPerson(); syncSettings(); showMemories();
  if (saved?.settings) { $('set-name').value = saved.settings.name; $('set-personality').value = saved.settings.personality; restoreVoice = saved.settings.voice; showEdits(); }
  wallet.open(mind.wallet, (ref, live) => mind.first(ref, live)).then(() => { table.fit(); if (screen === 'select') select.draw(); });
  achievements.open(mind.achievements, (ref, live) => mind.first(ref, live)); lookBack(); scene3D.then(() => adventure?.quests.open(mind.adventure, (ref, live) => mind.first(ref, live)));
  await wiring.stored(!mind.history.length && !mind.memory.length); startVoice(); const earlier = drawLog();
  if (!ready.canChat) add('note', 'Chat needs a signed-in Claude account. Simple commands such as “wave” or “sit down” still work.');
  else if (!ready.canSave) add('note', 'Saved chats can’t be reached, so she won’t remember this visit.');
  greet();
  inside.then(comeBack);
  embody(BODIES.includes(mind.person.you) ? mind.person.you : 'man');
  mind.scene = () => you?.describe() ?? '';
  await Promise.all([scene3D, inside]); const at = kept.get('place'); if (PLACES[at] && at !== place.id) await goOut(at);
  if (body && !earlier.length) perform('wave');
}
if (hot?.ready) hot.ready(start); else start(hot?.data);
