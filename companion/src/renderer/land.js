// The lie of the land in the adventure world: how high the ground is, where the roads, the water and the trees are, and where there is room to walk.
// No drawing here, so tests and the scenery scripts can use it too. Metres: x to her left as she arrives, y up, z the way she faces. The village lies level at 0.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
export function noise(x, y) { // -1 to 1, about 1 across
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * f * (f * (f * 6 - 15) + 10), v = g * g * g * (g * (g * 6 - 15) + 10);
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v) * 2 - 1;
}
export const SIDE = 150;                          // how far anyone can go from the middle, along x and z
export const WATER = -1.6;                        // the lake and the stream stand level
export const LAKE = { x: -84, z: 44, a: 27, b: 19 };
export const BRIDGE = { x: 4, z: 56, half: 1.9, long: 7.5, high: 0.55 }; // the middle of its deck, half its width, half its length
export const RUIN = { x: 95, z: -62 }, GROVE = { x: 22, z: 112 }, JETTY = { x: -59.5, z: 36, end: -68, half: 0.9 };
const streamZ = x => 56 + 7 * Math.sin((x - 4) * 0.036) + 2.5 * Math.sin((x - 4) * 0.093);
// Metres from the middle of the stream, which runs out of the lake and away to the east.
const toStream = x => (streamZ(x + 0.5) - streamZ(x - 0.5));
export function streamAway(x, z) { const s = toStream(x), d = Math.abs(z - streamZ(x)) / Math.sqrt(1 + s * s); return x > LAKE.x ? d : Math.hypot(d, LAKE.x - x); }
const lakeAway = (x, z) => (Math.hypot((x - LAKE.x) / LAKE.a, (z - LAKE.z) / LAKE.b) - 1) * LAKE.b + 1.6 * noise(x / 9, z / 9); // below 0 is lake

