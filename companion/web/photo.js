// Photo mode: hides the interface, lets the user frame a picture with the free camera, pose Mira, pick a look, and save it.
// It only photographs the 3D scene, and a photo goes nowhere but to the user's own device.
import { EXPRESSIONS, rest } from './moves.js';

const SIDES = ['left', 'right'], ARM = ['forward', 'out', 'twist', 'elbow', 'palm', 'wrist', 'wave'], UPPER = ['torso.bend', 'torso.twist', 'torso.lean', 'head.turn', 'head.nod', 'head.tilt', 'shoulders.shrug'];
// joints and slots as in moves.js. Whatever a pose doesn't name goes back to normal.
export const POSES = {
  natural: ['Natural'],
  hip: ['Hand on hip', { 'torso.lean': -4, 'head.tilt': 7 }, { rightTouch: 'hip' }],
  arms: ['Arms crossed', { 'head.tilt': 4 }, { leftTouch: 'other_elbow', rightTouch: 'other_elbow' }],
  peace: ['Peace sign', { 'rightArm.out': 48, 'rightArm.forward': 22, 'rightArm.elbow': 130, 'rightArm.twist': 40, 'rightArm.palm': 60, 'head.tilt': 9 }, { rightHand: 'peace' }],
  wave: ['Waving', { 'rightArm.out': 48, 'rightArm.forward': 22, 'rightArm.elbow': 125, 'rightArm.twist': 40, 'rightArm.palm': 60, 'head.tilt': -5 }, { rightHand: 'open' }],
  thumb: ['Thumbs up', { 'rightArm.forward': 38, 'rightArm.elbow': 85, 'rightArm.palm': 0, 'head.tilt': 5 }, { rightHand: 'thumbs_up' }],
  heart: ['Hand on heart', { 'head.tilt': 6 }, { rightTouch: 'heart', rightHand: 'open' }],
  chin: ['Hand on chin', { 'head.tilt': 8, 'head.nod': -3 }, { rightTouch: 'chin', rightHand: 'cup' }],
  clasped: ['Hands together', { 'head.tilt': 5 }, { leftTouch: 'other_hand', rightTouch: 'other_hand' }],
  open: ['Open arms', { 'leftArm.out': 62, 'rightArm.out': 62, 'leftArm.forward': 24, 'rightArm.forward': 24, 'leftArm.elbow': 28, 'rightArm.elbow': 28, 'leftArm.palm': -60, 'rightArm.palm': -60 }, { leftHand: 'open', rightHand: 'open' }],
  point: ['Pointing at you', { 'rightArm.forward': 80, 'rightArm.elbow': 8, 'rightArm.palm': 70, 'head.tilt': 6 }, { rightHand: 'point' }],
  shoulder: ['Over the shoulder', { 'torso.twist': -36, 'head.turn': -70, 'head.tilt': 4 }, {}, 105],
};
// The step that takes her from any pose into this one and keeps her there.
export function poseStep(id, turn = null, hold = 1e6) {
  const [, own = {}, slots = {}] = POSES[id], to = {}, poses = { leftTouch: 'none', rightTouch: 'none', leftHand: 'relaxed', rightHand: 'relaxed', ...slots };
  for (const j of UPPER) to[j] = rest(j);
  for (const s of SIDES) for (const k of ARM) to[`${s}Arm.${k}`] = rest(`${s}Arm.${k}`);
  if (turn !== null) to['body.turn'] = turn;
  return { pose: id, seconds: 0.8, hold, joints: Object.entries({ ...to, ...own }).map(([joint, value]) => ({ joint, value })), poses: Object.entries(poses).map(([slot, value]) => ({ slot, value })) };
}
const FACES = { neutral: 'Relaxed', warm: 'Soft smile', angry: 'Fierce', scared: 'Scared', kiss: 'Blowing a kiss' };
const label = n => FACES[n] ?? n[0].toUpperCase() + n.slice(1).replace(/_/g, ' ');
const SITTING = 'sit_chair_breathe_01';
const GAZES = { viewer: 'At the camera', left: 'Off to one side', up: 'Up', down: 'Down', closed: 'Eyes closed' };
// How film.js finishes the picture: sat(uration), con(trast), warm(th), fade (lifted blacks).
export const STYLES = {
  natural: ['Natural', {}], golden: ['Golden', { warm: 0.13, sat: 1.06 }], cool: ['Cool', { warm: -0.12, sat: 0.94 }],
  vivid: ['Vivid', { sat: 1.38, con: 1.1 }], faded: ['Faded film', { sat: 0.76, con: 0.9, warm: 0.05, fade: 0.09 }], mono: ['Black and white', { sat: 0, con: 1.16 }],
};
export const SHAPES = { portrait: ['Portrait', 4 / 5], story: ['Phone screen', 9 / 16], square: ['Square', 1], photo: ['Landscape', 3 / 2], wide: ['Widescreen', 16 / 9] };

