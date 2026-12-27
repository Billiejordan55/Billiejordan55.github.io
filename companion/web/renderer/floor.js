import { ROOMS, BOUNDS, roomAt } from './room.js';

// Where there is room to stand in the apartment, for everyone who walks about in it.
// Each block is the floor a piece of furniture covers, with any gap behind or beside it that is too small to stand in: [min x, max x, min z, max z] in metres. Keep them in step with room/build.py.
export const BLOCKS = {}, SEATS = [];
const HOME = {
  sofa: [-1.18, 1.18, -3.6, -1.9], lamp: [1.18, 1.77, -3.6, -2.45], sideTable: [-1.84, -1.18, -3.6, -2.21],
  cabinet: [-4, -3.44, -2.25, 0.45], shelves: [3.67, 4, 0.04, 2.36], armchair: [2.3, 3.22, -1.22, -0.28], lowTable: [-2.86, -2.24, 0.35, 1.45],
  leftPlant: [-2.95, -2.55, -3.6, -2.55], rightPlant: [3.15, 4, -3.6, -2.55], kitchen: [-4, 0.23, 4.14, 4.8], easel: [0.82, 1.48, 3.96, 4.8],
  // Bedroom
  bed: [-8.2, -6.02, -2.38, -0.32], bedsides: [-8.2, -7.7, -2.85, 0.13], dresser: [-4.68, -4.12, -2.17, -0.43], bedChair: [-5.25, -4.45, -3.12, -2.3], bedPlant: [-8.2, -7.4, -3.6, -2.75], closet: [-8.2, -7.55, 1.2, 4.3], pouffe: [-6.7, -6, 2.2, 2.9],
  // Kitchen
  units: [-4, 1.6, 7.93, 8.6], island: [-2.72, -0.28, 6.28, 7.22], stools: [-2.45, -0.55, 5.92, 6.32], table: [1.55, 3.75, 5.58, 7.12],
  // Balcony
  bench: [4.68, 6.82, -1.42, -0.56], lowTableOut: [5.4, 6.1, -2.7, -2], planter: [8, 8.6, -2.07, -1.13], pots: [4.12, 4.85, -1.3, -0.56], potsLeft: [4.12, 4.8, -3.6, -2.8], potsRight: [7.85, 8.6, -3.6, -2.75], rail: [4.12, 8.6, -3.6, -3.46], railSide: [8.46, 8.6, -3.6, -0.56],
  // Games room
  pool: [5.72, 7.18, 0.88, 3.22], gamesSofa: [4.12, 5.03, 0, 2], games: [8.26, 8.6, 0.32, 2.08], arcades: [7.7, 8.6, 2.93, 4.57], cues: [6.88, 7.42, 4.6, 4.8], gamesPlant: [4.12, 4.95, 4, 4.8],
  // The walls between the rooms, leaving their doorways open, and what lies outside.
  curtains: [-4, 4, -3.6, -3.25], bedCurtains: [-8.2, -4.12, -3.6, -3.25], bedroomWall: [-4.12, -4, -3.6, 3.05], bedroomWallEnd: [-4.12, -4, 4.05, 4.92], outsideLeft: [-8.2, -4, 4.3, 8.6], rightWall: [4, 4.12, -3.6, -2.55], rightWallMiddle: [4, 4.12, -1.62, 2.65], rightWallEnd: [4, 4.12, 3.75, 4.92], outsideRight: [4, 8.6, 4.8, 8.6],
  kitchenWall: [-4, 1.8, 4.8, 4.92], kitchenWallEnd: [2.8, 4.12, 4.8, 4.92], balconyWall: [4.12, 7.35, -0.56, -0.44], balconyWallEnd: [8.4, 8.6, -0.56, -0.44],
};
// Places to sit. x, z: where someone stands before sitting back. turn: the way they face, in degrees, 0 being toward +z. high: the top of the seat.
// by: words for where that is. The middle of the sofa is hers.
const HOME_SEATS = [
  { id: 'sofa-left', x: 0.62, z: -1.75, turn: 0, high: 0.44, by: 'beside you on the sofa' }, { id: 'sofa-right', x: -0.62, z: -1.75, turn: 0, high: 0.44, by: 'beside you on the sofa' },
  { id: 'armchair', x: 2.36, z: -0.54, turn: -62, high: 0.42, by: 'in the armchair' },
  { id: 'bed-left', x: -5.86, z: -1.78, turn: 90, high: 0.53, by: 'on the end of the bed' }, { id: 'bed-right', x: -5.86, z: -0.92, turn: 90, high: 0.53, by: 'on the end of the bed' },
  { id: 'bed-chair', x: -5.13, z: -2.38, turn: -40, high: 0.42, by: 'in the chair by the bedroom window' }, { id: 'pouffe', x: -5.93, z: 2.55, turn: 90, high: 0.42, by: 'on the gold pouffe by the wardrobe' },
  ...[[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([a, b], i) => ({ id: `table-${i + 1}`, x: 2.65 + a * 0.46, z: 6.35 + b * 0.36, turn: -90 * a, high: 0.46, by: 'at the kitchen table' })),
  { id: 'bench-left', x: 6.27, z: -1.53, turn: 180, high: 0.44, by: 'on the balcony bench' }, { id: 'bench-right', x: 5.23, z: -1.53, turn: 180, high: 0.44, by: 'on the balcony bench' },
  { id: 'games-left', x: 5.16, z: 0.58, turn: 90, high: 0.44, by: 'on the games room sofa' }, { id: 'games-right', x: 5.16, z: 1.42, turn: 90, high: 0.44, by: 'on the games room sofa' },
];
// Which room someone is in at home: an id from ROOMS. Null anywhere else.
export const roomOf = p => home && p ? roomAt(p.x, p.z) ?? 'living' : null;
// A seat she would take: one in that room that nobody is in, the nearest to her first.
export const seatIn = (room, from, taken = () => false) => SEATS.filter(s => roomOf(s) === room && !taken(s)).sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z))[0] ?? null;
// The piece of furniture a seat belongs to: `bed` for bed-left and bed-right.
export const pieceOf = s => s ? s.id.replace(/-(left|right|\d)$/, '') : 'sofa'; // null is the middle of the sofa, which is hers
// Which furniture each word for it can mean. Where there are several, the one the user is on or in the same room as wins.
const PIECES = { bed: ['bed'], sofa: ['sofa', 'games', 'bench', 'settle'], armchair: ['armchair', 'wicker'], chair: ['armchair', 'bed-chair', 'table', 'wicker'], table: ['table'], bench: ['bench'], settle: ['settle'], pouffe: ['pouffe'], log: ['log', 'short-log'] };
const HERS = { id: 'sofa', x: 0, z: -1.75 };
// The seat she takes when asked to sit. ask: { piece, beside }, either left out. theirs: the seat the user is on, if any. Returns { seat }, with null for the middle of the sofa, or { full: a place to stand } when what they asked for is taken.
export function seatFor({ piece, beside } = {}, { from, room, theirs = null, taken = () => false }) {
  const far = s => Math.hypot(s.x - from.x, s.z - from.z), sofa = SEATS.some(s => /^(sofa|log|bench)-/.test(s.id) && Math.abs(s.z - HERS.z) < 0.1), all = sofa ? [HERS, ...SEATS] : SEATS, name = s => s === HERS ? pieceOf(SEATS.find(o => /^(sofa|log|bench)-/.test(o.id) && Math.abs(o.z - HERS.z) < 0.1)) : pieceOf(s);
  let pool = piece ? all.filter(s => PIECES[piece].includes(name(s))) : theirs ? all.filter(s => name(s) === name(theirs)) : all.filter(s => roomOf(s) === room);
  if (!pool.length) return piece ? seatFor({ beside }, { from, room, theirs, taken }) : { seat: null };
  const rank = s => (theirs && name(s) === name(theirs) ? 0 : 2) + (roomOf(s) === room ? 0 : 1), best = Math.min(...pool.map(rank)); pool = pool.filter(s => rank(s) === best);
  const open = pool.filter(s => s !== theirs && !taken(s)), near = theirs && name(theirs) === name(pool[0]) ? s => Math.hypot(s.x - theirs.x, s.z - theirs.z) : far;
  if (open.length) { const s = open.includes(HERS) ? HERS : open.sort((a, b) => near(a) - near(b))[0]; return { seat: s === HERS ? null : s }; }
  if (!piece && !beside) { const other = all.filter(s => roomOf(s) === room && s !== theirs && !taken(s)).sort((a, b) => far(a) - far(b))[0]; if (other) return { seat: other === HERS ? null : other }; }
  return { full: pool[0] };
}
// Whether a click there is near enough to mean walking there.
export const inReach = (x, z) => home ? x > EDGE[0] - 1 && x < EDGE[1] + 1 && z > EDGE[2] - 1 && z < EDGE[3] + 1 : wide() ? x > EDGE[0] && x < EDGE[1] && z > EDGE[2] && z < EDGE[3] : Math.hypot(x, z) <= 9;
const HOME_BOUNDS = BOUNDS;
const EDGE = []; let CELL = 0.1, W = 0, H = 0; const grids = new Map(); // a wide open place is measured in larger squares
// Changes the floor for another place. With nothing given it is her apartment again. bounds: [min x, max x, min z, max z].
let bought = {}, home = true, hills = null;
// How high the ground is. Flat everywhere but in the adventure world. Bodies are posed on a flat floor and lifted onto it afterwards.
export const groundAt = (x, z) => hills ? hills(x, z) : 0;
export const wide = () => CELL > 0.1;
// Where a ray (from, along) meets the ground, as { x, y, z }, or null for the sky.
export function onGround(from, along, far = 260) {
  if (!hills) { const t = along.y < 0 ? -from.y / along.y : -1; return t > 0 ? { x: from.x + along.x * t, y: 0, z: from.z + along.z * t } : null; }
  const over = t => from.y + along.y * t - hills(from.x + along.x * t, from.z + along.z * t); if (over(0) < 0) return null;
  for (let t = 0, step = 0.3; t < far; step = Math.min(3, step * 1.08)) { const was = t; t += step; if (over(t) > 0) continue; let a = was, b = t; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (over(m) > 0) a = m; else b = m; } return { x: from.x + along.x * b, y: from.y + along.y * b, z: from.z + along.z * b }; }
  return null;
}
export function setFloor({ blocks, bounds = HOME_BOUNDS, seats = HOME_SEATS, ground = null } = {}) {
  hills = ground;  home = !blocks; for (const k in BLOCKS) delete BLOCKS[k]; Object.assign(BLOCKS, blocks ?? { ...HOME, ...bought }); SEATS.splice(0, SEATS.length, ...seats); EDGE.splice(0, 4, ...bounds); CELL = (bounds[1] - bounds[0]) * (bounds[3] - bounds[2]) > 4000 ? 0.3 : 0.1;
  W = Math.round((EDGE[1] - EDGE[0]) / CELL); H = Math.round((EDGE[3] - EDGE[2]) / CELL); grids.clear();
}
setFloor();
// Pieces bought for the apartment, as blocks of the same kind. They only stand there, so elsewhere they are left out.
export function furnish(blocks) { if (home) for (const id in bought) delete BLOCKS[id]; bought = blocks; if (home) { Object.assign(BLOCKS, bought); grids.clear(); } }
// Adds something that stands on the floor for a while, such as the card table, or takes it away again with null.
export function setBlock(id, box) { if (box) BLOCKS[id] = box; else delete BLOCKS[id]; grids.clear(); }
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// The blocks that could be within a metre of a place. Where there are hundreds of trees they are sorted into squares first.
const SQUARE = 5;
function about(x, z) {
  if (CELL === 0.1) return grids.get('all') ?? grids.set('all', Object.values(BLOCKS)).get('all');
  let m = grids.get('near'); if (!m) { grids.set('near', m = new Map()); for (const b of Object.values(BLOCKS)) for (let i = Math.floor((b[0] - 1) / SQUARE); i <= (b[1] + 1) / SQUARE; i++) for (let j = Math.floor((b[2] - 1) / SQUARE); j <= (b[3] + 1) / SQUARE; j++) { const k = i * 1000 + j; m.has(k) ? m.get(k).push(b) : m.set(k, [b]); } }
  return m.get(Math.floor(x / SQUARE) * 1000 + Math.floor(z / SQUARE)) ?? [];
}
export function isFree(x, z, r = 0.25) {
  if (x < EDGE[0] + r || x > EDGE[1] - r || z < EDGE[2] + r || z > EDGE[3] - r) return false;
  for (const b of about(x, z)) { if (x > b[0] - r && x < b[1] + r && z > b[2] - r && z < b[3] + r && Math.hypot(x - clamp(x, b[0], b[1]), z - clamp(z, b[2], b[3])) < r) return false; }
  return true;
}
// The nearest place to (x, z) where someone of radius r fits. `others` are people and animals to keep clear of: { x, z, r }.
export function keepOut(x, z, r = 0.25, others = []) {
  for (let n = 0; n < 6; n++) {
    const was = [x, z];
    for (const o of others) { const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), far = r + (o.r ?? 0.25); if (d < far) { x = o.x + (d > 1e-4 ? dx / d : 0) * far; z = o.z + (d > 1e-4 ? dz / d : 1) * far; } }
    for (const b of about(x, z)) {
      const nx = clamp(x, b[0], b[1]), nz = clamp(z, b[2], b[3]), dx = x - nx, dz = z - nz, d = Math.hypot(dx, dz); if (d >= r) continue;
      if (d > 1e-6) { x = nx + dx / d * r; z = nz + dz / d * r; continue; }
      // Inside the block: out by the nearest side that isn't against a wall.
      const ways = [[b[0] - r, z], [b[1] + r, z], [x, b[2] - r], [x, b[3] + r]].filter(([a, c]) => a >= EDGE[0] + r && a <= EDGE[1] - r && c >= EDGE[2] + r && c <= EDGE[3] - r);
      if (ways.length) [x, z] = ways.reduce((m, w) => Math.hypot(w[0] - x, w[1] - z) < Math.hypot(m[0] - x, m[1] - z) ? w : m);
    }
    x = clamp(x, EDGE[0] + r, EDGE[1] - r); z = clamp(z, EDGE[2] + r, EDGE[3] - r);
    if (Math.hypot(x - was[0], z - was[1]) < 1e-5) break;
  }
  return isFree(x, z, r - 1e-3) ? [x, z] : at(nearestOpen(open(r), x, z)); // wedged between two pieces of furniture
}

