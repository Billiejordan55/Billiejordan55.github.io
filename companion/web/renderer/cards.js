// The blackjack table in Mira's apartment: felt, cards, chips and the player's stool. All of it is drawn here, with no outside pictures.
// It knows nothing about rules or about her body. web/table.js tells it what to show and carries each card from her hand.
import * as THREE from 'three';

// Metres, in the room's own axes. Mira sits on the sofa facing +z; the player's seat faces her.
export const PLACE = {
  table: { x: 0, z: -1.46, width: 1.56, depth: 0.94, top: 0.7 },
  mira: { x: 0, z: -1.75 },
  seat: { x: 0, z: -0.66, y: 0.46, turn: 180 },
};
const TOP = PLACE.table.top, BACK = PLACE.table.z - PLACE.table.depth / 2, FRONT = BACK + PLACE.table.depth, HALF = PLACE.table.width / 2;
const CARD = { w: 0.078, h: 0.112, r: 0.006 }, CHIP = { r: 0.021, h: 0.0042 };
export const SHOE = new THREE.Vector3(-0.5, TOP + 0.05, BACK + 0.2); // to her right, where she draws from
const DISCARD = new THREE.Vector3(0.52, TOP + 0.012, BACK + 0.2), TRAY = new THREE.Vector3(0, TOP, BACK + 0.1);

