// The character creator: her face, hair, body and clothes on sliders, drawn live, then who she is. What it saves is described in looks.js.
import * as THREE from 'three';
import { FACES, SLIDERS, SKINS, HAIRS, EYES, LIPS, STYLES, START, STARTS, YOUNGEST, OLDEST, tidy, surprise } from './looks.js';
import { ageOf } from './companions.js';
import { GOODS } from './goods.js';
import { hasOutfit } from './clothes.js';

const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const FACE = [1.585, 0.80], HEAD = [1.565, 1.0], BODY = [0.87, 3.4]; // where the camera looks and how far away it is
const TABS = {
  start: { name: 'Start', view: FACE }, face: { name: 'Face', view: FACE, sliders: ['Face'] }, eyes: { name: 'Eyes', view: FACE, sliders: ['Eyes', 'Brows'] }, nose: { name: 'Nose', view: FACE, sliders: ['Nose'] }, mouth: { name: 'Mouth', view: FACE, sliders: ['Mouth'] },
  hair: { name: 'Hair', view: HEAD }, skin: { name: 'Skin', view: FACE, sliders: ['Details'] }, body: { name: 'Body', view: BODY, sliders: ['Body'] }, clothes: { name: 'Clothes', view: BODY }, about: { name: 'About her', view: HEAD },
};
export const NATURES = {
  'Warm': 'Warm, open and easy to talk to. You listen closely, remember the small things and laugh easily. You say what you think, kindly.',
  'Playful': 'Playful and quick, with a taste for bad puns, dares and silly bets. You tease gently, and you know when to stop and be serious.',
  'Calm': 'Calm and unhurried. You think before you speak, ask good questions and are comfortable with a pause. People tend to feel steadier after talking to you.',
  'Bold': 'Bold and restless. You like plans, weather, long walks and trying things before reading the instructions. You nudge people towards what they have been putting off.',
  'Dry': 'Dry, sharp and observant, with a deadpan sense of humour. You are honest to a fault and kinder than you first seem.',
  'Dreamy': 'Imaginative and a little dreamy. You love music, old stories and odd ideas, and you notice beauty in ordinary things.',
};

