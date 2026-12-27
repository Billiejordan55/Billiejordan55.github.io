import { ROOM } from './room.js';

// Where there is room to stand in the apartment, for everyone who walks about in it.
// Each block is the floor a piece of furniture covers, with any gap behind or beside it that is too small to stand in: [min x, max x, min z, max z] in metres. Keep them in step with room/build.py.
export const BLOCKS = {}, SEATS = [];
const HOME = {
  sofa: [-1.18, 1.18, -3.6, -1.9], lamp: [1.18, 1.77, -3.6, -2.45], sideTable: [-1.84, -1.18, -3.6, -2.21],
  cabinet: [-4, -3.44, -2.25, 0.45], shelves: [3.67, 4, 0.04, 2.36], armchair: [2.3, 3.22, -1.22, -0.28], lowTable: [-2.86, -2.24, 0.35, 1.45],
  leftPlant: [-2.95, -2.55, -3.6, -2.55], rightPlant: [3.15, 4, -3.6, -2.55], kitchen: [-4, 0.23, 4.14, 4.8], easel: [0.82, 1.48, 3.96, 4.8],
};
// Places to sit. x, z: where someone stands before sitting back. turn: the way they face, in degrees, 0 being toward +z. high: the top of the seat.
// by: words for where that is. The middle of the sofa is hers.
const HOME_SEATS = [
  { id: 'sofa-left', x: 0.62, z: -1.75, turn: 0, high: 0.44, by: 'beside you on the sofa' }, { id: 'sofa-right', x: -0.62, z: -1.75, turn: 0, high: 0.44, by: 'beside you on the sofa' },
  { id: 'armchair', x: 2.36, z: -0.54, turn: -62, high: 0.42, by: 'in the armchair' },
];
const HOME_BOUNDS = [ROOM.minX, ROOM.maxX, ROOM.minZ + 0.35, ROOM.maxZ]; // the curtains hang in front of the window
const CELL = 0.1, EDGE = []; let W = 0, H = 0; const grids = new Map();
// Changes the floor for another place. With nothing given it is her apartment again. bounds: [min x, max x, min z, max z].
let bought = {}, home = true;
export function setFloor({ blocks, bounds = HOME_BOUNDS, seats = HOME_SEATS } = {}) {
  home = !blocks; for (const k in BLOCKS) delete BLOCKS[k]; Object.assign(BLOCKS, blocks ?? { ...HOME, ...bought }); SEATS.splice(0, SEATS.length, ...seats); EDGE.splice(0, 4, ...bounds);
  W = Math.round((EDGE[1] - EDGE[0]) / CELL); H = Math.round((EDGE[3] - EDGE[2]) / CELL); grids.clear();
}
setFloor();
// Pieces bought for the apartment, as blocks of the same kind. They only stand there, so elsewhere they are left out.
export function furnish(blocks) { if (home) for (const id in bought) delete BLOCKS[id]; bought = blocks; if (home) { Object.assign(BLOCKS, bought); grids.clear(); } }
// Adds something that stands on the floor for a while, such as the card table, or takes it away again with null.
export function setBlock(id, box) { if (box) BLOCKS[id] = box; else delete BLOCKS[id]; grids.clear(); }
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function isFree(x, z, r = 0.25) {
  if (x < EDGE[0] + r || x > EDGE[1] - r || z < EDGE[2] + r || z > EDGE[3] - r) return false;
  for (const b of Object.values(BLOCKS)) if (Math.hypot(x - clamp(x, b[0], b[1]), z - clamp(z, b[2], b[3])) < r) return false;
  return true;
}
// The nearest place to (x, z) where someone of radius r fits. `others` are people and animals to keep clear of: { x, z, r }.
export function keepOut(x, z, r = 0.25, others = []) {
  for (let n = 0; n < 6; n++) {
    const was = [x, z];
    for (const o of others) { const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), far = r + (o.r ?? 0.25); if (d < far) { x = o.x + (d > 1e-4 ? dx / d : 0) * far; z = o.z + (d > 1e-4 ? dz / d : 1) * far; } }
    for (const b of Object.values(BLOCKS)) {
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
const open = r => { let g = grids.get(r); if (!g) grids.set(r, g = Uint8Array.from({ length: W * H }, (_, i) => isFree(...at(i), r) ? 1 : 0)); return g; };
export function clearLine(a, b, r = 0.25) {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.04);
  for (let i = 1; i < n; i++) if (!isFree(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, r - 0.01)) return false;
  return true;
}
// Where to begin something that covers ground, such as a cartwheel, so that it stays clear of furniture and `others` and ends about as far past { x, z } as it began before it.
// goes: how far it takes her, in metres to her left and ahead. side: 1 to go to her left, -1 her right, 0 ahead. Where there is no room she steps back or forward a little (`lane`), then tries another way. If she is in a tight corner she comes out toward the middle of the floor first. Null if there is no room anywhere.
export function runUp({ x, z, turn }, goes, side, others = []) {
  const RAD = Math.PI / 180, far = Math.hypot(...goes), own = Math.atan2(goes[0], goes[1]) / RAD;
  for (const out of [0, 0.35, 0.7, 1]) for (const off of [0, 180, 20, -20, 160, -160, 45, -45, 135, -135, 90, -90]) for (const lane of [0, -0.35, -0.7, 0.35]) for (const k of [0.5, 0.35, 0.65, 0.2, 0.8, 0, 1]) {
    const way = turn + 90 * side + off, dx = Math.sin(way * RAD), dz = Math.cos(way * RAD), mid = [x + ((EDGE[0] + EDGE[1]) / 2 - x) * out + Math.sin(turn * RAD) * lane, z + ((EDGE[2] + EDGE[3]) / 2 - z) * out + Math.cos(turn * RAD) * lane], a = [mid[0] - dx * far * k, mid[1] - dz * far * k], b = [a[0] + dx * far, a[1] + dz * far];
    const near = o => { const t = clamp((o.x - a[0]) * dx + (o.z - a[1]) * dz, 0, far); return Math.hypot(a[0] + dx * t - o.x, a[1] + dz * t - o.z) < 0.5 + (o.r ?? 0.25); };
    if (!others.some(near) && clearLine([a[0] - dx * 0.1, a[1] - dz * 0.1], [b[0] + dx * 0.1, b[1] + dz * 0.1], 0.4)) return { x: a[0], z: a[1], turn: turn + ((way - own - turn + 540) % 360 + 360) % 360 - 180 };
  }
  return null;
}
function nearestOpen(g, x, z) {
  let best = -1, far = Infinity; const c = cell(x, z); if (g[c]) return c;
  for (let i = 0; i < g.length; i++) if (g[i]) { const p = at(i), d = Math.hypot(p[0] - x, p[1] - z); if (d < far) { far = d; best = i; } }
  return best;
}
// The corners of a walk from one place to another, ending as near as it can get. The starting place is left out.
export function route(from, to, r = 0.25) {
  const a = keepOut(...from, r), b = keepOut(...to, r); if (clearLine(a, b, r)) return [b];
  const g = open(r), s = nearestOpen(g, ...a), e = nearestOpen(g, ...b), cost = new Float32Array(W * H).fill(Infinity), back = new Int32Array(W * H).fill(-1), todo = new Set([s]), end = at(e);
  cost[s] = 0;
  while (todo.size) {
    let i = -1, low = Infinity; for (const k of todo) { const p = at(k), f = cost[k] + Math.hypot(p[0] - end[0], p[1] - end[1]); if (f < low) { low = f; i = k; } }
    if (i === e) break; todo.delete(i); const x = i % W, y = Math.floor(i / W);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const u = x + dx, v = y + dy, k = u + v * W; if ((!dx && !dy) || u < 0 || v < 0 || u >= W || v >= H || !g[k] || !g[x + v * W] || !g[u + y * W]) continue;
      const c = cost[i] + Math.hypot(dx, dy) * CELL; if (c < cost[k] - 1e-6) { cost[k] = c; back[k] = i; todo.add(k); }
    }
  }
  if (back[e] < 0) return [];
  const path = [b]; for (let i = e; i >= 0; i = back[i]) path.unshift(at(i)); path.unshift(a);
  const out = []; let here = 0; // pull the path tight
  while (here < path.length - 1) { let n = path.length - 1; while (n > here + 1 && !clearLine(path[here], path[n], r)) n--; out.push(path[n]); here = n; }
  return out;
}
