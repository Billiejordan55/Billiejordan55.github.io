import { Vector3 as V3, MathUtils } from 'three';

// One continuous third-person camera: drag to orbit, scroll or pinch to zoom from her whole body to her face.
// Input only moves the goals (yaw, pitch, zoom); update() eases the camera toward them, so nothing ever jumps.
const { clamp } = MathUtils, TURN = Math.PI * 2;
const NEAR = 0.55, FAR = 4.4;                 // metres from the point it looks at
const LOW = -25 * Math.PI / 180, HIGH = 60 * Math.PI / 180;
const FLOOR = 0.15, WALL = 5.1;               // lowest height, and furthest from the middle of the round backdrop
const ROOM = { x: [-3.75, 3.75], y: [FLOOR, 2.75], z: [-3.35, 4.55] }; // a little inside the walls and ceiling of her room
const HOME = { yaw: 0, pitch: 0.03, zoom: 1.85 };
const VIEWS = { face: 0.78, half: HOME.zoom, full: 3.9 };
// Parts of her the camera keeps clear of: from bone, to bone, metres.
const SOLID = [['Head', 'Hips', 0.3]];
for (const S of ['Left', 'Right']) SOLID.push([`${S}ForeArm`, `${S}HandMiddle1`, 0.16], [`${S}UpLeg`, `${S}Leg`, 0.2], [`${S}Leg`, `${S}Foot`, 0.17]);

export class FollowCamera {
  constructor(camera, canvas) {
    this.camera = camera; this.canvas = canvas; this.body = null;
    this.goal = { ...HOME }; this.now = { ...HOME };
    this.inset = { left: 0, right: 0, top: 0, bottom: 0 }; // pixels of the canvas covered by panels; she is centred in what is left
    this.shown = null; this.focus = null; this.walked = null; this.push = 0; this.w = this.h = 1; this.key = '';
    this.eye = new V3(); this.tmp = [new V3(), new V3(), new V3(), new V3()];
    this.listen();
  }
  resize(w, h) { this.w = Math.max(1, w); this.h = Math.max(1, h); this.shown = null; }