export class Create {
  /** app: { renderer(), film(), load() for the shared body, `small` for the phone copies, wallet, save(id, character, outfit, picture), leave(id) } */
  constructor(root, app) {
    this.root = root; this.app = app; this.on = false; this.tab = 'start'; this.look = { ...START }; this.past = []; this.turn = { yaw: 0.25, pitch: 0, zoom: 1 };
    this.title = make('h1', { id: 'create-title', tabIndex: -1 }); this.told = make('p', { className: 'told' }); this.told.setAttribute('role', 'status');
    this.undoing = make('button', { type: 'button', textContent: 'Undo', onclick: () => this.undo() }); this.random = make('button', { type: 'button', textContent: 'Surprise me', onclick: () => this.change({ ...surprise(), outfit: this.look.outfit }) }); this.saving = make('button', { type: 'button', className: 'primary', textContent: 'Save', onclick: () => this.save() });
    this.tabs = make('div', { className: 'tabs' }); this.tabs.setAttribute('role', 'tablist'); this.tabs.setAttribute('aria-label', 'What to change'); this.panel = make('div', { className: 'controls', id: 'create-controls' }); this.panel.setAttribute('role', 'tabpanel');
    this.tabs.append(...Object.entries(TABS).map(([id, t]) => { const b = make('button', { type: 'button', value: id, textContent: t.name, onclick: () => this.turnTo(id) }); b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', 'create-controls'); return b; }));
    this.tabs.addEventListener('keydown', e => { const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!by) return; e.preventDefault(); const ids = Object.keys(TABS); this.turnTo(ids[(ids.indexOf(this.tab) + by + ids.length) % ids.length]); this.tabs.querySelector('[aria-selected=true]').focus(); });
    this.sheet = make('div', { className: 'sheet' }, this.tabs, this.panel); this.touch = make('div', { className: 'turn' }); this.touch.setAttribute('aria-hidden', 'true');
    root.append(this.touch, make('header', {}, make('button', { type: 'button', className: 'back', textContent: 'Cancel', onclick: () => this.leave() }), this.title, this.undoing, this.random, this.saving), this.told, this.sheet);
    root.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); this.leave(); } }); this.turning();
  }
  // id: the slot she goes in. c: the character there already, or null for a new one.
  async open(id, c = null, outfit = null) {
    this.id = id; this.was = c; this.on = true; this.past = []; this.busy = false; this.sure = false; const fresh = { ...START, outfit: 'tee_jeans' };
    this.look = tidy({ ...(c?.look ?? fresh), outfit: outfit ?? c?.look.outfit ?? fresh.outfit }); this.first = JSON.stringify(this.look);
    this.words = { name: c?.name ?? '', age: c?.age ?? 27, personality: c?.now ?? c?.personality ?? NATURES.Warm }; this.wrote = JSON.stringify(this.words);
    this.title.textContent = c ? `Change ${c.name}` : 'Create your companion'; Object.assign(this.turn, { yaw: 0.25, pitch: 0, zoom: 1 }); this.at = null; this.turnTo('start'); this.title.focus({ preventScroll: true }); this.tell('Getting her ready…'); this.saving.disabled = true;
    try { await this.build(); if (!this.on) return; await this.show(true); this.tell(''); this.saving.disabled = false; } catch (e) { console.error(e); if (this.on) this.tell('She couldn’t be loaded. Check your connection, then go back and try again.'); }
  }
  tell(t) { this.told.textContent = t; }
  // Everything she needs to be drawn, fetched once.
  build() { return this.building ??= this.build_().catch(e => { this.building = null; throw e; }); }
  async build_() {
    const renderer = this.renderer = await this.app.renderer(), [{ openKit, Made }, { Body }, { dress, lightHer, reflect }, { Wardrobe }, model] = await Promise.all([import('./renderer/maker.js'), import('./renderer/body.js'), import('./renderer/look.js'), import('./renderer/wardrobe.js'), this.app.load()]);
    const kit = await openKit(renderer, 'maker/', this.app.small), scene = this.scene = new THREE.Scene(); reflect(scene, renderer); lightHer(scene); scene.background = backdrop();
    // Softer than the apartment: shadows let some light through, and a broad lamp at the height of her eyes reaches under the brows.
    scene.traverse(l => { if (l.isSpotLight && l.position.z > 0) { l.shadow.intensity = 0.55; l.intensity *= 0.8; } else if (l.isSpotLight) l.intensity *= 0.55; }); const lamp = new THREE.SpotLight('#fff3ea', 13, 0, 0.6, 1); lamp.position.set(0.25, 1.55, 3.2); lamp.target.position.set(0, 1.35, 0); scene.add(lamp, lamp.target);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.1, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#1a262b', roughness: 0.55 })); floor.receiveShadow = true; scene.add(floor);
    const made = new Made(kit, model, renderer); dress(model, renderer); await made.wear(this.look); this.made = made; scene.add(model);
    this.clothes = new Wardrobe(model, renderer, { shapes: 'maker/wardrobe/' }); this.clothes.small = this.app.small; this.clothes.ready = async ms => { made.worn(ms); };
    this.body = new Body(model); this.body.mood = 'neutral'; this.body.moodEnds = Infinity; // she only breathes, blinks and looks at them: the recorded movement would turn her face away while they work on it
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.05, 30);
  }

  // ---- changing her ----
  change(to, { sliding = false } = {}) {
    if (!sliding && !this.held) this.past.push(this.look); if (sliding && !this.held) { this.held = true; this.past.push(this.look); } if (!sliding) this.held = false;
    this.look = tidy({ ...to }); this.undoing.disabled = !this.past.length; if (!sliding) this.fill(); this.show(!sliding);
  }
  set(k, v, how) { this.change({ ...this.look, [k]: v }, how); }
  undo() { if (!this.past.length) return; this.look = this.past.pop(); this.undoing.disabled = !this.past.length; this.fill(); this.show(true); }
  // Draws the newest look, never two at once.
  async show(settle) {
    this.settle ||= settle; if (!this.made || this.showing) { this.again = true; return this.showing; }
    this.showing = (async () => { do { this.again = false; const s = this.settle; this.settle = false; const L = this.look; await this.made.wear(L, { settle: s }); if (L.outfit !== this.clothes.worn) await this.clothes.wear(L.outfit); } while (this.again && this.on); })();
    try { await this.showing; } catch (e) { console.warn(e); this.tell('Part of her couldn’t be fetched. Try that again.'); } finally { this.showing = null; }
  }

  // ---- the controls ----
  turnTo(tab) { this.tab = tab; for (const b of this.tabs.children) { b.setAttribute('aria-selected', b.value === tab); b.tabIndex = b.value === tab ? 0 : -1; } this.tabs.querySelector('[aria-selected=true]').scrollIntoView({ block: 'nearest', inline: 'center' }); this.root.dataset.tab = tab; this.turn.zoom = 1; this.fill(); this.panel.scrollTop = 0; }
  fill() {
    const tab = TABS[this.tab], P = this.panel, kids = [], L = this.look; this.undoing.disabled = !this.past.length;
    if (this.tab === 'start') kids.push(make('p', { className: 'hint', textContent: 'Pick a face to begin with. Everything about it can be changed.' }), this.choices('Faces', Array.from({ length: STARTS }, (_, i) => [i, `Face ${i + 1}`]), L.start, i => { const o = { ...L, brows: null, start: i }; for (const g of ['Face', 'Eyes', 'Nose', 'Mouth', 'Brows']) for (const [id] of SLIDERS[g]) delete o[id]; Object.assign(o, FACES[i]); this.change(o); }, i => make('img', { src: `maker/start-${i}.webp`, alt: '', draggable: false }), 'pics'));
    if (this.tab === 'skin') kids.push(this.colours('Skin colour', SKINS, 'skin'), this.colours('Lip colour', LIPS, 'lips'));
    if (this.tab === 'hair') kids.push(this.choices('Style', Object.entries(STYLES), L.style, id => this.set('style', id)), this.colours('Colour', HAIRS, 'hair'));
    if (this.tab === 'eyes') kids.push(this.colours('Colour', EYES, 'eyes'));
    for (const g of tab.sliders ?? []) kids.push(...SLIDERS[g].map(([id, name, from = -1]) => this.slider(id, g === 'Brows' ? `Brow ${name.toLowerCase()}` : name, from)));
    if (tab.sliders) kids.push(make('button', { type: 'button', className: 'reset', textContent: 'Reset these', onclick: () => { const o = { ...this.look }; for (const g of tab.sliders) for (const [id] of SLIDERS[g]) delete o[id]; this.change(o); } }));
    if (this.tab === 'clothes') { const mine = Object.values(GOODS).filter(g => g.kind === 'outfit' && hasOutfit(this.app.wallet, g.id)); kids.push(this.choices('Outfit', mine.map(g => [g.id, g.name]), L.outfit, id => this.set('outfit', id)), make('p', { className: 'hint', textContent: 'There are more in the store, and she can change whenever you like.' })); }
    if (this.tab === 'about') kids.push(...this.about());
    const focus = P.contains(document.activeElement) && document.activeElement.dataset.key; P.replaceChildren(...kids); P.setAttribute('aria-label', tab.name); if (focus) P.querySelector(`[data-key="${focus}"]`)?.focus({ preventScroll: true });
  }
  slider(id, name, from) {
    const n = make('input', { type: 'range', min: from * 100, max: 100, step: 1, value: Math.round((this.look[id] ?? 0) * 100) }), row = make('label', { className: `slide${from ? ' both' : ''}` }, make('span', { textContent: name }), n); n.dataset.key = id;
    n.oninput = () => this.set(id, n.value / 100, { sliding: true }); n.onchange = () => { this.held = false; this.show(true); }; return row;
  }
  choices(label, list, now, pick, picture, kind = 'words') {
    const g = make('div', { className: `choices ${kind}` }); g.setAttribute('role', 'group'); g.setAttribute('aria-label', label);
    for (const [id, name] of list) { const b = make('button', { type: 'button', title: picture ? name : '', onclick: () => pick(id) }, ...(picture ? [picture(id), make('span', { className: 'unseen', textContent: name })] : [name])); b.dataset.key = `${label}-${id}`; b.setAttribute('aria-pressed', id === now); g.append(b); }
    return kind === 'pics' ? g : make('div', { className: 'group' }, make('h2', { textContent: label }), g);
  }
  colours(label, list, k) { return this.choices(label, Object.keys(list).map(id => [id, id[0].toUpperCase() + id.slice(1)]), this.look[k], id => this.set(k, id), id => { const s = make('i'); s.style.background = list[id] ?? { eyes: '#7d6a3e', lips: SKINS[this.look.skin] }[k]; return s; }, 'dots'); }
  about() {
    const w = this.words, name = make('input', { type: 'text', value: w.name, maxLength: 40, autocomplete: 'off', oninput: () => { w.name = name.value; this.tell(''); } }), age = make('input', { type: 'number', inputMode: 'numeric', min: YOUNGEST, max: OLDEST, value: w.age, onchange: () => { age.value = w.age = ageOf(age.value); } }), nature = make('textarea', { value: w.personality, rows: 5, maxLength: 4000, oninput: () => { w.personality = nature.value; press(); } });
    name.dataset.key = 'name'; const row = make('div', { className: 'choices words' }, ...Object.entries(NATURES).map(([n, t]) => make('button', { type: 'button', textContent: n, value: t, onclick: () => { nature.value = w.personality = t; press(); } }))), press = () => { for (const b of row.children) b.setAttribute('aria-pressed', b.value === w.personality); }; press();
    return [make('div', { className: 'pair' }, make('label', {}, 'Name', name), make('label', {}, 'Age', age)), make('div', { className: 'group' }, make('h2', { textContent: 'What she’s like' }), row), make('label', {}, 'In your own words', nature), make('p', { className: 'hint', textContent: `Everyone here is an adult, so ages start at ${YOUNGEST}.` })];
  }

  // ---- looking at her ----
  turning() {
    const on = new Map(); let gap = 0; const t = this.touch;
    t.onpointerdown = e => { on.set(e.pointerId, [e.clientX, e.clientY]); t.setPointerCapture(e.pointerId); }; t.onpointerup = t.onpointercancel = e => { on.delete(e.pointerId); gap = 0; };
    t.onpointermove = e => {
      const was = on.get(e.pointerId); if (!was) return; on.set(e.pointerId, [e.clientX, e.clientY]);
      if (on.size === 2) { const [a, b] = [...on.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) this.zoom(gap / d); gap = d; return; }
      this.turn.yaw -= (e.clientX - was[0]) * 0.008; this.turn.pitch = Math.min(0.5, Math.max(-0.35, this.turn.pitch + (e.clientY - was[1]) * 0.004));
    };
    t.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(e.deltaY * 0.001)); }, { passive: false });
  }
  zoom(by) { this.turn.zoom = Math.min(1.8, Math.max(0.55, this.turn.zoom * by)); }
  // The part of the window the controls leave free.
  clear() { const s = this.sheet.getBoundingClientRect(), w = innerWidth, h = innerHeight; return s.width > w * 0.8 ? [0, 56, w, s.top - 8] : [0, 40, s.left, h]; }
  aim([y, far], [l, t, r, b], w, h, dt = 1) {
    const c = this.camera, tall = this.made.scale, k = 1 - Math.exp(-dt * 6), goal = [y, far]; this.at = this.at ? this.at.map((v, i) => v + (goal[i] - v) * k) : goal; const narrow = Math.max(1, 0.72 / ((r - l) / (b - t)));
    c.fov = 2 * Math.atan(Math.tan(15 * Math.PI / 180) * h / (b - t)) * 180 / Math.PI; c.aspect = w / h; const d = this.at[1] * this.turn.zoom * (y < 1.2 ? 1 : narrow), { yaw, pitch } = this.turn;
    // Taller is drawn by moving the eye, not her, so that nothing about her has to be measured again.
    const eye = [Math.sin(yaw) * Math.cos(pitch) * d, this.at[0] + Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d]; if (y < 1.2) eye[1] /= tall, c.position.set(eye[0] / tall, Math.max(0.05, eye[1]), eye[2] / tall), c.lookAt(0, this.at[0] / tall, 0); else { const p = this.head ??= new THREE.Vector3(); this.body.bones.Head.getWorldPosition(p); this.middle = (this.middle ?? new THREE.Vector3(p.x, 0, p.z + 0.03)).lerp(new THREE.Vector3(p.x, 0, p.z + 0.03), 1 - Math.exp(-dt * 3)); const { x, z } = this.middle; c.position.set(eye[0] + x, eye[1], eye[2] + z); c.lookAt(x, this.at[0], z); }
    c.setViewOffset(w, h, w / 2 - (l + r) / 2, h / 2 - (t + b) / 2, w, h); return d;
  }
  // One picture. The page calls it instead of its own while this is open.
  frame(dt) {
    if (!this.on || !this.made) return; const r = this.renderer, c = r.domElement, w = c.clientWidth, h = c.clientHeight; if (this.size !== `${w}×${h}`) { this.size = `${w}×${h}`; r.setSize(w, h, false); }
    const d = this.aim(TABS[this.tab].view, this.clear(), w, h, dt); this.body.viewer = this.camera.position; this.body.update(Math.min(dt, 0.1)); r.shadowMap.needsUpdate = true; this.app.film().render(this.scene, this.camera, d);
  }
  // Her picture for the select screen.
  picture() {
    const r = this.renderer, was = r.getPixelRatio(), turn = { ...this.turn }, at = this.at; Object.assign(this.turn, { yaw: 0.3, pitch: 0, zoom: 1 }); this.at = this.middle = null; r.setPixelRatio(1); r.setSize(800, 1000, false); const d = this.aim([1.50, 1.32], [0, 0, 800, 1000], 800, 1000); this.pose(); r.shadowMap.needsUpdate = true; this.app.film().render(this.scene, this.camera, d);
    const c = make('canvas', { width: 800, height: 1000 }); c.getContext('2d').drawImage(r.domElement, 0, 0); let src = c.toDataURL('image/webp', 0.82); if (!src.startsWith('data:image/webp')) src = c.toDataURL('image/jpeg', 0.82); // Safari can't write webp
    r.setPixelRatio(was); this.size = null; Object.assign(this.turn, turn); this.at = at; this.middle = null; return src.length < 230000 ? src : c.toDataURL('image/jpeg', 0.6);
  }

  // Has her look into the lens with her eyes open.
  pose() { const b = this.body, blink = b.blinkAt; b.viewer = this.camera.position; b.blinkAt = Infinity; for (let i = 0; i < 45; i++) b.update(1 / 30); b.blinkAt = Math.min(blink, b.time + 3); }
  async save() {
    if (this.busy) return; const { name, age, personality } = this.words; if (!name.trim()) { this.turnTo('about'); this.tell('Give her a name first.'); this.panel.querySelector('[data-key=name]').focus(); return; }
    this.busy = true; this.saving.disabled = true; this.tell('Saving…'); await this.show(true); const { outfit, ...look } = this.look, why = await this.app.save(this.id, { name, age: ageOf(age), personality, look: { ...look, outfit }, at: this.was?.at }, outfit, this.picture());
    this.busy = false; this.saving.disabled = false; this.tell(why ?? ''); if (!why) this.close();
  }
  leave() {
    if (this.busy) return; const changed = JSON.stringify(this.look) !== this.first || JSON.stringify(this.words) !== this.wrote;
    if (changed && !this.sure) { this.sure = true; this.tell('Your changes aren’t saved. Press Cancel again to drop them.'); setTimeout(() => { this.sure = false; }, 6000); return; } this.close(); this.app.leave(this.id);
  }
  close() { this.on = false; if (this.renderer) this.renderer.shadowMap.needsUpdate = true; }
}
function backdrop() { const c = make('canvas', { width: 4, height: 256 }), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#10191d'); g.addColorStop(.5, '#24343a'); g.addColorStop(1, '#0e1518'); x.fillStyle = g; x.fillRect(0, 0, 4, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
