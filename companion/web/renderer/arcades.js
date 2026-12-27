import * as THREE from 'three';
import { FOES, SHIP_Y } from '../stardrift.js';

// The two arcade machines in the games room, playing themselves until somebody walks up. Star Drift can be played: see src/stardrift.js and web/arcadegame.js. The machines are baked with the room (machine() in room/rooms.py); only what glows on them is here.
const W = 176, H = 124, DOT = 8, COLS = W / DOT, ROWS = 13;
const picture = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.redraw = s => { draw(c.getContext('2d'), s); t.needsUpdate = true; }; t.redraw(0); return t; };
const wave = (t, long) => { const k = (t / long) % 2; return k < 1 ? k : 2 - k; }; // there and back again

// What is going on at the red machine: the game while there is one, and a line across its screen.
export const redMachine = { game: null, line: '', best: 0, x: 8.004, y: 1.32, z: 3.3, wide: 0.56, high: 0.395 };
const stars = (g, t) => { for (let i = 0; i < 40; i++) { const v = 12 + i % 4 * 14; g.fillStyle = i % 4 > 2 ? '#cfe6ff' : '#4d5a86'; g.fillRect(i * 71 % W, (i * 37 + t * v) % H, 1.5, 1.5); } };
const foe = (g, x, y, colour, flap) => { g.fillStyle = colour; g.fillRect(x - 5, y - 2.5, 10, 5); g.fillRect(x + (flap ? -7 : -4), y + 2.5, 3, 3); g.fillRect(x + (flap ? 4 : 1), y + 2.5, 3, 3); g.fillStyle = '#05030f'; g.fillRect(x - 3, y - 1, 2, 2); g.fillRect(x + 1, y - 1, 2, 2); };
const ship = (g, x, y, k = 1) => { g.fillStyle = '#8dffb0'; g.fillRect(x - 8 * k, y - 1 * k, 16 * k, 4 * k); g.fillRect(x - 5 * k, y - 3 * k, 10 * k, 3 * k); g.fillStyle = '#e9fff0'; g.fillRect(x - 1.5 * k, y - 6 * k, 3 * k, 5 * k); };
function playing(g, s, t) {
  g.fillStyle = '#05030f'; g.fillRect(0, 0, W, H); stars(g, t); for (const f of s.foes) foe(g, f.x, f.y, FOES[f.r % 3], Math.floor(t * 3 + f.c) % 2);
  g.fillStyle = '#fff'; for (const b of s.shots) g.fillRect(b.x - 1, b.y - 4, 2, 7); for (const b of s.bombs) { g.fillStyle = Math.floor(t * 12) % 2 ? '#ff8a5c' : '#ffe08a'; g.fillRect(b.x - 1.5, b.y - 3, 3, 6); }
  if (!s.over && (s.safe <= 0 || Math.floor(t * 9) % 2)) ship(g, s.x, SHIP_Y); for (const b of s.bangs) { const r = (2 + b.t * 26) * b.size; g.globalAlpha = 1 - b.t / 0.45; g.fillStyle = b.colour; for (let i = 0; i < 8; i++) g.fillRect(b.x + Math.cos(i * 0.785) * r - 1, b.y + Math.sin(i * 0.785) * r - 1, 2.4, 2.4); g.globalAlpha = 1; }
  g.fillStyle = '#05030fcc'; g.fillRect(0, 0, W, 13); g.fillStyle = '#fff'; g.font = 'bold 9px monospace'; g.textAlign = 'left'; g.fillText(String(s.score).padStart(5, '0'), 5, 10); g.textAlign = 'center'; if (redMachine.best) g.fillText(`BEST ${redMachine.best}`, W / 2, 10); for (let i = 0; i < s.lives; i++) ship(g, W - 10 - i * 14, 7, 0.55);
  const line = redMachine.line || (s.over ? 'GAME OVER' : s.told > 0 ? `WAVE ${s.wave}` : ''); if (line) { g.font = 'bold 14px monospace'; g.fillStyle = '#ffd45e'; g.fillText(line, W / 2, 78); }
}
function starDrift(g, t) {
  if (redMachine.game) { playing(g, redMachine.game, t); return; }
  g.fillStyle = '#05030f'; g.fillRect(0, 0, W, H);
  stars(g, t);
  const march = Math.round(wave(t, 5) * 6) * 5, ship = 20 + wave(t, 3.1) * (W - 40), shot = t * 1.4 % 1, hit = Math.floor(t * 1.4) % 21;
  for (let i = 0; i < 21; i++) { if (i === hit && shot > 0.7) continue; const x = 22 + i % 7 * 17 + march, y = 24 + Math.floor(i / 7) * 14; g.fillStyle = ['#ff4d8d', '#ffd45e', '#5fe6ff'][Math.floor(i / 7)]; g.fillRect(x, y, 10, 5); g.fillRect(x + (Math.floor(t * 3) % 2 ? 0 : 2), y + 5, 2, 3); g.fillRect(x + (Math.floor(t * 3) % 2 ? 8 : 6), y + 5, 2, 3); g.fillStyle = '#05030f'; g.fillRect(x + 2, y + 2, 2, 2); g.fillRect(x + 6, y + 2, 2, 2); }
  g.fillStyle = '#fff'; g.fillRect(ship - 1, H - 20 - shot * 76, 2, 7); g.fillStyle = '#8dffb0'; g.fillRect(ship - 8, H - 12, 16, 5); g.fillRect(ship - 2, H - 17, 4, 6);
  g.font = 'bold 9px monospace'; g.textAlign = 'left'; g.fillText(String(Math.floor(t * 30) % 1e5).padStart(5, '0'), 6, 12); g.textAlign = 'right'; g.fillText(Math.floor(t) % 2 ? 'INSERT COIN' : '', W - 6, 12);
}
// A closed walk round the maze, and dots along it that get eaten.
const TURNS = [[1, 1], [10, 1], [10, 4], [5, 4], [5, 7], [15, 7], [15, 2], [20, 2], [20, 11], [12, 11], [12, 9], [3, 9], [3, 11], [1, 11], [1, 1]], WALK = [];
for (let i = 1; i < TURNS.length; i++) { let [x, y] = TURNS[i - 1]; const [u, v] = TURNS[i]; while (x !== u || y !== v) { WALK.push([x, y]); x += Math.sign(u - x); y += Math.sign(v - y); } }
const HALL = new Set(WALK.map(([x, y]) => x + y * COLS));
function nightMaze(g, t) {
  g.fillStyle = '#04040f'; g.fillRect(0, 0, W, H); g.fillStyle = '#1d2fa8';
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (!HALL.has(x + y * COLS) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => HALL.has(x + a + (y + b) * COLS))) g.fillRect(x * DOT + 1, y * DOT + 15, DOT - 2, DOT - 2);
  const n = WALK.length, at = t * 7 % n, spot = k => { const q = ((k % n) + n) % n, [a, b] = WALK[Math.floor(q)], [c, d] = WALK[Math.floor(q + 1) % n], f = q % 1; return [(a + (c - a) * f + 0.5) * DOT, (b + (d - b) * f + 0.5) * DOT + 14, Math.atan2(d - b, c - a)]; };
  g.fillStyle = '#ffd9b0'; WALK.forEach(([x, y], i) => { if (i > at) g.fillRect(x * DOT + 3, y * DOT + 17, 2, 2); });
  const [x, y, a] = spot(at); g.fillStyle = '#ffe14a'; g.fillRect(x - 3, y - 3, 7, 7); g.fillStyle = '#04040f'; g.fillRect(x + Math.cos(a) * 2 - 0.5, y + Math.sin(a) * 2 - 0.5, 2, 2);
  ['#ff4d8d', '#5fe6ff', '#b07bff'].forEach((c, i) => { const [u, v] = spot(at - 7 - i * 5); g.fillStyle = c; g.beginPath(); g.arc(u, v, 4, Math.PI, 0); g.fill(); g.fillRect(u - 4, v, 8, 4); g.fillStyle = '#fff'; g.fillRect(u - 2.5, v - 1.5, 2, 2); g.fillRect(u + 1, v - 1.5, 2, 2); });
  g.fillStyle = '#fff'; g.font = 'bold 9px monospace'; g.textAlign = 'left'; g.fillText(`${Math.floor(t * 7 / n) % 9 + 1}UP  ${String(Math.floor(at) * 10).padStart(4, '0')}`, 6, 10);
}
const sign = (text, back, ink) => picture(256, 88, g => { g.fillStyle = back; g.fillRect(0, 0, 256, 88); g.fillStyle = ink; g.font = 'italic bold 38px Figtree, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 46, 236); });
const glow = (w, h, map, power) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, color: new THREE.Color(power, power, power), fog: false }));