// ---- drawing the cards ----
const RED = '#a81f2b', INK = '#16191c', PW = 256, PH = 368, COLS = 9, ROWS = 6;
function pip(c, suit, x, y, s, flip) {
  c.save(); c.translate(x, y); c.scale(flip ? -s : s, flip ? -s : s); c.beginPath();
  if (suit === 'D') { c.moveTo(0, -1); c.quadraticCurveTo(0.35, -0.42, 0.76, 0); c.quadraticCurveTo(0.35, 0.42, 0, 1); c.quadraticCurveTo(-0.35, 0.42, -0.76, 0); c.quadraticCurveTo(-0.35, -0.42, 0, -1); }
  if (suit === 'H') { c.moveTo(0, 0.95); c.bezierCurveTo(-0.3, 0.5, -0.95, 0.15, -0.95, -0.4); c.bezierCurveTo(-0.95, -1, -0.2, -1.05, 0, -0.45); c.bezierCurveTo(0.2, -1.05, 0.95, -1, 0.95, -0.4); c.bezierCurveTo(0.95, 0.15, 0.3, 0.5, 0, 0.95); }
  if (suit === 'S') { c.moveTo(0, -1); c.bezierCurveTo(0.25, -0.55, 0.95, -0.2, 0.95, 0.3); c.bezierCurveTo(0.95, 0.85, 0.3, 0.9, 0.08, 0.45); c.quadraticCurveTo(0.12, 0.8, 0.34, 1); c.lineTo(-0.34, 1); c.quadraticCurveTo(-0.12, 0.8, -0.08, 0.45); c.bezierCurveTo(-0.3, 0.9, -0.95, 0.85, -0.95, 0.3); c.bezierCurveTo(-0.95, -0.2, -0.25, -0.55, 0, -1); }
  if (suit === 'C') { for (const [a, b] of [[0, -0.5], [-0.5, 0.2], [0.5, 0.2]]) { c.moveTo(a + 0.45, b); c.arc(a, b, 0.45, 0, 7); } c.moveTo(0.07, 0); c.quadraticCurveTo(0.1, 0.75, 0.34, 1); c.lineTo(-0.34, 1); c.quadraticCurveTo(-0.1, 0.75, -0.07, 0); }
  c.fill(); c.restore();
}
const SPOTS = { A: [[0, 0]], 2: [[0, -1], [0, 1]], 3: [[0, -1], [0, 0], [0, 1]] };
SPOTS[4] = [[-1, -1], [1, -1], [-1, 1], [1, 1]]; SPOTS[5] = [...SPOTS[4], [0, 0]]; SPOTS[6] = [...SPOTS[4], [-1, 0], [1, 0]]; SPOTS[7] = [...SPOTS[6], [0, -0.5]]; SPOTS[8] = [...SPOTS[7], [0, 0.5]];
SPOTS[9] = [[-1, -1], [1, -1], [-1, -0.34], [1, -0.34], [-1, 0.34], [1, 0.34], [-1, 1], [1, 1], [0, 0]]; SPOTS.T = [...SPOTS[9].slice(0, 8), [0, -0.67], [0, 0.67]];
const ORDER = 'A23456789TJQK', SUITS = 'SHDC', cell = card => card === 'back' ? 52 : SUITS.indexOf(card[1]) * 13 + ORDER.indexOf(card[0]);
function drawFace(c, card) {
  const [r, s] = card, red = s === 'H' || s === 'D', name = r === 'T' ? '10' : r; c.fillStyle = red ? RED : INK; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const flip of [false, true]) {
    c.save(); if (flip) { c.translate(PW, PH); c.rotate(Math.PI); }
    c.font = '600 74px Marcellus, "Palatino Linotype", Palatino, serif'; c.fillText(name, 40, 48, 60); pip(c, s, 40, 112, 23); c.restore();
  }
  if ('JQK'.includes(r)) { // court cards: a framed letter in the gold of her jacket
    c.strokeStyle = '#b98e3f'; c.lineWidth = 4; c.strokeRect(76, 40, PW - 152, PH - 80); c.lineWidth = 1.5; c.strokeRect(84, 48, PW - 168, PH - 96);
    c.fillStyle = '#b98e3f'; for (const f of [1, -1]) for (let i = -3; i <= 3; i++) { c.beginPath(); c.arc(PW / 2 + i * 11, PH / 2 + f * (96 - Math.abs(i) * 6), 3.2, 0, 7); c.fill(); }
    c.fillStyle = red ? RED : INK; c.font = '400 118px Marcellus, "Palatino Linotype", Palatino, serif'; c.fillText(r, PW / 2, PH / 2 + 4); pip(c, s, PW / 2, 74, 15); pip(c, s, PW / 2, PH - 74, 15, true); return;
  }
  for (const [x, y] of SPOTS[r]) pip(c, s, PW / 2 + x * 36, PH / 2 + y * 118, r === 'A' ? 54 : 21, y > 0);
}
function drawBack(c) {
  c.fillStyle = '#5b1a20'; c.fillRect(16, 16, PW - 32, PH - 32); c.strokeStyle = '#dcb970'; c.lineWidth = 3; c.strokeRect(24, 24, PW - 48, PH - 48);
  c.save(); c.beginPath(); c.rect(30, 30, PW - 60, PH - 60); c.clip(); c.lineWidth = 1.6; c.globalAlpha = 0.75; // overlapping fans
  for (let y = 0; y < 13; y++) for (let x = -1; x < 7; x++) for (const k of [26, 18, 10]) { c.beginPath(); c.arc(x * 52 + (y % 2) * 26, 40 + y * 28, k, Math.PI, 0); c.stroke(); }
  c.restore();
}
function atlas() {
  const cv = document.createElement('canvas'); cv.width = COLS * PW; cv.height = ROWS * PH; const c = cv.getContext('2d'); c.fillStyle = '#f4efe4'; c.fillRect(0, 0, cv.width, cv.height);
  for (let i = 0; i < 53; i++) { c.save(); c.translate(i % COLS * PW, Math.floor(i / COLS) * PH); c.beginPath(); c.rect(0, 0, PW, PH); c.clip(); if (i === 52) drawBack(c); else drawFace(c, ORDER[i % 13] + SUITS[Math.floor(i / 13)]); c.restore(); }
  return cv;
}
const outline = (w, h, r) => { const s = new THREE.Shape(); s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.quadraticCurveTo(w, -h, w, -h + r); s.lineTo(w, h - r); s.quadraticCurveTo(w, h, w - r, h); s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r); s.lineTo(-w, -h + r); s.quadraticCurveTo(-w, -h, -w + r, -h); return s; };
// One side of a card, cut from the sheet above.
function side(card, turned) {
  const g = new THREE.ShapeGeometry(outline(CARD.w / 2, CARD.h / 2, CARD.r), 4), i = cell(card), p = g.attributes.position, uv = g.attributes.uv;
  for (let k = 0; k < p.count; k++) uv.setXY(k, (i % COLS + p.getX(k) / CARD.w + 0.5) / COLS, 1 - (Math.floor(i / COLS) + 0.5 - p.getY(k) / CARD.h) / ROWS);
  return turned ? g.rotateY(Math.PI) : g;
}

