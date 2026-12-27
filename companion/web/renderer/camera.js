import { Vector3 as V3, MathUtils } from 'three';
import { calm } from './calm.js';
import { groundAt, wide } from './floor.js';

// One continuous, free camera: drag to orbit, scroll or pinch to zoom, right-drag to slide the view off her.
// It goes anywhere: through walls, under the floor, far away. Reset view is the way back.
// Input only moves the goals; update() eases the camera toward them, so nothing ever jumps.
const { clamp } = MathUtils, TURN = Math.PI * 2;
const NEAR = 0.15, FAR = 25;    // metres from the point it looks at: just off her skin, to well outside the room
const FACE = 0.8, WHOLE = 4.4;  // closer than the first it looks at her face, beyond the second at the middle of her body
const STEEP = 89.5 * Math.PI / 180; // straight down or up, short of flipping over
const LENS = 2 * Math.tan(15 * Math.PI / 180); // height seen per metre of distance, for the 30 degree lens
const WIDE = 4.9; // far enough to see all of her upside down
const HOME = { yaw: 0, pitch: 0.03, zoom: 1.85 };
const BEHIND = { pitch: 0.16, zoom: 3.7 }; // following the user's own character
const RIDING = 6.8;
const INSIDE = 0.5, OUTSIDE = 1.1; // their own character: nearer than the first it sees through their eyes, beyond the second from behind them, gliding in between
const SEEN = { lens: 30, eyes: 62 }; // degrees seen from top to bottom, from outside and through their eyes
const VIEWS = { face: 0.78, half: HOME.zoom, full: 3.9 };

export class FollowCamera {
  constructor(camera, canvas, scene) {
    this.camera = camera; this.scene = scene; this.canvas = canvas; this.body = null; this.chase = null; // chase: { side } when it follows someone from behind, a little off to one side
    this.goal = { ...HOME }; this.now = { ...HOME };
    this.inset = { left: 0, right: 0, top: 0, bottom: 0 }; // pixels of the canvas covered by panels; she is centred in what is left
    this.shown = null; this.focus = null; this.eyes = null; this.walked = null; this.tall = 1; this.fog = null; this.back = 0; this.mine = false;
    this.slid = new V3(); this.slide = new V3(); this.held = null; // how far the view has been slid off her, now and wanted, and the zoom it was slid at
    this.w = this.h = 1; this.key = '';
    this.tmp = [new V3(), new V3(), new V3(), new V3()];
    this.feel = { turn: 1, zoom: 1, flipX: false, flipY: false, ease: 1 }; // the user's own settings; ease 0 moves at once
    this.listen();
  }
  resize(w, h) { this.w = Math.max(1, w); this.h = Math.max(1, h); this.shown = null; }