// The largest box of this shape that fits the clear part of the window, in its middle.
export function fit(ratio, { left, top, width, height }) {
  const w = Math.min(width, height * ratio), h = w / ratio;
  return { left: left + (width - w) / 2, top: top + (height - h) / 2, width: w, height: h };
}
export function sizeOf(ratio, long) { return ratio >= 1 ? [long, Math.round(long / ratio)] : [Math.round(long * ratio), long]; }
export const fileName = (name, at = new Date()) => { const two = n => String(n).padStart(2, '0'); return `${name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'photo'}-${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}.jpg`; };

const el = (tag, props = {}, ...kids) => { const { data, ...rest } = props, e = Object.assign(document.createElement(tag), rest); Object.assign(e.dataset, data); e.append(...kids); return e; };

export class Photo {
  // get: { body, you, follow, film, renderer, camera, draw, name, reframe }, each a function, because the 3D starts after the page does.
  constructor(get) {
    this.get = get; this.on = false; this.wanted = false; this.taking = false; this.shape = null; this.shot = null;
    this.saver = window.claude?.use?.('downloads').catch(() => null) ?? null;
    this.build();
    addEventListener('keydown', e => { if (!this.on || e.key !== 'Escape') return; e.preventDefault(); e.stopPropagation(); if (this.shot) this.again(); else this.close(); }, true);
  }