export const ROADS = [
  [[1, -11], [1.5, 0], [0.5, 12], [2, 28], [4, 46], [4, 66], [8, 80], [17, 96], [22, 108]],                // south over the bridge into the woods
  [[1.5, -2], [14, 0], [30, 3], [46, -8], [62, -26], [78, -46], [90, -58]],                                  // east to the ruins
  [[0, 1], [-14, -1], [-30, 6], [-46, 24], [-59, 36]],                                                    // west to the lake
  [[-14, -1], [-27, -10], [-34, -28], [-30, -60], [-14, -88], [14, -98], [46, -94], [72, -80], [90, -62]], // the long way round, north
  [[19, -6], [16, -1]],
];
const plain = (x, z) => {
  const r = Math.hypot(x, z + 2), out = smooth(36, 88, r); let h = out * (4.2 * noise(x / 62 + 7.3, z / 62) + 1.7 * noise(x / 26, z / 26 + 3.1) + 0.28 * noise(x / 8.5, z / 8.5) + 0.6);
  if (h < -0.2) h = -0.2 - 0.6 * (1 - Math.exp((h + 0.2) / 0.6)); // no hollows deep enough to fill with water
  h += 11 * Math.exp(-((x - RUIN.x) ** 2 + (z - RUIN.z) ** 2) / (2 * 30 * 30)) * smooth(30, 70, r) + 5 * smooth(80, 135, z) + 6 * smooth(-85, -150, z) + 5 * smooth(-105, -150, x);
  const far = Math.sqrt(Math.sqrt(x ** 4 + z ** 4)), up = smooth(140, 420, far); return h + up * (34 + 30 * noise(x / 130 + 1.7, z / 130) + 10 * noise(x / 45, z / 45)) * (1 - 0.75 * Math.exp(-((z - 90) ** 2) / 9000) * smooth(100, 200, x));
};
// The top of the hill and the clearing in the woods are level enough to stand about on.
const FLATS = [{ ...RUIN, r: 9, w: 9 }, { ...GROVE, r: 8, w: 9 }].map(f => ({ ...f, h: plain(f.x, f.z) }));
export function bank(x, z) { // the ground itself, without the bridge or the jetty
  let h = plain(x, z); for (const f of FLATS) { const d = Math.hypot(x - f.x, z - f.z); if (d < f.r + f.w) h = mix(f.h, h, smooth(f.r, f.r + f.w, d)); }
  if (z < 0 || z > 100) return h;
  const s = streamAway(x, z), l = x < -20 ? lakeAway(x, z) : 99, n = Math.min(s - 2.4, l); if (n > 26) return h;
  h = mix(Math.min(h, -0.5 + n * 0.05), h, smooth(6, 26, n)); return mix(-3.1, h, smooth(-3.4, 3.2, n + 0.35 * noise(x / 3, z / 3)));
}
export function onBridge(x, z) { return Math.abs(x - BRIDGE.x) <= BRIDGE.half + 0.02 && Math.abs(z - BRIDGE.z) <= BRIDGE.long; }
export const onJetty = (x, z) => x >= JETTY.end && x <= JETTY.x + 1.6 && Math.abs(z - JETTY.z) <= JETTY.half + 0.02;
const DECK = -0.75, foot = [-1, 1].map(s => bank(BRIDGE.x, BRIDGE.z + s * BRIDGE.long)), shore = bank(JETTY.x + 1.6, JETTY.z);
// Where feet and hooves stand.
export function ground(x, z) {
  if (onBridge(x, z)) { const t = (z - BRIDGE.z) / BRIDGE.long; return mix(foot[0], foot[1], (t + 1) / 2) + (BRIDGE.high - (foot[0] + foot[1]) / 2) * (1 - t * t); }
  if (onJetty(x, z)) return mix(DECK, shore, smooth(JETTY.x - 1.2, JETTY.x + 1.6, x));
  return bank(x, z);
}
export function slope(x, z, e = 0.5) { return [(ground(x + e, z) - ground(x - e, z)) / (2 * e), (ground(x, z + e) - ground(x, z - e)) / (2 * e)]; }
export const deep = (x, z) => WATER - bank(x, z);

export function roadAway(x, z) {
  let best = 1e9; for (const road of ROADS) for (let i = 0; i < road.length - 1; i++) { const [a, b] = road[i], [c, d] = road[i + 1], u = c - a, v = d - b, t = clamp(((x - a) * u + (z - b) * v) / (u * u + v * v)); best = Math.min(best, Math.hypot(x - a - u * t, z - b - v * t)); }
  return best;
}
// How much of a wood it is there, from 0 to 1.
export function wood(x, z) {
  const south = smooth(68, 88, z + 6 * noise(x / 18, z / 18)) * smooth(-95, -60, x), west = 1 - smooth(26, 42, Math.hypot(x + 78, z + 62) + 5 * noise(x / 14 + 9, z / 14)), north = smooth(-112, -132, z + 8 * noise(x / 22, 4)), rim = smooth(142, 165, Math.max(Math.abs(x), Math.abs(z)) + 8 * noise(x / 20, z / 20 + 5));
  return clamp(Math.max(south, west, north, rim * 0.8) * (1 - (1 - smooth(9, 14, Math.hypot(x - GROVE.x, z - GROVE.z)))));
}

