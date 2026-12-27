// What makes her a hologram on a desk instead of a person in a room: the light she stands on, and the seat of light she sits on.
import * as THREE from 'three';
import { SEAT } from '../renderer/room.js';

export const EFFECTS = { none: 0, subtle: 0.45, strong: 1 };
const glowing = (color, fragment, more = {}) => new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(color) }, much: { value: 1 }, time: { value: 0 }, ...more }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: 'varying vec2 at; varying vec3 spot; void main() { at = uv; spot = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
  fragmentShader: `varying vec2 at; varying vec3 spot; uniform vec3 color; uniform float much, time; void main() { float a = 0.0; ${fragment} gl_FragColor = vec4( color, clamp( a, 0.0, 1.0 ) * much ); }`,
});

export class Holo {
  constructor(scene) {
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), glowing('#7fdcff', `
      float r = length( at - 0.5 ) * 2.0, turn = atan( at.y - 0.5, at.x - 0.5 );
      a = exp( - pow( ( r - 0.62 ) * 70.0, 2.0 ) ) * 0.75 + exp( - pow( ( r - 0.74 ) * 110.0, 2.0 ) ) * 0.45 * step( 0.2, fract( turn * 3.8197 + time * 0.05 ) );
      a += 0.28 * smoothstep( 0.72, 0.0, r ) + 0.10 * exp( - pow( ( r - 0.62 ) * 9.0, 2.0 ) );`));
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 0.002; this.ring.renderOrder = -1; scene.add(this.ring);
    const wide = 0.9, deep = SEAT.front - SEAT.back, box = new THREE.BoxGeometry(wide, SEAT.y, deep);
    this.seat = new THREE.Group(); this.seat.position.set(SEAT.x, SEAT.y / 2, (SEAT.front + SEAT.back) / 2); this.seat.visible = false;
    this.seat.add(new THREE.Mesh(box, glowing('#7fdcff', 'vec2 e = min( at, 1.0 - at ); a = 0.13 + 0.7 * smoothstep( 0.022, 0.0, min( e.x, e.y ) ) + 0.10 * at.y;'))); scene.add(this.seat); this.sat = 0;
    this.lights = []; scene.traverse(o => { if (o.isSpotLight) this.lights.push([o.position, o.position.clone()], [o.target.position, o.target.position.clone()]); });
  }
  update(dt, body, effect) {
    const now = body.acting?.main.current.name ?? '', much = 0.25 + 0.75 * EFFECTS[effect], m = this.ring.material.uniforms;
    m.time.value += dt; m.much.value = effect === 'none' ? 0 : much;
    this.ring.position.x = body.v['body.x']; this.ring.position.z = body.v['body.z'];
    for (const [now, from] of this.lights) now.set(from.x + body.v['body.x'], from.y, from.z + body.v['body.z']); // her light goes with her
    const sits = body.acting?.posture === 'sit' || /sit_down|sit_up|^seat/.test(`${body.acting?.scene?.name} ${now}`);
    this.sat += ((sits ? 1 : 0) - this.sat) * Math.min(1, dt * 5); this.seat.visible = this.sat > 0.01; this.seat.children[0].material.uniforms.much.value = this.sat * 0.8;
  }
}

// One fixed lens in front of her. She can be turned; when she walks, `walked` says how far across the screen, and her window moves instead.
const VIEWS = { whole: { mid: 0.90, tall: 2.12, fade: 0 }, half: { mid: 1.36, tall: 1.0, fade: 0.16 } };
export class Lens {
  constructor(camera) { this.camera = camera; this.yaw = this.turned = 0; this.v = { ...VIEWS.whole }; this.hips = new THREE.Vector3(); this.at = null; this.low = this.aside = this.asideTo = 0; }
  view(name) { this.goal = VIEWS[name] ?? VIEWS.whole; }
  turn(dx) { this.yaw -= dx * 0.008; }
  resize(w, h) { this.w = w; this.h = h; this.camera.aspect = w / h; this.place(); }
  // `asideTo` is how much of the window's width she stands away from its middle, to leave room for her words.
  place() { this.camera.setViewOffset(this.w, this.h, -this.aside * this.w, 0, this.w, this.h); }
  // Returns the pixels she walked sideways.
  update(dt, body) {
    const near = r => 1 - Math.exp(-dt * r), c = this.camera, x = body.v['body.x'], z = body.v['body.z'], tilt = Math.max(Math.abs(body.v['body.pitch'] ?? 0), Math.abs(body.v['body.roll'] ?? 0));
    for (const k in this.v) this.v[k] += (this.goal[k] - this.v[k]) * near(6); this.turned += (this.yaw - this.turned) * near(12);
    if (Math.abs(this.asideTo - this.aside) > 0.0005) { this.aside += (this.asideTo - this.aside) * near(4); this.place(); }
    // Lying down, she is seen from a little above, with her hips in the middle instead of her feet.
    this.low += ((tilt > 45 ? 1 : 0) - this.low) * near(4);
    const side = { x: Math.cos(this.turned), z: -Math.sin(this.turned) }, moved = this.at ? (x - this.at.x) * side.x + (z - this.at.z) * side.z : 0; this.at = { x, z };
    const far = this.v.tall / 2 / Math.tan(c.fov * Math.PI / 360) * (1 + 0.25 * this.low), up = 0.07 + 0.75 * this.low, mid = this.v.mid * (1 - 0.6 * this.low);
    const hips = body.bones.Hips.getWorldPosition(this.hips), cx = x + (hips.x - x) * this.low, cz = z + (hips.z - z) * this.low;
    c.position.set(cx + Math.sin(this.turned) * Math.cos(up) * far, mid + Math.sin(up) * far, cz + Math.cos(this.turned) * Math.cos(up) * far); c.lookAt(cx, mid, cz); c.updateMatrixWorld();
    return moved * this.h / this.v.tall;
  }
}