  // ---- what the user does ----
  orbit(dx, dy) {
    const g = this.goal; g.yaw -= dx * 0.0055;
    g.pitch = clamp(g.pitch + dy * 0.0045, this.lowest(g.zoom), HIGH);
  }
  zoom(by) { this.goal.zoom = clamp(this.goal.zoom * by, NEAR, FAR); }
  view(name) { this.goal = { yaw: Math.round(this.goal.yaw / TURN) * TURN, pitch: HOME.pitch, zoom: VIEWS[name] ?? HOME.zoom }; }
  listen() {
    const c = this.canvas, held = new Map(); let gap = 0;
    c.style.touchAction = 'none'; c.style.cursor = 'grab'; c.tabIndex = 0;
    const spread = () => { const [a, b] = [...held.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    c.addEventListener('pointerdown', e => {
      if (held.size > 1) return;
      held.set(e.pointerId, { x: e.clientX, y: e.clientY }); c.setPointerCapture(e.pointerId); c.style.cursor = 'grabbing';
      if (held.size === 2) gap = spread();
    });
    c.addEventListener('pointermove', e => {
      const p = held.get(e.pointerId); if (!p) return;
      this.orbit((e.clientX - p.x) / held.size, (e.clientY - p.y) / held.size); p.x = e.clientX; p.y = e.clientY;
      if (held.size === 2) { const g = spread(); if (g > 10 && gap > 10) this.zoom(gap / g); gap = g; }
    });
    const drop = e => { held.delete(e.pointerId); if (!held.size) c.style.cursor = 'grab'; };
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) c.addEventListener(n, drop);
    c.addEventListener('contextmenu', e => e.preventDefault()); // the right button drags too
    c.addEventListener('wheel', e => {
      e.preventDefault();
      const px = e.deltaY * [1, 33, 400][e.deltaMode]; // lines and pages, as some browsers send them
      this.zoom(Math.exp(clamp(px, -200, 200) * (e.ctrlKey ? 0.01 : 0.0018))); // a trackpad pinch arrives as small ctrl+wheel steps
    }, { passive: false });
    c.addEventListener('dblclick', () => this.view('half'));
    c.addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const act = { ArrowLeft: () => this.orbit(40, 0), ArrowRight: () => this.orbit(-40, 0), ArrowUp: () => this.orbit(0, 30), ArrowDown: () => this.orbit(0, -30),
        '+': () => this.zoom(0.85), '=': () => this.zoom(0.85), '-': () => this.zoom(1.18), Home: () => this.view('half') }[e.key];
      if (act) { e.preventDefault(); act(); }
    });
  }

  // ---- every frame, after the body has moved ----
  update(dt) {
    const { goal, now, camera } = this, first = !this.focus;
    const still = first || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const near = rate => still ? 1 : 1 - Math.exp(-dt * rate);
    this.walk();
    for (const k in now) now[k] += (goal[k] - now[k]) * near(k === 'zoom' ? 9 : 14);

    // Held relative to where she stands, so small sways are softened but the camera never trails behind her.
    const want = this.lookAt(now.zoom, this.tmp[0]);
    if (first) this.focus = want.clone(); else this.focus.lerp(want, near(5));
    const at = this.tmp[1].copy(this.focus); at.x += this.walked?.x ?? 0; at.z += this.walked?.z ?? 0;

    this.frame(near(9));
    let far = Math.min(now.zoom, this.toWall(at, this.aim(now.yaw, now.pitch)));
    const lying = clamp((Math.abs(this.body?.v['body.pitch'] ?? 0) - 30) / 60, 0, 1); // seen from above, not from her feet
    const pitch = Math.max(now.pitch, lying * 0.85, Math.asin(clamp((FLOOR - at.y) / far, -1, 1)));
    const dir = this.aim(now.yaw, pitch); far = Math.min(far, this.toWall(at, dir)); // the lift above can meet the ceiling sooner
    this.push += (this.clear(at, dir, far) - this.push) * near(12); far += this.push;
    this.eye.copy(at).addScaledVector(dir, far); this.eye.y = Math.max(this.eye.y, FLOOR);
    camera.position.copy(this.eye); camera.lookAt(at);
  }

  spot(name, out) { const b = this.body?.bones[name]; if (!b) return null; b.updateWorldMatrix(true, false); return out.setFromMatrixPosition(b.matrixWorld); }

  // When she walks toward or away from the viewer the camera stays put, so "come closer" really brings her closer.
  walk() {
    const v = this.body?.v; if (!v) return;
    const x = v['body.x'] ?? 0, z = v['body.z'] ?? 0;
    if (this.walked) {
      const nearer = (x - this.walked.x) * Math.sin(this.now.yaw) + (z - this.walked.z) * Math.cos(this.now.yaw);
      for (const o of [this.goal, this.now]) o.zoom = clamp(o.zoom - nearer, NEAR, FAR);
    }
    this.walked = { x, z };
  }

  // Far out it looks at the middle of her body, close in at her face, with a smooth path between. Relative to where she stands.
  lookAt(zoom, out) {
    const [, a, b, c] = this.tmp, l = this.spot('LeftEye', a), r = this.spot('RightEye', b), head = this.spot('Head', c);
    if (l && r) out.addVectors(l, r).multiplyScalar(0.5).y -= 0.035;
    else if (head) out.copy(head).y += 0.09; else out.set(0, 1.56, 0);
    const far = clamp(Math.log(zoom / 0.8) / Math.log(FAR / 0.8), 0, 1) ** 1.4, hips = this.spot('Hips', a) ?? a.set(0, 0, 0);
    a.set(hips.x, Math.max(0.2, out.y * 0.55), hips.z); out.lerp(a, far);
    out.x -= this.walked?.x ?? 0; out.z -= this.walked?.z ?? 0; return out;
  }
  lowest(zoom) { const y = this.focus?.y ?? 1.3; return clamp(Math.asin(clamp((FLOOR - y) / zoom, -1, 1)), LOW, 0); }

  aim(yaw, pitch) { const flat = Math.cos(pitch); return this.tmp[2].set(Math.sin(yaw) * flat, Math.sin(pitch), Math.cos(yaw) * flat); }

  // How far the camera can go in this direction before it reaches a wall or the ceiling. The floor is handled by the pitch.
  toWall(at, dir) {
    const flat = Math.max(1e-3, Math.hypot(dir.x, dir.z)), along = (at.x * dir.x + at.z * dir.z) / flat, c = at.x * at.x + at.z * at.z - WALL * WALL;
    let far = (-along + Math.sqrt(Math.max(0, along * along - c))) / flat;
    for (const k of ['x', 'y', 'z']) {
      if (dir[k] > 1e-4) far = Math.min(far, (ROOM[k][1] - at[k]) / dir[k]); else if (dir[k] < -1e-4 && k !== 'y') far = Math.min(far, (ROOM[k][0] - at[k]) / dir[k]);
    }
    return Math.max(0.35, far);
  }

  // How much further out the camera must sit so that it isn't inside her body, a hand or a knee.
  clear(at, dir, far) {
    if (!this.body) return 0;
    const parts = []; for (const [a, b, r] of SOLID) { const p = this.spot(a, new V3()), q = this.spot(b, new V3()); if (p && q) parts.push([p, q.sub(p), r]); }
    const eye = this.tmp[3], hit = d => { eye.copy(at).addScaledVector(dir, d); return parts.some(([p, q, r]) => { const t = clamp(((eye.x - p.x) * q.x + (eye.y - p.y) * q.y + (eye.z - p.z) * q.z) / Math.max(q.lengthSq(), 1e-6), 0, 1); return Math.hypot(eye.x - p.x - q.x * t, eye.y - p.y - q.y * t, eye.z - p.z - q.z * t) < r; }); };
    let extra = 0; while (extra < 1.2 && hit(far + extra)) extra += 0.03;
    return extra;
  }

  // Fits the view into the part of the canvas that no panel covers, with her in its middle. A narrow part shows more above and below, so she still fits across.
  frame(ease) {
    const { w, h, inset } = this; this.shown ??= { ...inset };
    for (const k in this.shown) { const by = inset[k] - this.shown[k]; this.shown[k] = Math.abs(by) < 0.5 ? inset[k] : this.shown[k] + by * ease; }
    const s = this.shown, key = [w, h, s.left, s.right, s.top, s.bottom].join(); if (key === this.key) return; this.key = key;
    const wide = Math.max(80, w - s.left - s.right), clear = Math.max(80, h - s.top - s.bottom), tall = Math.min(clear, wide / 0.55);
    this.camera.setViewOffset(wide, tall, -s.left, (tall - clear) / 2 - s.top, w, h); // also sets the shape of the view
  }
}
