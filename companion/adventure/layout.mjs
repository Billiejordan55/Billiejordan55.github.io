// Hands the plan in src/renderer/land.js to village.py: node adventure/layout.mjs <file.json> <heights.bin>
import fs from 'node:fs'; import * as L from '../src/renderer/land.js';
const { SIDE } = L, step = 0.5, n = SIDE * 2 / step + 1, h = new Float32Array(n * n), b = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { h[j * n + i] = L.ground(-SIDE + i * step, -SIDE + j * step); b[j * n + i] = L.bank(-SIDE + i * step, -SIDE + j * step); }
const { TAVERN, COTTAGES, STABLE, SMITHY, RAIL, TOWER, STONES, FENCES, BRIDGE, JETTY, GROVE, RUIN, WATER } = L, blocks = Object.fromEntries(Object.entries(L.BLOCKS).filter(([k]) => !/^(water|tree|rock|fence)/.test(k)));
fs.writeFileSync(process.argv[2], JSON.stringify({ SIDE, step, n, TAVERN, COTTAGES, STABLE, SMITHY, RAIL, TOWER, STONES, FENCES, BRIDGE, JETTY, GROVE, RUIN, WATER, blocks })); fs.writeFileSync(process.argv[3], Buffer.concat([Buffer.from(h.buffer), Buffer.from(b.buffer)]));