// ---- drawing the felt ----
const half = inset => { // the table's outline: straight on her side, round on the player's
  const s = new THREE.Shape(), a = HALF - inset, d = PLACE.table.depth - inset * 2; s.moveTo(-a, 0); s.lineTo(a, 0); s.lineTo(a, d * 0.2);
  s.bezierCurveTo(a, d * 0.78, a * 0.58, d, 0, d); s.bezierCurveTo(-a * 0.58, d, -a, d * 0.78, -a, d * 0.2); s.closePath(); return s;
};
function felt() {
  const W = 1536, H = Math.round(W * PLACE.table.depth / PLACE.table.width), cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'), m = W / PLACE.table.width;
  const g = c.createRadialGradient(W / 2, H * 0.5, 60, W / 2, H * 0.5, W * 0.62); g.addColorStop(0, '#17454a'); g.addColorStop(1, '#0c2a30'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  const n = c.getImageData(0, 0, W, H), d = n.data; for (let i = 0; i < d.length; i += 4) { const k = (Math.random() - 0.5) * 11; d[i] += k; d[i + 1] += k; d[i + 2] += k; } c.putImageData(n, 0, 0);
  c.strokeStyle = c.fillStyle = '#dcb970'; c.globalAlpha = 0.8; c.textAlign = 'center'; c.textBaseline = 'middle';
  // Written on an arc the player reads from their side.
  const arc = (text, size, r, y0, gap) => { c.font = `400 ${size}px Marcellus, "Palatino Linotype", Palatino, serif`; const ws = [...text].map(x => c.measureText(x).width + gap), all = ws.reduce((a, b) => a + b); let at = -all / 2; [...text].forEach((x, i) => { const t = (at + ws[i] / 2) / r; at += ws[i]; c.save(); c.translate(W / 2 + Math.sin(t) * r, y0 - r + Math.cos(t) * r); c.rotate(-t); c.fillText(x, 0, 0); c.restore(); }); };
  const y = z => (z - BACK) * m;
  arc('BLACKJACK PAYS 3 TO 2', 40, 1500, y(BACK + 0.45), 5); c.globalAlpha = 0.55; arc('DEALER STANDS ON 17', 20, 1500, y(BACK + 0.486), 5);
  c.globalAlpha = 0.8; c.lineWidth = 3; c.beginPath(); c.arc(W / 2, y(BET.z), 0.048 * m, 0, 7); c.stroke(); c.lineWidth = 1.2; c.beginPath(); c.arc(W / 2, y(BET.z), 0.042 * m, 0, 7); c.stroke();
  return cv;
}
const BET = { z: BACK + 0.79 };
const picture = (cv, sharp) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = sharp; return t; };
const COLOURS = [[100, '#1d2226'], [50, '#4b3a78'], [10, '#a81f2b']]; // chip values and colours, biggest first

