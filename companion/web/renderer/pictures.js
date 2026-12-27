// What Mira draws on the easel and the short films she shows. Everything is made up here and drawn in code, with no outside pictures.
const TAU = Math.PI * 2;
// A repeatable list of random numbers, so a picture is the same picture each time it is drawn.
const dice = seed => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// ---- drawings: lists of strokes { colour, width, points } on a 620 by 500 sheet ----
export const SHEET = { w: 620, h: 500, paper: '#efe8da' };
const line = (colour, width, ...points) => ({ colour, width, points });
const curve = (colour, width, f, n = 22) => ({ colour, width, points: Array.from({ length: n + 1 }, (_, i) => f(i / n)) });
const oval = (colour, width, x, y, rx, ry = rx, a = 0, b = TAU) => curve(colour, width, t => [x + Math.cos(a + (b - a) * t) * rx, y + Math.sin(a + (b - a) * t) * ry], 26);
export const DRAWINGS = {
  city: () => {
    const r = dice(41), out = [], ink = '#26323a'; let x = 30;
    while (x < 580) { const w = 42 + r() * 46, top = 110 + r() * 170; out.push(line(ink, 3, [x, 440], [x, top], [x + w, top], [x + w, 440]));
      for (let y = top + 24; y < 410; y += 34) if (r() < 0.75) out.push(line(['#d8336b', '#e39a35', '#2f9fb0'][Math.floor(r() * 3)], 5, [x + 10, y], [x + 10 + r() * (w - 22), y])); x += w + 6; }
    out.push(line(ink, 3, [20, 440], [600, 440])); for (let i = 0; i < 12; i++) { const a = 30 + r() * 560, b = 40 + r() * 300; out.push(line('#7e97a3', 1.6, [a, b], [a - 9, b + 46])); }
    return out;
  },
  flower: () => {
    const out = [], x = 310, y = 185; out.push(curve('#3f7a4d', 6, t => [x + Math.sin(t * 2.4) * 22, y + 40 + t * 235]));
    for (const s of [1, -1]) out.push(curve('#3f7a4d', 4, t => [x + 14 + s * Math.sin(t * Math.PI) * 34 + s * t * 74, 350 - t * 62 + (s < 0 ? 24 : 0)]), curve('#3f7a4d', 4, t => [x + 14 + s * t * 74, 350 - t * 62 + Math.sin(t * Math.PI) * 26 + (s < 0 ? 24 : 0)]));
    for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; out.push(curve('#c0343f', 5, t => { const l = Math.sin(t * Math.PI) * 96 + 24, b = a + (t - 0.5) * 0.72; return [x + Math.cos(b) * l, y + Math.sin(b) * l]; })); }
    for (let k = 0; k < 4; k++) out.push(oval('#d99a2b', 5, x, y, 22 - k * 6)); return out;
  },
  cat: () => {
    const ink = '#2b2a2e', out = [oval(ink, 4, 310, 190, 88, 74, -0.6, TAU - 0.6 - 0)];
    for (const s of [1, -1]) { out.push(line(ink, 4, [310 + s * 80, 158], [310 + s * 78, 76], [310 + s * 28, 121]), oval('#5d9a4a', 6, 310 + s * 34, 182, 13, 15), line(ink, 6, [310 + s * 34, 172], [310 + s * 34, 192]));
      for (const d of [-10, 2, 14]) out.push(line('#77706b', 2, [310 + s * 40, 218 + d * 0.4], [310 + s * 118, 212 + d * 1.5])); }
    out.push(line('#c4576a', 6, [302, 208], [318, 208], [310, 216], [302, 208]), curve(ink, 3, t => [310 - Math.sin(t * Math.PI) * 4 - t * 24, 216 + Math.sin(t * Math.PI) * 18]), curve(ink, 3, t => [310 + t * 24, 216 + Math.sin(t * Math.PI) * 18]));
    out.push(curve(ink, 4, t => [250 - Math.sin(t * Math.PI) * 48, 246 + t * 190]), curve(ink, 4, t => [370 + Math.sin(t * Math.PI) * 48, 246 + t * 190]), line(ink, 4, [250, 436], [370, 436]), curve(ink, 9, t => [384 + t * 96, 420 - Math.sin(t * 2.6) * 120]), line(ink, 3, [292, 436], [292, 380]), line(ink, 3, [330, 436], [330, 380])); return out;
  },
  mountains: () => {
    const r = dice(77), out = [oval('#d9812f', 6, 440, 130, 42)], ridge = (y, h, colour) => { const p = []; for (let i = 0; i <= 14; i++) p.push([20 + i * 41.5, y - (i % 2 ? h * (0.5 + r() * 0.6) : r() * h * 0.2)]); out.push(line(colour, 4, ...p)); return p; };
    for (const [x, y] of ridge(290, 150, '#44586a')) if (y < 215) out.push(line('#8aa3b5', 3, [x - 16, y + 26], [x - 4, y + 16], [x + 4, y + 28], [x + 18, y + 20]));
    ridge(350, 80, '#54707a'); for (let i = 0; i < 9; i++) { const x = 50 + i * 64 + r() * 20, y = 440 + r() * 16; out.push(line('#2f5b43', 4, [x, y], [x, y - 74]), line('#2f5b43', 4, [x - 20, y - 14], [x, y - 44], [x + 20, y - 14]), line('#2f5b43', 4, [x - 14, y - 38], [x, y - 68], [x + 14, y - 38])); }
    for (let i = 0; i < 5; i++) out.push(curve('#5f93a8', 3, t => [60 + i * 100 + t * 90, 384 + (i % 2) * 14 + Math.sin(t * 9) * 4])); return out;
  },
};
// Draws strokes up to `upTo` points along. Returns where the pen is, or null once everything is drawn.
export function sketch(c, strokes, from, upTo) {
  let n = 0; c.lineCap = c.lineJoin = 'round';
  for (const s of strokes) { const last = s.points.length - 1; if (n + last >= from && n <= upTo) { c.strokeStyle = s.colour; c.lineWidth = s.width; c.beginPath(); const a = Math.max(0, from - n), b = Math.min(last, upTo - n);
      const at = t => { const i = Math.min(last - 1, Math.floor(t)), k = t - i, [p, q] = [s.points[i], s.points[i + 1]]; return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; };
      c.moveTo(...at(a)); for (let i = Math.floor(a) + 1; i < b; i++) c.lineTo(...s.points[i]); c.lineTo(...at(b)); c.stroke(); if (upTo < n + last) return at(b); }
    n += last + 1; if (upTo < n) return s.points[last]; }
  return null;
}
export const long = strokes => strokes.reduce((n, s) => n + s.points.length, 0);

