// The balls, the cues and the aiming line on the pool table in the games room. How the balls move is in web/pool.js.
import * as THREE from 'three';
import { R } from '../pool.js';
import { onRoom } from './room.js';

export const TABLE = { x: 6.45, z: 2.05, top: 0.8, rim: 0.845, w: 0.73, l: 1.24 }; // rim: how high the rails are; w and l: half its size with them
const COLOURS = ['#f3ead6', '#e2a91d', '#2350a8', '#bd2b28', '#51317f', '#d9641e', '#1c6b45', '#6f1f27', '#141416'], LONG = 1.45, UP = new THREE.Vector3(0, 1, 0);
const paint = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness, fog: false });
function skin(n) {
  const cv = Object.assign(document.createElement('canvas'), { width: 256, height: 128 }), c = cv.getContext('2d'), colour = COLOURS[n > 8 ? n - 8 : n]; c.fillStyle = n > 8 ? COLOURS[0] : colour; c.fillRect(0, 0, 256, 128); if (n > 8) { c.fillStyle = colour; c.fillRect(0, 30, 256, 68); }
  if (n) for (const x of [64, 192]) { c.fillStyle = COLOURS[0]; c.beginPath(); c.ellipse(x, 64, 21, 21, 0, 0, 7); c.fill(); c.fillStyle = '#141416'; c.font = '700 27px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(n, x, 66); if (n === 6 || n === 9) c.fillRect(x - 8, 78, 16, 2.5); }
  else for (const x of [64, 192]) { c.fillStyle = '#b5302a'; c.beginPath(); c.arc(x, 64, 4, 0, 7); c.fill(); } // so that it can be seen to roll
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; return map;
}
function spot() { const cv = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), c = cv.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#000000e0'); g.addColorStop(0.45, '#00000090'); g.addColorStop(1, '#00000000'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv); }
function stick(colour) {
  const g = new THREE.Group(), part = (a, b, from, to, m) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(b, a, to - from, 14).rotateX(-Math.PI / 2).translate(0, 0, -(from + to) / 2), m); g.add(o); }; // the tip is at 0 and the rest behind it
  part(0.0062, 0.0062, 0, 0.012, paint('#3f6f8c', 0.9)); part(0.0066, 0.0064, 0.012, 0.035, paint('#e9e2d0', 0.4)); part(0.0112, 0.0066, 0.035, 0.85, paint('#c89d62', 0.4)); part(0.0148, 0.0114, 0.85, LONG, paint(colour, 0.35)); part(0.0152, 0.0152, 1.15, 1.17, paint('#c79a4b', 0.3, 1)); g.visible = false; return g;
}
export class PoolTable {
  constructor(scene) {
    const g = this.group = new THREE.Group(); g.name = 'pool'; g.visible = false; g.position.set(TABLE.x, TABLE.top, TABLE.z); (scene.getObjectByName('apartment') ?? scene).add(g); onRoom(id => { if (id === 'games') g.visible = true; });
    const round = new THREE.SphereGeometry(R, 28, 18), dark = new THREE.MeshBasicMaterial({ map: spot(), transparent: true, depthWrite: false, fog: false }), flat = new THREE.PlaneGeometry(R * 4.4, R * 4.4).rotateX(-Math.PI / 2);
    this.balls = Array.from({ length: 16 }, (_, n) => { const o = new THREE.Mesh(round, new THREE.MeshStandardMaterial({ map: skin(n), roughness: 0.14, fog: false })), s = new THREE.Mesh(flat, dark); o.quaternion.setFromEuler(new THREE.Euler(n * 1.3, n * 2.1, n * 0.7)); s.renderOrder = 2; g.add(o, s); o.userData = { shade: s, sunk: 0, was: null }; return o; });
    this.mine = stick('#22344f'); this.hers = stick('#7a1f2b'); g.add(this.mine, this.hers);
    // The aiming line: where the cue ball goes, where it is when it hits, and which way the other ball leaves.
    const line = () => new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ color: '#fff6df', transparent: true, opacity: 0.75, depthWrite: false, fog: false })); this.path = line(); this.away = line(); this.ghost = new THREE.Mesh(new THREE.RingGeometry(R * 0.86, R, 40).rotateX(-Math.PI / 2), this.path.material);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(R * 1.35, R * 1.6, 40).rotateX(-Math.PI / 2), this.path.material); this.guide = new THREE.Group(); this.guide.add(this.path, this.away, this.ghost); this.guide.visible = this.ring.visible = false; for (const o of [this.path, this.away, this.ghost, this.ring]) { o.position.y = 0.004; o.renderOrder = 3; } g.add(this.guide, this.ring); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3();
  }
  // Puts the balls where the game has them. The ones that went in sink out of sight.
  show(balls, dt = 0) {
    for (const b of balls) {
      const o = this.balls[b.n], u = o.userData, v = Math.hypot(b.rx, b.rz); if (b.on) u.sunk = 0; else u.sunk = dt ? Math.min(1, u.sunk + dt * 7) : 1;
      o.visible = u.sunk < 1; u.shade.visible = b.on; o.position.set(b.x, R - u.sunk * R * 2.4, b.z); u.shade.position.set(b.x, 0.0015, b.z); if (v && dt) o.quaternion.premultiply(this.q.setFromAxisAngle(this.v.set(b.rz / v, 0, -b.rx / v), v * dt / R));
    }
  }
  // Lays a cue behind the ball at x, z, pointing along `angle`, `back` from it. It lifts over the rail, or over another ball, when that is close. Returns the point `far` along it, in the room.
  aim(cue, x, z, angle, back = 0.03, balls = []) {
    let over = 0; const dx = Math.sin(angle), dz = Math.cos(angle); for (const b of balls) { const d = (x - b.x) * dx + (z - b.z) * dz; if (b.n && b.on && d > R && Math.abs((b.x - x) * dz - (b.z - z) * dx) < R + 0.008) over = Math.max(over, Math.atan2(R + 0.012, d - R * 0.6)); }
    const edge = Math.min((0.56 + Math.sign(dx) * x) / Math.abs(dx || 1e-9), (1.04 + Math.sign(dz) * z) / Math.abs(dz || 1e-9)), lift = Math.max(0.07, over, Math.atan2(TABLE.rim - TABLE.top - R + 0.022, Math.max(0.03, edge - R)));
    cue.visible = true; cue.rotation.set(lift, angle, 0, 'YXZ'); const flat = Math.cos(lift), off = R + back; cue.position.set(x - dx * off * flat, R + Math.sin(lift) * off, z - dz * off * flat); cue.updateMatrix();
  }
  along(cue, far, out = new THREE.Vector3()) { return out.set(0, 0, -far).applyMatrix4(cue.matrix).add(this.group.position); }
  // Stands a cue on the floor beside someone.
  stand(cue, x, z, up = 0) { cue.visible = true; cue.rotation.set(-Math.PI / 2, 0, 0); cue.position.set(x - TABLE.x, LONG + 0.01 + up - TABLE.top, z - TABLE.z); }
  sight(ball, s) {
    this.guide.visible = !!s; if (!s) return; const lay = (o, x, z, angle, long, wide) => { o.position.x = x; o.position.z = z; o.rotation.y = angle; o.scale.set(wide, 1, Math.max(0.001, long)); }, a = Math.atan2(s.x - ball.x, s.z - ball.z);
    lay(this.path, ball.x + Math.sin(a) * R, ball.z + Math.cos(a) * R, a, s.far - 2 * R, 0.0045); this.ghost.position.x = s.x; this.ghost.position.z = s.z; this.away.visible = !!s.hit; if (s.hit) { const b = Math.atan2(s.hit.x - s.x, s.hit.z - s.z); lay(this.away, s.hit.x + Math.sin(b) * R, s.hit.z + Math.cos(b) * R, b, 0.16, 0.0045); }
  }
  mark(ball) { this.ring.visible = !!ball; if (ball) { this.ring.position.x = ball.x; this.ring.position.z = ball.z; } }
  tidy() { this.mine.visible = this.hers.visible = this.guide.visible = this.ring.visible = false; }
}