  // ---- what the user does ----
  orbit(dx, dy) {
    const g = this.goal, f = this.feel; g.yaw -= dx * 0.0055 * f.turn * (f.flipX ? -1 : 1);
    g.pitch = clamp(g.pitch + dy * 0.0045 * f.turn * (f.flipY ? -1 : 1), -STEEP, STEEP);
  }
  zoom(by) {
    if (this.back > 0.01 && !this.mine) { this.mine = true; this.goal.zoom = this.now.zoom += Math.max(0, WIDE - this.now.zoom) * this.back; this.back = 0; }
    const g = this.goal; g.zoom = clamp(g.zoom * by, NEAR, FAR);
    if (this.chase && !this.other && g.zoom < OUTSIDE) g.zoom = by < 1 ? NEAR : OUTSIDE + 0.1; // never left halfway into their head
  }
  // How far the view is through their own eyes: 0 from outside, 1 in first person.
  get within() { return this.chase && !this.other ? 1 - MathUtils.smoothstep(this.now.zoom, INSIDE, OUTSIDE) : 0; }
  // Turns the view to a heading in degrees, the short way round.
  face(turn) { const yaw = (turn + 180) * Math.PI / 180; this.goal.yaw = yaw + Math.round((this.goal.yaw - yaw) / TURN) * TURN; }
  // Moves the view sideways and up or down, at the speed of the pointer.
  pan(dx, dy) {
    if (this.within > 0.5) { this.orbit(dx, dy); return; } // through their eyes, every drag looks around
    this.held ??= this.now.zoom; // from here on zooming goes toward this spot, not her face
    const m = this.now.zoom * LENS / this.tall, e = this.camera.matrixWorld.elements;
    this.slide.x += (e[4] * dy - e[0] * dx) * m; this.slide.y += (e[5] * dy - e[1] * dx) * m; this.slide.z += (e[6] * dy - e[2] * dx) * m;
  }
  // In the saddle there is a whole horse to see, so the view stands further back, and comes nearer again afterwards.
  ride(on) { if (on === !!this.riding) return; this.riding = on; if (this.within > 0.5) return; this.goal.zoom = on ? Math.max(this.goal.zoom, RIDING) : this.goal.zoom * BEHIND.zoom / RIDING; }
  // Follows someone else, gliding over to them.
  watch(body, chase = null) {
    const was = this.walked; this.body = body; this.chase = chase; this.walked = null; this.walk();
    if (was && this.walked) { this.slid.x += was.x - this.walked.x; this.slid.z += was.z - this.walked.z; }
    this.view('half');
  }
  // Brings a view that was slid aside back to the one it follows.
  recentre() { this.slide.set(0, 0, 0); this.held = null; }
  view(name) {
    this.other = null;
    if (this.chase) { Object.assign(this.goal, BEHIND); if (this.riding) this.goal.zoom = RIDING; this.face(this.body.v['body.turn']); this.recentre(); return; }
    this.goal = { yaw: Math.round(this.goal.yaw / TURN) * TURN, pitch: HOME.pitch, zoom: VIEWS[name] ?? HOME.zoom };
    this.slide.set(0, 0, 0); this.held = null;
  }
  // Looks at something else in the room. at: gives its place each frame.
  peek(at, zoom = 2.5, pitch = 0.22) { this.view('half'); this.other = at; Object.assign(this.goal, { zoom, pitch }); }
  // Glides to a point in the room and stays there, or to one of the views of `her` when there is no point. Her views turn with her.
  show({ point, view, yaw = 0, pitch = HOME.pitch, zoom = VIEWS[view] ?? HOME.zoom }, her = this.body) {
    if (her !== this.body || this.chase) this.watch(her); if (!point) yaw += (her?.v['body.turn'] ?? 0) * Math.PI / 180;
    this.goal = { yaw: yaw + Math.round((this.goal.yaw - yaw) / TURN) * TURN, pitch, zoom }; this.slide.set(0, 0, 0); this.held = this.other = null;
    if (point) { this.held = zoom; const at = this.lookAt(zoom, this.tmp[0]); this.slide.set(point[0] - at.x - (this.walked?.x ?? 0), point[1] - at.y, point[2] - at.z - (this.walked?.z ?? 0)); }
  }
  // Where the user had the camera, to go back to later.
  get place() { return { goal: { ...this.goal }, slide: this.slide.clone(), held: this.held, body: this.body, chase: this.chase }; }
  set place(p) { if (p.body !== this.body || p.chase !== this.chase) this.watch(p.body, p.chase); this.goal = { ...p.goal, yaw: p.goal.yaw + Math.round((this.goal.yaw - p.goal.yaw) / TURN) * TURN }; this.slide.copy(p.slide); this.held = p.held; }
  listen() {
    const c = this.canvas, held = new Map(); let gap = 0;
    c.style.touchAction = 'none'; c.style.cursor = 'grab'; c.tabIndex = 0;
    const spread = () => { const [a, b] = [...held.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    c.addEventListener('pointerdown', e => {
      if (held.size > 1) return;
      if (e.button === 1) e.preventDefault(); // no browser autoscroll
      held.set(e.pointerId, { x: e.clientX, y: e.clientY, slides: e.button > 0 || e.shiftKey }); c.setPointerCapture(e.pointerId); c.style.cursor = 'grabbing';
      if (held.size === 2) gap = spread();
    });
    c.addEventListener('pointermove', e => {
      const p = held.get(e.pointerId); if (!p) return;
      const by = p.slides || held.size > 1 ? 'pan' : 'orbit'; this[by]((e.clientX - p.x) / held.size, (e.clientY - p.y) / held.size); p.x = e.clientX; p.y = e.clientY;
      if (held.size === 2) { const g = spread(); if (g > 10 && gap > 10) this.zoom(gap / g); gap = g; }
    });
    const drop = e => { held.delete(e.pointerId); if (!held.size) c.style.cursor = 'grab'; };
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) c.addEventListener(n, drop);
    c.addEventListener('contextmenu', e => e.preventDefault()); // the right button slides the view
    c.addEventListener('wheel', e => {
      e.preventDefault();
      const px = e.deltaY * [1, 33, 400][e.deltaMode]; // lines and pages, as some browsers send them
      this.zoom(Math.exp(clamp(px, -200, 200) * (e.ctrlKey ? 0.01 : 0.0018) * this.feel.zoom)); // a trackpad pinch arrives as small ctrl+wheel steps
    }, { passive: false });
    c.addEventListener('dblclick', () => { if (!this.chase) this.view('half'); });
    c.addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const by = e.shiftKey ? 'pan' : 'orbit';
      const act = { ArrowLeft: () => this[by](40, 0), ArrowRight: () => this[by](-40, 0), ArrowUp: () => this[by](0, 30), ArrowDown: () => this[by](0, -30),
        '+': () => this.zoom(0.85), '=': () => this.zoom(0.85), '-': () => this.zoom(1.18), _: () => this.zoom(1.18), Home: () => this.view('half') }[e.key];
      if (act) { e.preventDefault(); act(); }
    });
  }

  // ---- every frame, after the body has moved ----
  update(dt) {
    const { goal, now, camera } = this, first = !this.focus;
    const still = first || calm.matches || !this.feel.ease;
    const near = rate => still ? 1 : 1 - Math.exp(-dt * rate * this.feel.ease);
    this.walk();
    for (const k in now) now[k] += (goal[k] - now[k]) * near(k === 'zoom' ? 9 : 14);

    // Held relative to where she stands, so small sways are softened but the camera never trails behind her.
    // For a handstand or a flip it draws back to show all of her and returns afterwards, unless the user moves the zoom or the view meanwhile.
    const over = !!this.body?.tumbling; if (!over) this.mine = false;
    this.back += ((over && !this.mine && !this.held ? 1 : 0) - this.back) * near(3.5); const far = now.zoom + Math.max(0, WIDE - now.zoom) * this.back;
    const want = this.lookAt(this.held ?? far, this.tmp[0]);
    if (first) this.focus = want.clone(); else this.focus.lerp(want, near(5));
    this.slid.lerp(this.slide, near(14));
    const at = this.tmp[1].copy(this.focus).add(this.slid); at.x += this.walked?.x ?? 0; at.z += this.walked?.z ?? 0;
    this.aside = (this.aside ?? 0) + ((this.other ? 1 : 0) - (this.aside ?? 0)) * near(4); if (this.other) this.seen = this.other().clone(); if (this.seen && this.aside > 1e-3) at.lerp(this.tmp[3].copy(this.seen).add(this.slid), this.aside);

    const side = (this.chase?.side ?? 0) * clamp((now.zoom - 0.6) / 2, 0, 1.6) * (1 - this.aside); at.x += Math.cos(now.yaw) * side; at.z -= Math.sin(now.yaw) * side;
    const within = this.within, lens = MathUtils.lerp(SEEN.lens, SEEN.eyes, within); if (lens !== camera.fov) { camera.fov = lens; this.key = ''; }
    this.frame(near(9));
    const flat = Math.cos(now.pitch), dir = this.tmp[2].set(Math.sin(now.yaw) * flat, Math.sin(now.pitch), Math.cos(now.yaw) * flat);
    camera.position.copy(at).addScaledVector(dir, far);
    // Out in the hills it rises over the ground behind them. Dragged below level it goes under, as anywhere else.
    if (wide()) { const p = camera.position, up = goal.pitch > 0 ? Math.max(0, groundAt(p.x, p.z) + 0.45 - p.y) : 0; this.over = first ? up : (this.over ?? 0) + (up - (this.over ?? 0)) * near(up > this.over ? 10 : 2.5); p.y += this.over; }
    camera.lookAt(at);
    // The same direction from their eyes, with most of the bobbing of a walk taken out.
    const eyes = this.chase && this.spot('Head', this.tmp[3]);
    if (eyes) {
      eyes.x -= this.walked.x; eyes.z -= this.walked.z; eyes.y += 0.09; if (this.eyes) this.eyes.lerp(eyes, 1 - Math.exp(-dt * 5)); else this.eyes = eyes.clone();
      if (within) camera.position.lerp(eyes.copy(this.eyes).setX(this.eyes.x + this.walked.x).setZ(this.eyes.z + this.walked.z), within);
    } else this.eyes = null;
    camera.updateMatrixWorld();

    // From far off, the haze moves back with the camera so that she stays clear.
    const fog = this.scene?.fog; if (!fog) return;
    if (this.fog?.of !== fog) this.fog = { of: fog, near: fog.near, far: fog.far };
    const back = Math.max(0, far - WHOLE); fog.near = this.fog.near + back; fog.far = this.fog.far + back;
  }

  // Where the one being looked at stands, for the walls that make way for the view.
  get subject() { return this.other && this.seen ? this.seen : this.walked ?? { x: 0, z: 0 }; }
  spot(name, out) { const b = this.body?.bones[name]; if (!b) return null; b.updateWorldMatrix(true, false); return out.setFromMatrixPosition(b.matrixWorld); }

  // When she walks toward or away from the viewer the camera stays put, so "come closer" really brings her closer.
  walk() {
    const v = this.body?.v; if (!v) return;
    const x = (v['body.x'] ?? 0) + (this.body.drift?.x ?? 0), z = (v['body.z'] ?? 0) + (this.body.drift?.z ?? 0);
    if (this.walked && !this.chase && !this.other && !this.body.tumbling && !this.body.active?.home) { // a tumble carries the camera along
      const nearer = (x - this.walked.x) * Math.sin(this.now.yaw) + (z - this.walked.z) * Math.cos(this.now.yaw);
      for (const o of [this.goal, this.now]) o.zoom = clamp(o.zoom - nearer, Math.min(o.zoom, 0.55), FAR); // she stops short of the lens
    }
    this.walked = { x, z };
    // As she lies down the view lifts once, to see her from above rather than from her feet. After that it is the user's again.
    const flat = Math.max(Math.abs(Math.sin((v['body.pitch'] ?? 0) * Math.PI / 180)), Math.abs(Math.sin((v['body.roll'] ?? 0) * Math.PI / 180))), lying = flat > 0.95 && Math.abs(this.body?.speed?.['body.pitch'] ?? 0) + Math.abs(this.body?.speed?.['body.roll'] ?? 0) < 60; if (lying && !this.lying) this.goal.pitch = Math.max(this.goal.pitch, 0.85); this.lying = lying;
  }

  // Far out it looks at the middle of her body, close in at her face, with a smooth path between. Relative to where she stands.
  lookAt(zoom, out) {
    const [, a, b, c] = this.tmp, l = this.spot('LeftEye', a), r = this.spot('RightEye', b), head = this.spot('Head', c);
    if (l && r) out.addVectors(l, r).multiplyScalar(0.5).y -= 0.035;
    else if (head) out.copy(head).y += 0.09; else out.set(0, 1.56, 0);
    const far = clamp(Math.log(zoom / FACE) / Math.log(WHOLE / FACE), 0, 1) ** 1.4, hips = this.spot('Hips', a) ?? a.set(0, 0, 0);
    const low = this.body?.level ?? 0; a.set(hips.x, low + Math.max(0.2, (out.y - low) * 0.55) * (1 - this.back) + Math.max(0.45, hips.y) * this.back, hips.z); out.lerp(a, far);
    out.x -= this.walked?.x ?? 0; out.z -= this.walked?.z ?? 0; return out;
  }
  // Fits the view into the part of the canvas that no panel covers, with her in its middle. A narrow part shows more above and below, so she still fits across.
  frame(ease) {
    const { w, h, inset } = this; this.shown ??= { ...inset };
    for (const k in this.shown) { const by = inset[k] - this.shown[k]; this.shown[k] = Math.abs(by) < 0.5 ? inset[k] : this.shown[k] + by * ease; }
    const s = this.shown, key = [w, h, s.left, s.right, s.top, s.bottom].join(); if (key === this.key) return; this.key = key;
    const wide = Math.max(80, w - s.left - s.right), clear = Math.max(80, h - s.top - s.bottom), tall = this.tall = Math.min(clear, wide / 0.55);
    this.camera.setViewOffset(wide, tall, -s.left, (tall - clear) / 2 - s.top, w, h); // also sets the shape of the view
  }
}