const smooth = t => t * t * (3 - 2 * t);
export class CardTable {
  constructor(scene, renderer) {
    this.scene = scene; this.sharp = Math.min(8, renderer.capabilities.getMaxAnisotropy()); this.group = new THREE.Group(); this.group.name = 'blackjack'; this.group.visible = false; scene.add(this.group);
    this.shown = 0; this.wanted = 0; this.flights = []; this.dealer = []; this.hands = []; this.stacks = []; this.shapes = {}; this.old = [];
  }
  // Built the first time someone plays, so nobody else waits for it.
  async build() {
    if (this.built) return; this.built = true; const font = '40px Marcellus'; await Promise.race([document.fonts?.load(font).catch(() => {}), new Promise(r => setTimeout(r, 1500))]);
    const add = (g, m, x = 0, y = 0, z = 0, cast = true) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; this.group.add(o); return o; };
    const std = o => new THREE.MeshStandardMaterial({ envMapIntensity: 1, ...o }), lit = (map, k, rough) => std({ map, emissiveMap: map, emissive: new THREE.Color(k, k, k), roughness: rough });
    const wood = this.wood = std({ color: '#2a1610', roughness: 0.32 }), brass = this.brass = std({ color: '#b08a45', metalness: 1, roughness: 0.3 }), leather = std({ color: '#3a1216', roughness: 0.55 });
    this.sheet = lit(picture(atlas(), this.sharp), 0.42, 0.5);
    // Top: felt inside a padded rail, on a dark wooden body.
    const lay = s => new THREE.ShapeGeometry(s, 40), slab = (s, h, bevel = 0) => new THREE.ExtrudeGeometry(s, { depth: h, curveSegments: 40, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4 }), down = g => g.rotateX(Math.PI / 2); // shape y becomes +z, depth goes down
    const cloth = lay(half(0.05)), p = cloth.attributes.position, uv = cloth.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / PLACE.table.width + 0.5, 1 - (p.getY(i) + 0.05) / PLACE.table.depth);
    const face = down(cloth); const n = face.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); const felted = lit(picture(felt(), this.sharp), 0.75, 0.95); felted.side = THREE.DoubleSide; felted.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;'); };
    add(face, felted, 0, TOP, BACK + 0.05, false);
    add(down(slab(half(0.03), 0.05)), wood, 0, TOP - 0.004, BACK + 0.03);
    const rail = half(0); rail.holes.push(new THREE.Path(half(0.055).getPoints(40).map(q => new THREE.Vector2(q.x, q.y + 0.055)).reverse())); add(down(slab(rail, 0.018, 0.008)), leather, 0, TOP + 0.012, BACK);
    add(new THREE.CylinderGeometry(0.045, 0.06, TOP - 0.09, 24), wood, 0, (TOP - 0.05) / 2, PLACE.table.z + 0.06); add(new THREE.CylinderGeometry(0.24, 0.26, 0.03, 40), wood, 0, 0.015, PLACE.table.z + 0.06); add(new THREE.TorusGeometry(0.052, 0.006, 10, 30).rotateX(Math.PI / 2), brass, 0, 0.06, PLACE.table.z + 0.06);
    // Shoe, discard tray and her chips.
    const shoe = new THREE.Group(); const block = (w, h, d, m, x, y, z, tilt = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.x = tilt; o.castShadow = o.receiveShadow = true; shoe.add(o); };
    block(0.1, 0.075, 0.006, wood, 0, 0.0375, -0.075); for (const x of [-0.05, 0.05]) block(0.006, 0.075, 0.17, wood, x, 0.0375, 0); block(0.096, 0.004, 0.17, brass, 0, 0.002, 0); block(0.08, 0.05, 0.1, new THREE.MeshStandardMaterial({ color: '#e9e2d3', roughness: 0.8 }), 0, 0.03, -0.018); block(0.1, 0.03, 0.006, brass, 0, 0.015, 0.085, -0.5);
    shoe.position.set(SHOE.x, TOP, SHOE.z - 0.03); shoe.rotation.y = 0.5; this.group.add(shoe);
    add(new THREE.BoxGeometry(0.3, 0.012, 0.075), wood, TRAY.x, TOP + 0.006, TRAY.z);
    this.chipShape = new THREE.CylinderGeometry(CHIP.r, CHIP.r, CHIP.h, 28); this.chipLooks = Object.fromEntries(COLOURS.map(([v, colour]) => [v, chipLook(colour, v, this.sharp)]));
    [100, 100, 50, 50, 10, 10].forEach((v, i) => { for (let k = 0; k < 7; k++) { const o = new THREE.Mesh(this.chipShape, this.chipLooks[v]); o.position.set(TRAY.x + (i - 2.5) * 0.047, TOP + 0.014 + k * CHIP.h, TRAY.z); o.rotation.y = i * 9 + k * 2.4; o.castShadow = o.receiveShadow = true; this.group.add(o); } });
    this.stool(add, leather, brass);
  }
  stool(add, leather, brass) {
    const s = PLACE.seat, r = 0.175; add(new THREE.CylinderGeometry(r, r * 0.96, 0.05, 40), leather, s.x, s.y - 0.025, s.z); add(new THREE.TorusGeometry(r, 0.008, 10, 48).rotateX(Math.PI / 2), brass, s.x, s.y - 0.045, s.z);
    add(new THREE.CylinderGeometry(0.018, 0.018, s.y - 0.06, 20), brass, s.x, (s.y - 0.05) / 2, s.z); add(new THREE.CylinderGeometry(0.16, 0.17, 0.018, 40), brass, s.x, 0.009, s.z);
  }

  // ---- where things lie ----
  dealerSpot(i, n) { return new THREE.Vector3((i - (Math.max(n, 2) - 1) / 2) * (n > 4 ? 0.06 : 0.088), TOP + 0.0015 + i * 0.0007, BACK + 0.25); }
  handX(h, many) { return (many - 1) * -0.17 + h * 0.34; }
  playerSpot(h, many, i) { return new THREE.Vector3(this.handX(h, many) + (i - 0.5) * 0.034, TOP + 0.0015 + i * 0.0007, BACK + 0.62 + (i - 0.5) * -0.012); }
  betSpot(h, many) { return new THREE.Vector3(this.handX(h, many) + (many > 1 ? 0.02 : 0), TOP, BET.z); }

  // ---- cards ----
  make(card) {
    const shape = c => this.shapes[c] ??= side(c, c === 'back'), o = new THREE.Group(), front = new THREE.Mesh(shape(card), this.sheet), back = new THREE.Mesh(shape('back'), this.sheet);
    front.position.z = 0.0002; back.position.z = -0.0002; for (const m of [front, back]) { m.castShadow = m.receiveShadow = true; o.add(m); } this.group.add(o); o.userData.card = card; return o;
  }
  // Lies flat, face up and readable from the player's side; `down` turns it over.
  lie(o, down) { o.rotation.set(-Math.PI / 2, down ? Math.PI : 0, 0); }
  // Takes a card out of the shoe. It follows whatever `hold` returns (her fingertips) until `send` lets it go.
  draw(card, to, hand, down, hold) {
    const o = this.make(card); this.lie(o, true); o.position.copy(SHOE); o.userData.down = down;
    const list = to === 'dealer' ? this.dealer : (this.hands[hand] ??= []); list.push(o); o.userData.hold = hold; return o;
  }
  send(o, seconds = 0.34) { o.userData.hold = null; this.fly(o, seconds, o.userData.down ? 0.035 : 0.075); this.arrange(o); }
  fly(o, seconds, arc = 0, to, then) {
    const u = o.userData; this.flights = this.flights.filter(f => f.o !== o); this.flights.push({ o, t: 0, seconds, arc, from: o.position.clone(), turn: o.quaternion.clone(), to, then, end: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, u.down ? Math.PI : 0, u.spin ??= (Math.random() - 0.5) * 0.07)) });
  }
  // Everything slides over as cards are added or a hand is split. Cards still in her hand are left alone.
  arrange(but) {
    const put = (o, at) => { if (o.userData.hold) return; const f = this.flights.find(x => x.o === o); if (f) { f.to = at; return; } if (o !== but && o.position.distanceTo(at) > 0.001) this.fly(o, 0.25, 0, at); };
    this.dealer.forEach((o, i) => put(o, this.dealerSpot(i, this.dealer.length))); this.hands.forEach((h, k) => h.forEach((o, i) => put(o, this.playerSpot(k, this.hands.length, i)))); this.stacks.forEach((s, k) => s && this.slide(s, this.betSpot(k, this.hands.length || 1)));
  }
  split(i) { const o = this.hands[i].pop(); this.hands.splice(i + 1, 0, [o]); this.stacks.splice(i + 1, 0, null); this.arrange(); }
  turnOver() { const o = this.dealer[1]; if (!o || !o.userData.down) return; o.userData.down = false; this.fly(o, 0.42, 0.07, this.dealerSpot(1, this.dealer.length)); }
  // Sweeps the cards into the discard tray, on her left.
  clear() {
    const all = [...this.dealer, ...this.hands.flat()]; this.dealer = []; this.hands = [];
    all.forEach((o, i) => { o.userData.hold = null; o.userData.down = true; this.fly(o, 0.4 + i * 0.03, 0.02, DISCARD.clone().add(new THREE.Vector3(0, i * 0.0006, 0)), () => { this.old.push(o); while (this.old.length > 8) this.group.remove(this.old.shift()); }); });
    this.stacks.forEach(s => s && this.drop(s)); this.stacks = [];
  }

  // ---- chips ----
  stack(amount) {
    const g = new THREE.Group(); let left = amount, k = 0; g.userData.amount = amount;
    for (const [v] of COLOURS) while (left >= v && k < 24) { const o = new THREE.Mesh(this.chipShape, this.chipLooks[v]); o.position.set(Math.sin(k * 5) * 0.0008, CHIP.h * (k + 0.6), Math.cos(k * 3) * 0.0008); o.rotation.y = k * 2.1; o.castShadow = o.receiveShadow = true; g.add(o); left -= v; k++; }
    this.group.add(g); return g;
  }
  drop(s) { this.flights = this.flights.filter(f => f.o !== s); this.group.remove(s); }
  slide(s, to, seconds = 0.4, then) { if (!then && !this.flights.some(f => f.o === s) && s.position.distanceTo(to) < 0.001) return; this.flights = this.flights.filter(f => f.o !== s); this.flights.push({ o: s, t: 0, seconds, arc: 0, from: s.position.clone(), to, then }); }
  bet(hand, amount) {
    const old = this.stacks[hand], s = this.stack(amount), at = this.betSpot(hand, this.hands.length || 1); this.stacks[hand] = s; s.position.copy(at);
    if (old) this.drop(old); else { s.position.z += 0.16; this.slide(s, at, 0.35); }
  }
  // Pays out or takes the bet, by how each hand ended.
  pay(results) {
    results.forEach((r, i) => {
      const s = this.stacks[i]; if (!s) return; const at = this.betSpot(i, results.length);
      if (!r.back) { this.stacks[i] = null; this.slide(s, TRAY.clone(), 0.55, () => this.drop(s)); return; }
      const won = r.back - r.bet; if (won > 0) { const w = this.stack(won); w.position.copy(TRAY); this.slide(w, at.clone().add(new THREE.Vector3(0.052, 0, 0)), 0.55); this.stacks.push(w); }
    });
  }
  // The player takes their chips back at the end of a hand.
  collect() { const s = this.stacks.filter(Boolean); this.stacks = []; for (const x of s) this.slide(x, x.position.clone().setZ(FRONT + 0.05), 0.4, () => this.drop(x)); }

  // Puts a whole saved hand on the table at once.
  restore(game) {
    this.clear(); for (const f of this.flights) this.group.remove(f.o); this.flights = [];
    game.dealer.forEach((c, i) => { const o = this.draw(c, 'dealer', 0, i === 1 && game.phase === 'play'); o.userData.hold = null; this.lie(o, o.userData.down); o.position.copy(this.dealerSpot(i, game.dealer.length)); });
    game.hands.forEach((h, k) => { h.cards.forEach((c, i) => { const o = this.draw(c, 'player', k, false); o.userData.hold = null; this.lie(o); o.position.copy(this.playerSpot(k, game.hands.length, i)); }); }); game.hands.forEach((h, k) => { this.bet(k, h.bet); });
  }

  show(on) { this.wanted = on ? 1 : 0; if (on) this.group.visible = true; }
  get settled() { return !this.flights.length; }
  update(dt) {
    if (!this.group.visible) return;
    if (this.shown !== this.wanted) { this.shown = THREE.MathUtils.clamp(this.shown + Math.sign(this.wanted - this.shown) * dt / 0.7, 0, 1); const k = smooth(this.shown); this.group.position.y = (k - 1) * 0.78; if (!this.shown) this.group.visible = false; } // rises out of the floor
    for (const o of [...this.dealer, ...this.hands.flat()]) { const h = o.userData.hold; if (h) h(o); }
    for (const f of [...this.flights]) {
      f.t += dt; const x = Math.min(1, f.t / f.seconds), k = 1 - (1 - x) ** 3; if (f.to) f.o.position.lerpVectors(f.from, f.to, k); f.o.position.y += Math.sin(x * Math.PI) * f.arc; if (f.end) f.o.quaternion.slerpQuaternions(f.turn, f.end, f.arc > 0.05 ? smooth(x) : k);
      if (x >= 1) { this.flights = this.flights.filter(y => y !== f); f.then?.(); }
    }
  }
}
function chipLook(colour, value, sharp) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'), side = document.createElement('canvas'); side.width = 256; side.height = 16; const s = side.getContext('2d');
  c.fillStyle = colour; c.fillRect(0, 0, 256, 256); s.fillStyle = colour; s.fillRect(0, 0, 256, 16); c.fillStyle = s.fillStyle = '#efe6d2';
  for (let i = 0; i < 6; i++) { c.save(); c.translate(128, 128); c.rotate(i * Math.PI / 3); c.fillRect(-15, -128, 30, 34); c.restore(); s.fillRect(i * 256 / 6, 0, 18, 16); }
  c.beginPath(); c.arc(128, 128, 76, 0, 7); c.fill(); c.fillStyle = colour; c.font = '400 74px Marcellus, Palatino, serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(value, 128, 132, 130);
  const m = cv => { const t = picture(cv, sharp); return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: new THREE.Color(0.2, 0.2, 0.2), roughness: 0.5 }); }, top = m(cv); return [m(side), top, top];
}