// ---- buildings ----
// The floor each thing takes: [min x, max x, min z, max z]. village.py builds the same things in the same places.
export const TAVERN = { x: [-7, 7], z: [-22, -13], door: 1, wide: 1.3, thick: 0.3, high: 3.1 };
const T = TAVERN, w = T.thick;
export const COTTAGES = [
  { x: -17, z: 7, w: 6, d: 8, face: 'x', roof: 'thatch' }, { x: 16.5, z: 11, w: 6, d: 8, face: '-x', roof: 'tiles' }, { x: -14, z: 23, w: 7, d: 6, face: 'x', roof: 'slates' },
  { x: 17, z: 27, w: 7.5, d: 6, face: '-x', roof: 'thatch' }, { x: 33, z: -8, w: 8, d: 6, face: 'z', roof: 'tiles' }, { x: -33, z: -7, w: 6.5, d: 6, face: 'z', roof: 'slates' },
];
export const STABLE = { x: [14, 24], z: [-15, -8] }, SMITHY = { x: [-22, -14.5], z: [-14.5, -8.5] };
export const RAIL = { x: [7.6, 11.4], z: -8.6 };
export const HITCHED = [{ x: 8.5, z: -6.9, turn: 180 }, { x: 10.6, z: -6.9, turn: 180 }]; // where the two horses wait, noses to the rail
const box = (x, z, r, q = r) => [x - r, x + r, z - q, z + q];
export const BLOCKS = {
  bench: [-1.35, 1.35, -2.85, -1.95], well: box(7, 6.5, 0.95), stall: [-10.2, -7.6, 2.6, 4.6], board: [-4.4, -2.6, -9.75, -9.45], rail: [RAIL.x[0], RAIL.x[1], RAIL.z - 0.12, RAIL.z + 0.12], trough: [12, 13.2, -8.9, -8.2], cart: [-12.6, -10.2, -7.6, -5.4], sign: box(5.6, 2.6, 0.12),
  // The tavern: its walls with the doorway left open, then what stands inside.
  north: [T.x[0], T.x[1], T.z[0], T.z[0] + w], west: [T.x[0], T.x[0] + w, T.z[0], T.z[1]], east: [T.x[1] - w, T.x[1], T.z[0], T.z[1]], southA: [T.x[0], T.door - T.wide / 2, T.z[1] - w, T.z[1]], southB: [T.door + T.wide / 2, T.x[1], T.z[1] - w, T.z[1]],
  hearth: [-6.7, -5.45, -19.1, -16.1], bar: [2.1, 6.7, -18.75, -18.1], barEnd: [2.1, 2.7, -20.5, -18.1], shelves: [2.2, 6.7, -21.7, -21.25], kegs: [-1.5, 1.4, -21.7, -20.9], stairs: [-6.7, -5.7, -21.7, -19.6], settle: [-3.35, -2.8, -18.85, -16.35], fireTable: [-4.75, -4.05, -18, -17.2],
  tableA: [-5.3, -3.5, -15.35, -14.45], tableABench1: [-5.3, -3.5, -14.32, -14.02], tableABench2: [-5.3, -3.5, -15.78, -15.48], tableB: [3.35, 5.15, -15.6, -14.7], tableBBench1: [3.35, 5.15, -14.57, -14.27], tableBBench2: [3.35, 5.15, -16.03, -15.73], 
  stableBack: [14, 24, -15, -14.7], stableWest: [14, 14.3, -15, -8], stableEast: [23.7, 24, -15, -8], stallA: [17.2, 17.4, -15, -10.6], stallB: [20.6, 20.8, -15, -10.6], hay: [21.6, 23.6, -14.6, -12.6], stablePostA: box(17.3, -8.2, 0.14), stablePostB: box(20.7, -8.2, 0.14),
  forge: [-21.6, -19.4, -14.2, -12.6], anvil: box(-17.8, -11.2, 0.4), smithBack: [-22, -14.5, -14.5, -14.2], smithWest: [-22, -21.7, -14.5, -8.5], smithPost: box(-14.7, -8.7, 0.14), smithBench: [-16.6, -14.8, -14.2, -13.5],
  ...Object.fromEntries(COTTAGES.map((c, i) => [`cottage${i}`, [c.x - c.w / 2, c.x + c.w / 2, c.z - c.d / 2, c.z + c.d / 2]])),
  parapetA: [BRIDGE.x - BRIDGE.half - 0.4, BRIDGE.x - BRIDGE.half, BRIDGE.z - BRIDGE.long, BRIDGE.z + BRIDGE.long], parapetB: [BRIDGE.x + BRIDGE.half, BRIDGE.x + BRIDGE.half + 0.4, BRIDGE.z - BRIDGE.long, BRIDGE.z + BRIDGE.long],
  shrine: box(GROVE.x, GROVE.z + 4, 0.8), camp: box(-41, -84, 0.6),
};
// Stones of the ruined tower: a broken ring with a gap to walk in by.
export const TOWER = Array.from({ length: 18 }, (_, i) => i).filter(i => ![7, 8, 9, 15].includes(i)).map(i => { const a = i / 18 * Math.PI * 2; return { x: RUIN.x + 4.6 * Math.cos(a), z: RUIN.z + 4.6 * Math.sin(a), a, high: [5.2, 5.6, 4.8, 3.4, 2.6, 1.6, 0.9, 0, 0, 0, 0.8, 1.2, 2.2, 3, 2.1, 0, 3.6, 4.6][i] }; });
export const STONES = [[-52, -96, 2.4], [-45, -104, 1.8], [-57, -106, 2.9], [-50, -112, 2.1], [-61, -98, 1.5]].map(([x, z, h]) => ({ x: x + 90, z: z - 6, h })); // standing stones by the north road
TOWER.forEach((t, i) => { BLOCKS[`tower${i}`] = box(t.x, t.z, 0.72); }); STONES.forEach((t, i) => { BLOCKS[`stone${i}`] = box(t.x, t.z, 0.55); });