// x: the front of the wall they stand against. Returns what to add to the room, and tick(seconds, gone), where gone(point) says how far that spot has dissolved.
export function arcades(x) {
  const group = new THREE.Group(); group.name = 'arcades';
  for (const [z, draw, title] of [[3.3, starDrift, sign('STAR DRIFT', '#3a0713', '#ffd45e')], [4.2, nightMaze, sign('NIGHT MAZE', '#07183a', '#8df0ff')]]) {
    const map = picture(W * 2, H * 2, (g, t) => { g.setTransform(2, 0, 0, 2, 0, 0); draw(g, t); }), screen = glow(0.56, 0.395, map, 1.5), top = glow(0.6, 0.2, title, 1.6);
    screen.position.set(x - 0.556, 1.32, z); screen.rotation.set(-0.245, -Math.PI / 2, 0, 'YXZ'); top.position.set(x - 0.706, 1.75, z); top.rotation.y = -Math.PI / 2;
    let drawn = 0; screen.onBeforeRender = () => { if (Math.abs(group.userData.now - drawn) > (draw === starDrift && redMachine.game ? 0.01 : 0.09)) { drawn = group.userData.now; map.redraw(drawn); } }; group.add(screen, top); // redrawn only while it is in view
  }
  group.userData.now = 0;
  return { group, tick(t, gone) { group.userData.now = t; for (const o of group.children) o.visible = gone(o.position) < 0.5; } };
}