  // ---- what is on the screen ----
  build() {
    const chips = (name, items, pick) => el('div', { className: 'photo-chips', role: 'group', ariaLabel: name, data: { set: name } }, ...items.map(([id, text]) => el('button', { type: 'button', textContent: text, data: { id }, onclick: () => pick(id) })));
    const slider = (text, min, max, value, on) => { const i = el('input', { type: 'range', min, max, step: 0.05 }); i.value = value; i.oninput = () => on(+i.value); i.dataset.start = value; return el('label', {}, text, i); };
    this.together = el('button', { type: 'button', textContent: 'Stand beside her', onclick: () => this.standTogether() });
    this.present = el('button', { type: 'button', textContent: 'You in the picture', onclick: () => { this.showYou(this.get.you().hidden); } });
    this.still = el('button', { type: 'button', textContent: 'Hold still', onclick: () => { const b = this.get.body(); if (b.frozen) b.frozen = false; else b.stop(); this.mark(); } });
    this.panels = {
      Pose: [chips('posture', [['stand', 'Standing'], ['sit', 'Sitting'], ['crouch', 'Crouching']], id => this.setPosture(id)), chips('pose', Object.entries(POSES).map(([id, p]) => [id, p[0]]), id => this.setPose(id)), el('div', { className: 'photo-chips' }, this.still)],
      Face: [chips('face', Object.keys(EXPRESSIONS).map(n => [n, label(n)]), id => { this.get.body().exprTarget = id; this.mark(); }), chips('gaze', Object.entries(GAZES), id => { this.get.body().gazeName = id; this.mark(); })],
      Look: [chips('style', Object.entries(STYLES).map(([id, s]) => [id, s[0]]), id => { this.style = id; this.look(); this.mark(); }),
        el('div', { className: 'photo-sliders' }, slider('Background blur', 0, 2.5, 1, v => { this.blur = v; this.look(); }), slider('Brightness', 0.5, 1.8, 1, v => { this.light = v; this.look(); }))],
      Frame: [chips('shape', Object.entries(SHAPES).map(([id, s]) => [id, s[0]]), id => { this.shape = id; this.get.reframe(); this.mark(); }),
        el('div', { className: 'photo-chips' }, ...[['face', 'Close-up'], ['half', 'Half length'], ['full', 'Full length']].map(([v, text]) => el('button', { type: 'button', textContent: text, onclick: () => this.get.follow().view(v) })), el('button', { type: 'button', textContent: 'Turn her to the camera', onclick: () => this.faceMe() }))],
      You: [el('div', { className: 'photo-chips' }, this.present, this.together)],
    };
    this.tabs = el('div', { className: 'photo-tabs', role: 'group', ariaLabel: 'Photo settings' }, ...Object.keys(this.panels).map(name => el('button', { type: 'button', textContent: name, data: { id: name }, onclick: () => this.tab(name) })));
    this.panel = el('div', { className: 'photo-panel' });
    this.shutter = el('button', { type: 'button', className: 'photo-shutter', ariaLabel: 'Take the photo', title: 'Take the photo', onclick: () => { this.wanted = true; } });
    this.frameBox = el('div', { className: 'photo-frame' });
    this.bar = el('div', { className: 'photo-bar' }, el('div', { className: 'photo-row' }, this.tabs, this.shutter, el('button', { type: 'button', className: 'photo-close', textContent: 'Close', onclick: () => this.close() })), this.panel);
    this.picture = el('img', { alt: 'The photo you just took' }); this.status = el('p', { role: 'status' });
    this.saveButton = el('button', { type: 'button', className: 'primary', textContent: 'Save photo', onclick: () => this.save() });
    this.result = el('div', { className: 'photo-result', hidden: true }, this.picture, el('div', { className: 'photo-actions' }, el('button', { type: 'button', textContent: 'Take another', onclick: () => this.again() }), this.saveButton), this.status);
    this.root = el('section', { id: 'photo', hidden: true, ariaLabel: 'Photo mode' }, this.frameBox, this.bar, this.result);
    document.body.append(this.root); this.tab('Pose');
  }
  tab(name) {
    this.panel.replaceChildren(...this.panels[name]); this.panel.scrollTop = 0;
    for (const b of this.tabs.children) b.setAttribute('aria-pressed', b.dataset.id === name);
    if (this.on) { this.get.reframe(); this.mark(); }
  }
  mark() {
    const b = this.get.body(), you = this.get.you?.(), now = { posture: this.posture, pose: this.pose, face: b.exprTarget, gaze: b.gazeName, style: this.style, shape: this.shape };
    for (const set of Object.values(this.panels).flat()) if (set.dataset.set) for (const c of set.children) c.setAttribute('aria-pressed', c.dataset.id === now[set.dataset.set]);
    this.still.setAttribute('aria-pressed', b.frozen); if (you) this.present.setAttribute('aria-pressed', !you.hidden);
  }
  // Tells the camera which part of the window the picture fills. app.js calls this whenever the window changes.
  aim() {
    const bar = this.bar.getBoundingClientRect(), beside = bar.left > 0, gap = innerHeight < 500 ? 8 : 18;
    const r = this.rect = fit(SHAPES[this.shape][1], { left: gap, top: gap, width: (beside ? bar.left : innerWidth) - 2 * gap, height: Math.max(80, (beside ? innerHeight : bar.top) - 2 * gap) });
    for (const k in r) this.frameBox.style[k] = `${r[k]}px`;
    this.get.follow().inset = { left: r.left, top: r.top, right: innerWidth - r.left - r.width, bottom: innerHeight - r.top - r.height };
  }

