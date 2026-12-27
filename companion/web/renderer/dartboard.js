// The face of the dartboard in the games room, the darts, and the mark that shows where the next one is going. The scoring is in web/darts.js.
import * as THREE from 'three';
import { NUMBERS, RINGS } from '../darts.js';
import { onRoom } from './room.js';

export const BOARD = { x: 5.35, y: 1.73, z: 4.755 }; // the wall behind it is at the far end, so somebody throwing looks along +z and their right is -x
const EDGE = 0.2265, UP = new THREE.Vector3(0, 0, 1);
function face() {
  const S = 768, cv = Object.assign(document.createElement('canvas'), { width: S, height: S }), c = cv.getContext('2d'), m = S / 2, k = m / EDGE, dark = '#17161a', pale = '#d9cba6', red = '#a5262b', green = '#14684a'; c.fillStyle = '#0d0d10'; c.beginPath(); c.arc(m, m, m, 0, 7); c.fill();
  const ring = (i, a, b, colour) => { const from = (i - 0.5) * Math.PI / 10 - Math.PI / 2, to = from + Math.PI / 10; c.beginPath(); c.arc(m, m, b * k, from, to); c.arc(m, m, a * k, to, from, true); c.closePath(); c.fillStyle = colour; c.fill(); };
  NUMBERS.forEach((n, i) => { const odd = i % 2; ring(i, 0, RINGS.double[1], odd ? pale : dark); for (const r of [RINGS.triple, RINGS.double]) ring(i, ...r, odd ? green : red); });
  c.strokeStyle = '#a9adb0'; c.lineWidth = 1.6; for (let i = 0; i < 20; i++) { const a = (i + 0.5) * Math.PI / 10; c.beginPath(); c.moveTo(m + Math.sin(a) * RINGS.outer * k, m - Math.cos(a) * RINGS.outer * k); c.lineTo(m + Math.sin(a) * RINGS.double[1] * k, m - Math.cos(a) * RINGS.double[1] * k); c.stroke(); }
  for (const [r, colour] of [[RINGS.outer, green], [RINGS.bull, red]]) { c.fillStyle = colour; c.beginPath(); c.arc(m, m, r * k, 0, 7); c.fill(); } for (const r of [RINGS.bull, RINGS.outer, ...RINGS.triple, ...RINGS.double]) { c.beginPath(); c.arc(m, m, r * k, 0, 7); c.stroke(); }
  c.fillStyle = '#e8e4d8'; c.font = '600 50px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; NUMBERS.forEach((n, i) => { const a = i * Math.PI / 10; c.fillText(n, m + Math.sin(a) * 0.198 * k, m - Math.cos(a) * 0.198 * k); });
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; return map;
}
const paint = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness, fog: false, side: THREE.DoubleSide });
function dart(colour) { // the point is at 0 and the rest trails behind it, along -z
  const g = new THREE.Group(), part = (a, b, from, to, m) => g.add(new THREE.Mesh(new THREE.CylinderGeometry(b, a, to - from, 10).rotateX(-Math.PI / 2).translate(0, 0, -(from + to) / 2), m)), brass = paint('#c9ccd0', 0.25, 1); part(0.0004, 0.0012, 0, 0.03, brass); part(0.0026, 0.0034, 0.03, 0.085, brass); part(0.0021, 0.0016, 0.085, 0.13, paint('#1a1a1d', 0.5));
  const wing = new THREE.Shape([[0, 0.112], [0.019, 0.13], [0.019, 0.152], [0, 0.158]].map(p => new THREE.Vector2(...p))), flat = new THREE.ShapeGeometry(wing).rotateX(-Math.PI / 2), film = paint(colour, 0.5); film.emissive.set(colour).multiplyScalar(0.25); for (let i = 0; i < 4; i++) g.add(new THREE.Mesh(flat.clone().rotateZ(i * Math.PI / 2 + Math.PI / 4), film)); g.visible = false; return g;
}
export class Dartboard {
  constructor(scene) {
    const g = this.group = new THREE.Group(); g.name = 'darts'; g.visible = false; (scene.getObjectByName('apartment') ?? scene).add(g); onRoom(id => { if (id === 'games') g.visible = true; });
    const f = new THREE.Mesh(new THREE.CircleGeometry(EDGE, 72).rotateY(Math.PI), new THREE.MeshBasicMaterial({ map: face(), color: '#cfc6bb', fog: false })); f.position.set(BOARD.x, BOARD.y, BOARD.z); g.add(f);
    this.yours = [0, 1, 2].map(() => dart('#3f9ee0')); this.hers = [0, 1, 2].map(() => dart('#e0445a')); g.add(...this.yours, ...this.hers);
    const ink = new THREE.MeshBasicMaterial({ color: '#fff3c4', transparent: true, opacity: 0.95, depthTest: false, fog: false, side: THREE.DoubleSide }); this.mark = new THREE.Group(); this.mark.add(new THREE.Mesh(new THREE.RingGeometry(0.0125, 0.0155, 40), ink), new THREE.Mesh(new THREE.CircleGeometry(0.0028, 16), ink)); this.mark.visible = false; for (const o of this.mark.children) o.renderOrder = 9; g.add(this.mark); this.v = new THREE.Vector3();
  }
  at(x, y, out = new THREE.Vector3()) { return out.set(BOARD.x - x, BOARD.y + y, BOARD.z); }
  aim(p) { this.mark.visible = !!p; if (p) this.at(...p, this.mark.position).z -= 0.004; }
  // Turns a dart to point along a direction.
  point(d, way) { d.quaternion.setFromUnitVectors(UP, this.v.copy(way).normalize()); }
  // In flight, k from 0 to 1: a shallow arc. At the end it stays in the board, a little nose down.
  fly(d, from, to, k) { d.visible = true; d.position.lerpVectors(from, to, k); d.position.y += 0.13 * 4 * k * (1 - k); this.point(d, this.v.clone().set(to.x - from.x, to.y - from.y + 0.52 * (1 - 2 * k), to.z - from.z)); if (k === 1) d.position.z += 0.008; }
  clear(who) { for (const d of this[who]) d.visible = false; }
  tidy() { this.aim(null); this.clear('yours'); this.clear('hers'); }
}