// ---- films: silent, with title cards. draw(c, t, w, h) paints the moment t seconds in ----
const W = 768, H = 320; export const FRAME = { w: W, h: H };
const sky = (c, ...stops) => { const g = c.createLinearGradient(0, 0, 0, H); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); c.fillStyle = g; c.fillRect(0, 0, W, H); };
const disc = (c, x, y, r, colour) => { c.fillStyle = colour; c.beginPath(); c.arc(x, y, Math.max(0, r), 0, TAU); c.fill(); };
const box = (c, x, y, w, h, colour) => { c.fillStyle = colour; c.fillRect(x, y, w, h); };
const glow = (c, x, y, r, colour) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, colour); g.addColorStop(1, 'transparent'); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); };
const stars = (c, t, n = 60) => { const r = dice(9); for (let i = 0; i < n; i++) { const x = r() * W, y = r() * 170; c.globalAlpha = 0.4 + 0.5 * Math.sin(t * 1.3 + i) ** 2; box(c, x, y, 1.8, 1.8, '#e9f1ff'); } c.globalAlpha = 1; };
const card = (c, words, small) => { box(c, 0, 0, W, H, '#0b0c10'); c.strokeStyle = '#b98e3f'; c.lineWidth = 2; c.strokeRect(26, 22, W - 52, H - 44); c.fillStyle = '#f1e7d2'; c.textAlign = 'center'; c.textBaseline = 'middle'; const l = words.split('\n'); c.font = `${small ? 30 : 46}px Marcellus, "Palatino Linotype", Palatino, serif`; l.forEach((x, i) => c.fillText(x, W / 2, H / 2 + (i - (l.length - 1) / 2) * (small ? 42 : 58))); };
const hills = (c, y, h, speed, t, colour, step = 90) => { c.fillStyle = colour; c.beginPath(); c.moveTo(0, H); const o = t * speed; for (let x = 0; x <= W + 8; x += 8) c.lineTo(x, y - h * (0.5 + 0.3 * Math.sin((x + o) / step) + 0.2 * Math.sin((x + o) / step * 2.3 + 1))); c.lineTo(W, H); c.fill(); };
const train = (c, x, t, lit = 1) => { for (let k = 0; k < 4; k++) { const a = x - k * 168; box(c, a, 206, 160, 52, '#1c2530'); box(c, a, 206, 160, 5, '#9b2f3a'); for (let i = 0; i < 5; i++) box(c, a + 12 + i * 29, 219, 20, 17, i === 2 && k === 1 ? '#ffe2a0' : lit ? '#e7ab58' : '#2c3844'); for (const w of [24, 48, 112, 136]) disc(c, a + w, 260, 7, '#0a0d11'); } glow(c, x + 168, 236, 110, '#ffdf9a88'); };
function robot(c, x, y, t, o = {}) {
  const s = o.s ?? 1, hop = o.walk ? Math.abs(Math.sin(t * 7)) * 4 : 0, body = o.body ?? '#c9b27c'; c.save(); c.translate(x, y - hop); c.scale(s, s);
  for (const k of [-1, 1]) box(c, k * 11 - 5, -8 + (o.walk ? Math.sin(t * 7 + k * 1.6) * 3 : 0), 10, 10, '#4a4f55');
  box(c, -20, -44, 40, 36, body); box(c, -12, -34, 24, 12, '#5b5137'); c.save(); c.translate(0, -46); c.rotate((o.tilt ?? 0) + Math.sin(t * 1.7) * 0.05); box(c, -24, -30, 48, 28, body); for (const k of [-1, 1]) disc(c, k * 10, -16, 7, o.eyes ?? '#bff3ff'); box(c, -1, -42, 2, 12, '#4a4f55'); disc(c, 0, -43, 3.4, o.lamp ?? '#ff6b5e'); c.restore(); c.restore();
}
const plantlet = (c, x, y, k) => { c.strokeStyle = '#5fbf66'; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - 34 * k); c.stroke(); for (const s of [1, -1]) { c.beginPath(); c.moveTo(x, y - 20 * k); c.quadraticCurveTo(x + s * 18 * k, y - 34 * k, x + s * 22 * k, y - 18 * k); c.stroke(); } if (k > 0.95) { disc(c, x, y - 40, 9, '#ff8fb0'); disc(c, x, y - 40, 3.5, '#ffe28a'); } };
// Each film: a name, what it is about in a sentence for her to know, and scenes of [seconds, draw(c, t)], t counting from the start of the scene.
export const FILMS = {
  train: { name: 'The Night Train', about: 'A silent film of about a minute. Someone rides an empty night train through the hills, past a sleeping city, to the sea, and gets off just as the sun comes up.', scenes: [
    [4, c => card(c, 'The Night Train')],
    [13, (c, t) => { sky(c, '#0a1230', '#25305e', '#5a4a78'); stars(c, t); disc(c, 610, 74, 30, '#f4ecd0'); glow(c, 610, 74, 120, '#f4ecd044'); hills(c, 210, 90, 12, t, '#1b2248', 150); hills(c, 244, 60, 34, t, '#141a36'); train(c, -170 + t * 62, t); hills(c, 292, 30, 130, t, '#0a0e1c', 60); }],
    [4, c => card(c, 'Every seat was empty\nbut one.', true)],
    [12, (c, t) => { box(c, 0, 0, W, H, '#241c1f'); c.save(); c.beginPath(); c.rect(150, 40, 470, 190); c.clip(); sky(c, '#0c1634', '#3c3c70', '#8a5a78'); const r = dice(5); for (let i = 0; i < 34; i++) { const w = 30 + r() * 46, h = 40 + r() * 120, x = ((r() * 1500 - t * 90) % 1500 + 1500) % 1500 - 200; box(c, x, 230 - h, w, h, '#10142a'); for (let y = 236 - h; y < 222; y += 13) if (r() < 0.5) box(c, x + 6 + r() * (w - 16), y, 6, 5, ['#ffcf7a', '#ff7aa8', '#7fe0f0'][Math.floor(r() * 3)]); } c.restore(); c.strokeStyle = '#6b4a35'; c.lineWidth = 10; c.strokeRect(150, 40, 470, 190); glow(c, 400, 20, 260, '#ffbf7022'); disc(c, 246, 170, 28, '#0c0a0d'); box(c, 210, 196, 74, 130, '#0c0a0d'); }],
    [4, c => card(c, 'And at the last stop,\nthe sea.', true)],
    [16, (c, t) => { const k = Math.min(1, t / 11), y = 236 - k * 96; sky(c, k < 0.4 ? '#27305e' : '#5479a8', '#d98a78', '#ffc98a'); disc(c, 390, y, 40, '#ffe9b8'); glow(c, 390, y, 230, '#ffd28a66'); box(c, 0, 210, W, 110, '#4b5f86'); for (let i = 0; i < 26; i++) { const a = 214 + i * 4; c.globalAlpha = 0.5; box(c, 390 - 30 - i * 2 + Math.sin(t * 2 + i) * 14, a, 60 + i * 4, 1.8, '#ffe3b0'); } c.globalAlpha = 1; box(c, 0, 286, W, 40, '#2a2533'); const x = 90 + Math.min(1, t / 10) * 190; disc(c, x, 232, 11, '#17141d'); box(c, x - 9, 242, 18, 32, '#17141d'); box(c, x - 8 + Math.sin(t * 6) * (t < 10 ? 4 : 0), 272, 6, 16, '#17141d'); box(c, x + 2 - Math.sin(t * 6) * (t < 10 ? 4 : 0), 272, 6, 16, '#17141d'); }],
    [5, c => card(c, 'The End')] ] },
  robot: { name: 'Small Robot, Big Planet', about: 'A silent film of about a minute. A little robot alone on a dusty planet finds one green shoot, shelters it through a storm, and in the end it flowers and another robot turns up.', scenes: [
    [4, c => card(c, 'Small Robot, Big Planet')],
    [12, (c, t) => { sky(c, '#3a1d3a', '#a5533f', '#e0935a'); disc(c, 130, 70, 46, '#f0c08a'); disc(c, 640, 60, 16, '#d9a5a0'); hills(c, 250, 70, 8, t, '#8a4636', 170); hills(c, 290, 26, 60, t, '#6b3329'); robot(c, 380, 282, t, { walk: 1 }); }],
    [4, c => card(c, 'Nothing had grown here\nfor a thousand years.', true)],
    [10, (c, t) => { sky(c, '#4a2440', '#b86048', '#eaa468'); hills(c, 250, 60, 0, 0, '#8a4636', 170); box(c, 0, 270, W, 60, '#6b3329'); plantlet(c, 470, 272, Math.min(0.6, 0.25 + t * 0.04)); robot(c, Math.min(410, 180 + t * 42), 272, t, { walk: t < 5.4, tilt: t > 5.4 ? 0.22 : 0, eyes: t > 6 ? '#ffffff' : undefined, lamp: t > 6 ? '#8dff9a' : undefined }); }],
    [4, c => card(c, 'Then the wind came.', true)],
    [11, (c, t) => { sky(c, '#2a1826', '#6a3a34', '#8a5038'); box(c, 0, 270, W, 60, '#4f2820'); plantlet(c, 440, 272, 0.6); robot(c, 418, 272, t, { tilt: 0.3, s: 1.25 }); const r = dice(21); c.globalAlpha = 0.5; for (let i = 0; i < 90; i++) box(c, ((r() * 900 + t * (500 + r() * 500)) % 900) - 60, r() * H, 40 + r() * 50, 1.8, '#e6b98a'); c.globalAlpha = 1; }],
    [14, (c, t) => { sky(c, '#5f86b8', '#c9b7c0', '#ffd9a0'); disc(c, 610, 90, 36, '#fff2cf'); glow(c, 610, 90, 170, '#fff0c066'); hills(c, 250, 60, 0, 0, '#a86a4a', 170); box(c, 0, 270, W, 60, '#7d4a36'); plantlet(c, 420, 272, Math.min(1, 0.6 + t * 0.09)); robot(c, 360, 272, t, { tilt: 0.12, lamp: '#8dff9a' }); if (t > 6) robot(c, Math.max(490, 800 - (t - 6) * 62), 272, t + 1, { walk: t < 11, body: '#7fb0b8', tilt: -0.12, lamp: '#8dff9a' }); }],
    [5, c => card(c, 'The End')] ] },
  lighthouse: { name: 'The Last Lighthouse', about: 'A silent film of about a minute. A lighthouse keeper shines the light every night though no ship has come for years, and one stormy night a tiny boat follows it home.', scenes: [
    [4, c => card(c, 'The Last Lighthouse')],
    ...[[13, 0], null, [15, 1], null, [13, 2]].map((x, i) => x === null ? [4, c => card(c, i === 1 ? 'No ship had come in years.\nThe keeper lit the lamp anyway.' : 'Out in the dark,\nsomeone saw it.', true)] : [x[0], (c, t) => {
      const part = x[1], dawn = part === 2; sky(c, ...(dawn ? ['#7fa3c8', '#f0b9a0', '#ffe0ae'] : part ? ['#070b14', '#111a2a', '#1d2b3c'] : ['#0b1430', '#233058', '#4c4a72'])); if (!dawn && !part) stars(c, t);
      if (!dawn) { const a = t * 0.9, l = Math.cos(a); c.save(); c.globalAlpha = 0.35; c.fillStyle = '#ffe9a8'; c.beginPath(); c.moveTo(160, 92); c.lineTo(160 + 820 * l, 60 + 40 * Math.sin(a)); c.lineTo(160 + 820 * l, 180 + 40 * Math.sin(a)); c.fill(); c.restore(); }
      for (let k = 0; k < 3; k++) { c.fillStyle = dawn ? ['#6f93b0', '#5d82a2', '#4b7090'][k] : ['#18263a', '#121e30', '#0c1625'][k]; c.beginPath(); c.moveTo(0, H); for (let q = 0; q <= W + 8; q += 8) c.lineTo(q, 226 + k * 24 + Math.sin(q / 60 + t * (1.2 + k * 0.4) + k * 2) * (part === 1 ? 13 : 4)); c.lineTo(W, H); c.fill();
        if (k === 1 && part) { const bx = part === 1 ? 760 - t * 26 : Math.max(292, 470 - t * 30), by = 244 + Math.sin(bx / 60 + t * 1.6 + 2) * (part === 1 ? 13 : 4); c.save(); c.translate(bx, by); c.rotate(Math.sin(t * 1.9) * (part === 1 ? 0.2 : 0.05)); c.fillStyle = '#6d3a30'; c.beginPath(); c.moveTo(-26, 0); c.lineTo(26, 0); c.lineTo(17, 14); c.lineTo(-17, 14); c.fill(); box(c, -1.5, -40, 3, 40, '#3a2a22'); c.fillStyle = '#ece2cc'; c.beginPath(); c.moveTo(2, -40); c.lineTo(22, -6); c.lineTo(2, -6); c.fill(); disc(c, -8, -6, 4, '#ffcf7a'); c.restore(); } }
      c.fillStyle = dawn ? '#5b5560' : '#0e121b'; c.beginPath(); c.moveTo(0, H); c.lineTo(0, 236); c.lineTo(110, 214); c.lineTo(220, 218); c.lineTo(290, H); c.fill(); c.fillStyle = dawn ? '#f3ece0' : '#8d97a5'; c.beginPath(); c.moveTo(136, 216); c.lineTo(146, 106); c.lineTo(174, 106); c.lineTo(184, 216); c.fill(); box(c, 141, 150, 38, 18, dawn ? '#c4473f' : '#6d3238'); box(c, 146, 80, 28, 26, '#ffe9a8'); box(c, 142, 74, 36, 7, '#20242c'); if (!dawn) glow(c, 160, 92, 90, '#ffe9a899');
      if (dawn && t > 6) { disc(c, 214, 196, 7, '#2a2430'); box(c, 208, 202, 12, 18, '#2a2430'); c.strokeStyle = '#2a2430'; c.lineWidth = 3; c.beginPath(); c.moveTo(218, 206); c.lineTo(230, 192 + Math.sin(t * 8) * 6); c.stroke(); }
      if (part === 1) { const r = dice(33); c.globalAlpha = 0.35; for (let q = 0; q < 110; q++) { const y = (r() * 400 + t * 420) % 400 - 40; box(c, (r() * 900 - y * 0.25 + 100) % 860, y, 1.4, 20, '#b9d0e0'); } c.globalAlpha = 1; } }]),
    [5, c => card(c, 'The End')] ] },
};
export const running = film => film.scenes.reduce((a, s) => a + s[0], 0);
export function show(c, film, t) { for (const [seconds, draw] of film.scenes) { if (t < seconds) { c.save(); draw(c, t); const dark = Math.max(0, 1 - Math.min(t, seconds - t) / 0.5); if (dark) { c.globalAlpha = dark; box(c, 0, 0, W, H, '#000'); } c.restore(); return true; } t -= seconds; } box(c, 0, 0, W, H, '#07080b'); return false; }