// ---- finding a way round the furniture ----
const at = i => [EDGE[0] + (i % W + 0.5) * CELL, EDGE[2] + (Math.floor(i / W) + 0.5) * CELL];
const cell = (x, z) => clamp(Math.floor((x - EDGE[0]) / CELL), 0, W - 1) + W * clamp(Math.floor((z - EDGE[2]) / CELL), 0, H - 1);
const open = r => {
  let g = grids.get(r); if (g) return g; if (CELL === 0.1) g = Uint8Array.from({ length: W * H }, (_, i) => isFree(...at(i), r) ? 1 : 0);
  else { // in a wide place only the squares near each block are looked at
    g = new Uint8Array(W * H).fill(1); const m = Math.ceil(r / CELL); for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) if (i < m || j < m || i >= W - m || j >= H - m) g[i + j * W] = 0;
    for (const b of Object.values(BLOCKS)) for (let i = Math.max(0, Math.floor((b[0] - r - EDGE[0]) / CELL)); i <= Math.min(W - 1, (b[1] + r - EDGE[0]) / CELL); i++) for (let j = Math.max(0, Math.floor((b[2] - r - EDGE[2]) / CELL)); j <= Math.min(H - 1, (b[3] + r - EDGE[2]) / CELL); j++) { const x = EDGE[0] + (i + 0.5) * CELL, z = EDGE[2] + (j + 0.5) * CELL; if (Math.hypot(x - clamp(x, b[0], b[1]), z - clamp(z, b[2], b[3])) < r) g[i + j * W] = 0; }
  }
  grids.set(r, g); return g;
};
export function clearLine(a, b, r = 0.25) {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL * 0.4));
  for (let i = 1; i < n; i++) if (!isFree(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, r - 0.01)) return false;
  return true;
}
// Where to begin something that covers ground, such as a cartwheel, so that it stays clear of furniture and `others` and ends about as far past { x, z } as it began before it.
// goes: how far it takes her, in metres to her left and ahead. side: 1 to go to her left, -1 her right, 0 ahead. Where there is no room she steps back or forward a little (`lane`), then tries another way. If she is in a tight corner she comes out toward the middle of the floor first. Null if there is no room anywhere.
export function runUp({ x, z, turn }, goes, side, others = []) {
  const [X0, X1, Z0, Z1] = home ? ROOMS[roomOf({ x, z })].box : EDGE;
  const RAD = Math.PI / 180, far = Math.hypot(...goes), own = Math.atan2(goes[0], goes[1]) / RAD;
  for (const out of [0, 0.35, 0.7, 1]) for (const off of [0, 180, 20, -20, 160, -160, 45, -45, 135, -135, 90, -90]) for (const lane of [0, -0.35, -0.7, 0.35]) for (const k of [0.5, 0.35, 0.65, 0.2, 0.8, 0, 1]) {
    const way = turn + 90 * side + off, dx = Math.sin(way * RAD), dz = Math.cos(way * RAD), mid = [x + ((X0 + X1) / 2 - x) * out + Math.sin(turn * RAD) * lane, z + ((Z0 + Z1) / 2 - z) * out + Math.cos(turn * RAD) * lane], a = [mid[0] - dx * far * k, mid[1] - dz * far * k], b = [a[0] + dx * far, a[1] + dz * far];
    const near = o => { const t = clamp((o.x - a[0]) * dx + (o.z - a[1]) * dz, 0, far); return Math.hypot(a[0] + dx * t - o.x, a[1] + dz * t - o.z) < 0.5 + (o.r ?? 0.25); };
    if (!others.some(near) && clearLine([a[0] - dx * 0.1, a[1] - dz * 0.1], [b[0] + dx * 0.1, b[1] + dz * 0.1], 0.4)) return { x: a[0], z: a[1], turn: turn + ((way - own - turn + 540) % 360 + 360) % 360 - 180 };
  }
  return null;
}
// Where to lie, kneel or stretch out: the place nearest to { x, z, turn } where `box` is clear of furniture and `others`, turned as little as possible.
// box: the floor it takes, [to her right, to her left, behind, ahead] in metres, as seen from where she begins. Null if there is no room anywhere.
export function clearFor(at, box, others = []) {
  const snug = box.map((m, i) => m - Math.sign(m) * (i < 2 ? 0.08 : 0.1)); // where it is tight, without the space to spare
  return fit(at, box, others) ?? fit(at, snug, others) ?? (home ? fit(at, snug, others, 9) : null); // and then the next room
}
function fit({ x, z, turn }, box, others, reach = 0, r = 0.08) {
  const g = open(r), room = roomOf({ x, z }), RAD = Math.PI / 180, [X0, X1, Z0, Z1] = reach ? EDGE : home ? ROOMS[room].box : [x - 3, x + 3, z - 3, z + 3], most = reach || 4, step = reach ? 0.3 : 0.15, tries = [[x, z, 0]];
  for (let a = Math.max(X0, x - most); a <= Math.min(X1, x + most); a += step) for (let c = Math.max(Z0, z - most); c <= Math.min(Z1, z + most); c += step) tries.push([a, c, Math.hypot(a - x, c - z)]);
  const all = tries.flatMap(([a, c, far]) => [0, 30, -30, 60, -60, 90, -90, 135, -135, 180].map(t => [far + Math.abs(t) / 150, a, c, t])).sort((a, b) => a[0] - b[0]);
  const grid = (a, b) => { const n = Math.ceil((b - a) / 0.1), out = []; for (let i = 0; i <= n; i++) out.push(a + (b - a) * i / n); return out; }, spots = grid(box[0], box[1]).flatMap(l => grid(box[2], box[3]).map(f => [l, f]));
  for (const [, a, c, t] of all) {
    const s = Math.sin((turn + t) * RAD), k = Math.cos((turn + t) * RAD); if (far(a, c, x, z) > 0.01 && !isFree(a, c, 0.25)) continue;
    if (others.some(o => { const l = (o.x - a) * k - (o.z - c) * s, f = (o.x - a) * s + (o.z - c) * k; return Math.hypot(l - clamp(l, box[0], box[1]), f - clamp(f, box[2], box[3])) < (o.r ?? 0.25); })) continue;
    if (spots.every(([l, f]) => { const u = a + l * k + f * s, v = c - l * s + f * k; return u > EDGE[0] && u < EDGE[1] && v > EDGE[2] && v < EDGE[3] && g[cell(u, v)]; })) return { x: a, z: c, turn: turn + t };
  }
  return null;
}
const far = (a, c, x, z) => Math.hypot(a - x, c - z);
function nearestOpen(g, x, z) {
  let best = -1, far = Infinity; const c = cell(x, z); if (g[c]) return c;
  for (let i = 0; i < g.length; i++) if (g[i]) { const p = at(i), d = Math.hypot(p[0] - x, p[1] - z); if (d < far) { far = d; best = i; } }
  return best;
}
function put(heap, item) { let i = heap.push(item) - 1; while (i) { const up = (i - 1) >> 1; if (heap[up][0] <= item[0]) break; heap[i] = heap[up]; i = up; } heap[i] = item; }
function take(heap) {
  const top = heap[0], last = heap.pop(), n = heap.length; if (!n) return top;
  let i = 0; for (;;) { let k = 2 * i + 1; if (k >= n) break; if (k + 1 < n && heap[k + 1][0] < heap[k][0]) k++; if (heap[k][0] >= last[0]) break; heap[i] = heap[k]; i = k; }
  heap[i] = last; return top;
}
// The corners of a walk from one place to another, ending as near as it can get. The starting place is left out.
export function route(from, to, r = 0.25) {
  const a = keepOut(...from, r), b = keepOut(...to, r); if (clearLine(a, b, r)) return [b];
  const g = open(r), s = nearestOpen(g, ...a), e = nearestOpen(g, ...b), cost = new Float32Array(W * H).fill(Infinity), back = new Int32Array(W * H).fill(-1), done = new Uint8Array(W * H), end = at(e);
  const far = k => { const p = at(k); return Math.hypot(p[0] - end[0], p[1] - end[1]); }, todo = [[far(s), s]]; // a heap, the most promising square first
  cost[s] = 0;
  while (todo.length) {
    const i = take(todo)[1]; if (i === e) break; if (done[i]) continue; done[i] = 1; const x = i % W, y = Math.floor(i / W);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const u = x + dx, v = y + dy, k = u + v * W; if ((!dx && !dy) || u < 0 || v < 0 || u >= W || v >= H || !g[k] || !g[x + v * W] || !g[u + y * W]) continue;
      const c = cost[i] + Math.hypot(dx, dy) * CELL; if (c < cost[k] - 1e-6) { cost[k] = c; back[k] = i; put(todo, [c + far(k), k]); }
    }
  }
  if (back[e] < 0) return [];
  const path = [b]; for (let i = e; i >= 0; i = back[i]) path.unshift(at(i)); path.unshift(a); const most = CELL > 0.1 ? 60 : Infinity;
  const out = []; let here = 0; // pull the path tight
  while (here < path.length - 1) { let n = Math.min(path.length - 1, here + most); while (n > here + 1 && !clearLine(path[here], path[n], r)) n--; out.push(path[n]); here = n; }
  return out;
}
// The same, keeping clear of people who are standing about: [{ x, z }].
export function routeRound(from, to, r, people = []) {
  people.forEach((p, i) => { BLOCKS[`person${i}`] = [p.x - 0.2, p.x + 0.2, p.z - 0.2, p.z + 0.2]; }); grids.clear();
  try { return route(from, to, r); } finally { people.forEach((_, i) => { delete BLOCKS[`person${i}`]; }); grids.clear(); }
}