// Fences, as lines of posts. Horses graze behind the first.
export const FENCES = [[[27, -14], [27, -30], [48, -30], [48, -16], [40, -13]], [[-22, 13], [-30, 15], [-30, 27], [-20, 28]], [[23, 16], [34, 17], [33, 32], [23, 32]]];
FENCES.forEach((f, n) => f.slice(1).forEach(([c, d], i) => { const [a, b] = f[i], k = Math.ceil(Math.hypot(c - a, d - b) / 1.2); for (let j = 0; j <= k; j++) BLOCKS[`fence${n}-${i}-${j}`] = box(mix(a, c, j / k), mix(b, d, j / k), 0.4, 0.4); }));

// ---- trees, bushes and rocks: the same ones every time ----
function scatter() {
  let seed = 11; const r = () => (seed = seed * 16807 % 2147483647) / 2147483647, out = [], cells = new Map(), key = (x, z) => `${Math.floor(x / 6)},${Math.floor(z / 6)}`;
  const clear = (x, z, gap) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const o of cells.get(key(x + i * 6, z + j * 6)) ?? []) if (Math.hypot(o.x - x, o.z - z) < gap) return false; return true; };
  for (let n = 0; n < 26000; n++) {
    const wide = 235, x = (r() * 2 - 1) * wide, z = (r() * 2 - 1) * wide, k = r(), big = r(), turn = r() * 6.283, w_ = wood(x, z), inside = Math.max(Math.abs(x), Math.abs(z)) < SIDE + 4, home = Math.hypot(x, z + 2);
    if (k > w_ * (inside ? 0.62 : 0.4) + 0.006 || home < 34 || !clear(x, z, inside ? 3.6 : 5)) continue; if (bank(x, z) < -0.9 || roadAway(x, z) < 4.2 || Math.hypot(x - RUIN.x, z - RUIN.z) < 17) continue;
    const t = { x, z, s: 0.75 + 0.55 * big, turn, kind: noise(x / 30 + 3, z / 30) + (r() - 0.5) * 0.9 > 0.12 && w_ > 0.2 ? 'pine' : 'oak' }; out.push(t); const c = key(x, z); cells.has(c) ? cells.get(c).push(t) : cells.set(c, [t]);
  }
  // A few placed by hand, to frame the village.
  for (const [x, z, s, kind] of [[-9.5, -26, 1.15, 'oak'], [9, -27, 1.05, 'oak'], [-24, -2, 0.95, 'oak'], [26.5, 5, 1, 'oak'], [-9, 13.5, 0.72, 'oak'], [25, -20, 0.9, 'oak'], [-22, 30, 1, 'oak'], [8.5, 34, 0.9, 'oak'], [-1, -29, 1.2, 'pine'], [-27, -17, 1.1, 'pine'], [-7, 38, 0.8, 'oak']]) out.push({ x, z, s, turn: x * 7, kind });
  return out;
}
export const TREES = scatter();
export const BOULDERS = (() => { let seed = 5; const r = () => (seed = seed * 16807 % 2147483647) / 2147483647, out = []; for (let n = 0; n < 900 && out.length < 90; n++) { const x = (r() * 2 - 1) * 146, z = (r() * 2 - 1) * 146, s = 0.35 + 1.1 * r() ** 2; if (Math.hypot(x, z) < 40 || roadAway(x, z) < 3 || bank(x, z) < -1.4 || Math.hypot(x - GROVE.x, z - GROVE.z) < 9 || TREES.some(t => Math.hypot(t.x - x, t.z - z) < 2)) continue; out.push({ x, z, s, turn: r() * 6.283 }); } return out; })();
TREES.forEach((t, i) => { if (Math.max(Math.abs(t.x), Math.abs(t.z)) < SIDE) BLOCKS[`tree${i}`] = box(t.x, t.z, 0.3 * t.s); }); BOULDERS.forEach((t, i) => { if (t.s > 0.5) BLOCKS[`rock${i}`] = box(t.x, t.z, t.s * 0.62); });
// Water nobody walks into, as strips along x.
for (let z = 20; z < 90; z += 1) for (let x = -SIDE, from = null; x <= SIDE; x += 1) {
  const wet = deep(x + 0.5, z + 0.5) > 0.12 && !onBridge(x + 0.5, z + 0.5) && !(onJetty(x + 0.5, z + 0.5)) && x < SIDE; if (wet) from ??= x; else if (from !== null) { BLOCKS[`water${from},${z}`] = [from, x, z, z + 1]; from = null; }
}