  // ---- opening and closing ----
  open() {
    const { get } = this, body = get.body(), follow = get.follow(); if (this.on || !body) return;
    this.on = true; this.wanted = false; this.moved = false; this.pose = null; this.posture = body.acting?.posture ?? 'stand';
    if (body.exprTarget === 'neutral') body.exprTarget = 'smile';
    this.style = 'natural'; this.blur = this.light = 1; this.shape ??= innerWidth > innerHeight ? 'photo' : 'portrait';
    this.root.querySelectorAll('input[type=range]').forEach(i => { i.value = i.dataset.start; });
    this.before = { goal: { ...follow.goal }, slide: follow.slide.clone(), held: follow.held, hidden: get.you?.()?.hidden ?? false, back: document.activeElement };
    if (get.you?.()?.body) { follow.body = body; follow.chase = null; } // her camera, not the one behind the user's character
    for (const b of this.tabs.children) { if (b.dataset.id === 'You') b.hidden = !get.you?.()?.spot; if (b.dataset.id === 'Look') b.hidden = !get.film().on; }
    document.body.classList.add('shooting'); this.root.hidden = false; this.tab('Pose'); this.look(); this.shutter.focus({ preventScroll: true });
  }
  close() {
    if (!this.on) return;
    const { get, before } = this, body = get.body(), follow = get.follow(), you = get.you?.();
    this.again(); this.on = this.wanted = false; this.root.hidden = true; document.body.classList.remove('shooting'); get.film().finish();
    if (body.acting?.main.current.name === SITTING) body.acting.main.current.loop = false; // back to her usual fidgeting
    if (this.moved) body.relax(); else if (this.pose) body.play({ steps: [poseStep('natural', null, 0)], repeat: 1, after: 'hold' }); else body.frozen = false;
    body.exprTarget = 'neutral'; body.gazeName = 'viewer'; body.glanceAt = body.time + 2;
    Object.assign(follow.goal, before.goal); follow.slide.copy(before.slide); follow.held = before.held;
    if (you?.body) { you.hidden = before.hidden; you.follow?.(); }
    get.reframe(); before.back?.focus?.({ preventScroll: true });
  }

  // ---- posing ----
  setPosture(id) {
    const body = this.get.body(); if (id === this.posture) return;
    if (id === 'stand') body.relax(); else body.play(id);
    this.posture = id; this.moved = true; this.turned = false;
    if (!this.pose || this.pose === 'shoulder') this.pose = 'natural';
    body.play({ steps: [poseStep(this.pose)], repeat: 1, after: 'hold' }, { queue: true });
    this.mark();
  }
  setPose(id) {
    const body = this.get.body(), turn = POSES[id][3]; let to = null;
    if (turn) { this.facing = this.turned ? this.facing : body.base['body.turn']; to = this.facing + turn; this.turned = this.moved = true; if (this.posture !== 'stand') { body.relax(); this.posture = 'stand'; } }
    else if (this.turned) { to = this.facing; this.turned = false; }
    // Getting up or sitting down is finished first. Only the newest pose waits, so quick changes of mind don't play one after another.
    body.queue = body.queue.filter(s => !s.pose);
    body.play({ steps: [poseStep(id, to)], repeat: 1, after: 'hold' }, { queue: body.queue.length > 0 || !!body.acting?.scene?.end });
    this.pose = id; this.mark();
  }
  faceMe() {
    const body = this.get.body(), at = this.get.camera().position, was = body.base['body.turn']; if (this.posture !== 'stand') return this.setPosture('stand');
    let by = Math.atan2(at.x - body.v['body.x'], at.z - body.v['body.z']) * 180 / Math.PI - was; by -= Math.round(by / 360) * 360;
    this.turned = false; this.moved = true; if (!this.pose || this.pose === 'shoulder') this.pose = 'natural';
    body.play({ steps: [poseStep(this.pose, was + by)], repeat: 1, after: 'hold' }); this.mark();
  }
  showYou(on) { this.get.you().hidden = !on; this.mark(); }
  // Puts the user's character at her side and widens the view to take in both.
  standTogether() {
    const body = this.get.body(), you = this.get.you(), follow = this.get.follow(); if (this.posture !== 'stand') this.setPosture('stand');
    const v = this.moved && !this.turned && body.queue.length ? { x: 0, z: 0, turn: 0 } : { x: body.v['body.x'], z: body.v['body.z'], turn: this.turned ? this.facing : body.v['body.turn'] };
    const a = v.turn * Math.PI / 180, side = v.x > 0.6 ? -0.55 : 0.55, dx = Math.cos(a) * side, dz = -Math.sin(a) * side;
    this.showYou(true); you.stand({ x: v.x + dx, z: v.z + dz, turn: v.turn });
    follow.goal.yaw = a + Math.round((follow.goal.yaw - a) / (2 * Math.PI)) * 2 * Math.PI; follow.goal.zoom = Math.max(2.5, follow.goal.zoom); follow.held = follow.goal.zoom; follow.slide.set(dx / 2, 0, dz / 2);
  }
  look() { this.get.film().finish({ ...STYLES[this.style][1], blur: this.blur, light: this.light }); }

  // ---- every frame ----
  // Before her body moves: she looks into the lens and doesn't glance about.
  ready() {
    const b = this.get.body(), acting = b.acting, now = acting?.main.current; if (!this.on) return;
    // Most seated recordings look round the room. This one sits quietly and faces ahead.
    if (acting?.mode === 'sit' && !acting.scene && now.name !== SITTING) acting.main.start(SITTING, { fade: 0.6, loop: true });
    b.viewer = this.get.camera().position; b.listening = false; b.glance = [0, 0]; b.glanceAt = b.time + 1; if (this.wanted) b.blinkAt = Math.max(b.blinkAt, b.time + 0.5);
  }
  // After the frame is drawn. A blink in progress is allowed to finish first.
  drawn() { if (!this.on || !this.wanted || this.taking || this.get.body().blink > 0) return; this.wanted = false; this.take(); }

  // ---- the picture ----
  // Draws the part of the view inside the frame again, at the size of the finished photo.
  take() {
    const { get, rect: r } = this, renderer = get.renderer(), camera = get.camera(), long = Math.min(matchMedia('(pointer: coarse)').matches ? 1920 : 2400, renderer.capabilities.maxTextureSize), [w, h] = sizeOf(SHAPES[this.shape][1], long);
    const view = { ...camera.view }, ratio = renderer.getPixelRatio(), out = el('canvas', { width: w, height: h }), c = renderer.domElement;
    this.taking = true;
    try {
      renderer.setPixelRatio(1); renderer.setSize(w, h, false);
      camera.setViewOffset(view.fullWidth, view.fullHeight, view.offsetX + r.left, view.offsetY + r.top, r.width, r.height); get.draw();
      out.getContext('2d').drawImage(c, 0, 0, w, h);
    } finally {
      camera.setViewOffset(view.fullWidth, view.fullHeight, view.offsetX, view.offsetY, view.width, view.height);
      renderer.setPixelRatio(ratio); renderer.setSize(c.clientWidth, c.clientHeight, false); get.draw(); this.taking = false;
    }
    out.toBlob(blob => { if (this.on) this.show(blob); }, 'image/jpeg', 0.94);
  }
  show(blob) {
    if (!blob) { this.status.textContent = ''; return; }
    dispatchEvent(new CustomEvent('companion:did', { detail: { what: 'photo', id: document.body.dataset.place ?? 'home' } }));
    this.shot = { blob, name: fileName(this.get.name()), url: URL.createObjectURL(blob) };
    this.picture.src = this.shot.url; this.status.textContent = 'Only you can see this. It isn’t kept unless you save it.'; this.saveButton.disabled = false; this.saveButton.textContent = 'Save photo';
    this.result.hidden = false; this.frameBox.hidden = this.bar.hidden = true; this.saveButton.focus({ preventScroll: true });
  }
  again() {
    if (this.shot) { const { url } = this.shot; this.picture.removeAttribute('src'); setTimeout(() => URL.revokeObjectURL(url), 60000); }
    this.shot = null; this.result.hidden = true; this.frameBox.hidden = this.bar.hidden = false; if (this.on) this.shutter.focus({ preventScroll: true });
  }
  async save() {
    const shot = this.shot; if (!shot) return; const say = t => { if (this.shot === shot) this.status.textContent = t; };
    this.saveButton.disabled = true;
    try {
      const downloads = await this.saver;
      if (downloads) await downloads.save({ filename: shot.name, data: shot.blob });
      else if (window.claude) throw new Error('no downloads here');
      else { const a = el('a', { href: shot.url, download: shot.name }); document.body.append(a); a.click(); a.remove(); }
      say(`Saved as ${shot.name}.`); if (this.shot === shot) this.saveButton.textContent = 'Save again';
    } catch (e) { console.warn('Photo not saved.', e); say('It wasn’t saved. You can try again, or right-click the photo (press and hold on a phone) to save it.'); }
    if (this.shot === shot) this.saveButton.disabled = false;
  }
}