const at = (id, x, z, turn, high, by) => ({ id, x, z, turn, high, by });
export const SEATS = [
  at('bench-left', 0.72, -1.8, 0, 0.45, 'beside you on the bench outside the tavern'), at('bench-right', -0.72, -1.8, 0, 0.45, 'beside you on the bench outside the tavern'),
  at('settle-left', -3.62, -17.15, -90, 0.45, 'on the settle by the tavern fire'), at('settle-right', -3.62, -18.05, -90, 0.45, 'on the settle by the tavern fire'),
];
export const FLOOR = { bounds: [-SIDE, SIDE, -SIDE, SIDE], blocks: BLOCKS, seats: SEATS, ground };
export const inTavern = (x, z, more = 0) => x > T.x[0] - more && x < T.x[1] + more && z > T.z[0] - more && z < T.z[1] + more;
// Words for where someone is, for her to know.
export function whereabouts(x, z) {
  if (inTavern(x, z)) return 'inside the tavern, the Drowsy Griffin'; if (x > 14 && x < 24 && z > -15 && z < -8) return 'in the stable'; if (Math.hypot(x, z + 2) < 34) return 'in the village of Hollowmere';
  if (onBridge(x, z)) return 'on the old stone bridge'; if (Math.hypot(x - RUIN.x, z - RUIN.z) < 16) return 'at the ruined watchtower on the hill'; if (Math.hypot(x - GROVE.x, z - GROVE.z) < 14) return 'in the clearing with the old shrine, deep in the woods';
  if (lakeAway(x, z) < 14 && x < -30) return 'by the lake'; if (STONES.some(s => Math.hypot(x - s.x, z - s.z) < 14)) return 'among the standing stones'; if (wood(x, z) > 0.4) return 'in the woods'; return 'out in the open country';
}
