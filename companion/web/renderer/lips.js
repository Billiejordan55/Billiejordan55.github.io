// Puts a mouth position from lipsync.js, given in millimetres, onto a face. How far each of the face's shapes moves the
// lips is measured from the model itself when it loads, so a reshaped face, or another one with ARKit shape names, needs no
// new numbers. To use other names, pass `names` as { ourName: theirName }.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const both = n => [`${n}Left`, `${n}Right`];

export class Lips {
  constructor(meshes, { names = {}, gain = () => 1 } = {}) {
    this.name = n => names[n] ?? n; this.gain = gain; this.shapes = null;
    const mesh = meshes.find(m => m.morphTargetDictionary[this.name('mouthClose')] !== undefined && m.morphTargetDictionary[this.name('jawOpen')] !== undefined);
    if (mesh) this.measure(mesh);
  }
  measure(mesh) {
    const g = mesh.geometry, P = g.attributes.position, M = g.morphAttributes.position, D = mesh.morphTargetDictionary, rel = g.morphTargetsRelative;
    const d = (n, i, k) => { const a = M[D[n]]; return (a[`get${k}`](i) - (rel ? 0 : P[`get${k}`](i))) * 1000; };
    const close = this.name('mouthClose'), jaw = this.name('jawOpen'); let top = 0, up = 0;
    for (let i = 0; i < P.count; i++) { top = Math.max(top, d(close, i, 'Y')); up = Math.min(up, d(close, i, 'Y')); }
    // The middle of each lip where they meet: the lowest point that closing brings down, and the highest that it lifts.
    let upper = -1, lower = -1, corner = -1, chin = 0;
    for (let i = 0; i < P.count; i++) {
      const y = d(close, i, 'Y'); chin = Math.min(chin, d(jaw, i, 'Y'));
      if (Math.abs(P.getX(i)) < 0.004) { if (y < up * 0.8 && (upper < 0 || P.getY(i) < P.getY(upper))) upper = i; if (y > top * 0.8 && (lower < 0 || P.getY(i) > P.getY(lower))) lower = i; }
    }
    if (upper < 0 || lower < 0) return;
    // The same at a few places toward the corners, because a smile can part the lips there while the middle still touches.
    this.beside = [];
    for (const x of [-0.014, -0.008, 0.008, 0.014]) {
      let u = -1, l = -1;
      for (let i = 0; i < P.count; i++) if (Math.abs(P.getX(i) - x) < 0.0025) { const y = d(close, i, 'Y'); if (y < up * 0.45 && (u < 0 || P.getY(i) < P.getY(u))) u = i; if (y > top * 0.45 && (l < 0 || P.getY(i) > P.getY(l))) l = i; }
      if (u >= 0 && l >= 0) this.beside.push({ rest: (P.getY(u) - P.getY(l)) * 1000, by: Object.fromEntries(Object.keys(D).map(n => [n, d(n, u, 'Y') - d(n, l, 'Y')]).filter(e => Math.abs(e[1]) > 0.05)) });
    }
    const line = (P.getY(upper) + P.getY(lower)) / 2, stretch = this.name('mouthStretchLeft');
    if (D[stretch] !== undefined) for (let i = 0; i < P.count; i++) if (Math.abs(P.getY(i) - line) < 0.004 && (corner < 0 || Math.abs(d(stretch, i, 'X')) > Math.abs(d(stretch, corner, 'X')))) corner = i;
    const side = corner < 0 ? 0 : Math.sign(P.getX(corner));
    this.rest = (P.getY(upper) - P.getY(lower)) * 1000; this.chin = -chin || 1; this.shapes = {};
    for (const n in D) {
      const s = { gap: d(n, upper, 'Y') - d(n, lower, 'Y'), wide: corner < 0 ? 0 : d(n, corner, 'X') * side, out: (d(n, upper, 'Z') + d(n, lower, 'Z')) / 2 };
      if (Object.values(s).some(x => Math.abs(x) > 0.05)) this.shapes[n] = s;
    }
  }
  // Adds the mouth to `out` (weights by shape name). `much` fades speech in and out.
  apply(out, mouth, much = 1) {
    if (!this.shapes) return;
    const S = this.shapes, put = (n, w) => { n = this.name(n); if (w > 0 && S[n]) out[n] = (out[n] ?? 0) + w * much / this.gain(n); };
    const now = k => { let v = k === 'gap' ? this.rest : 0; for (const n in S) if (out[n] && S[n][k]) v += S[n][k] * clamp(out[n], -1, 1) * this.gain(n); return v; };
    const size = (n, k) => S[this.name(n)]?.[k] ?? 0;
    out.jawOpen = (out.jawOpen ?? 0) + mouth.jaw * much / this.chin;
    if (mouth.out > 0.05) { const f = size('mouthFunnel', 'out'), u = size('viseme_U', 'out'); if (f > 1) put('mouthFunnel', mouth.out * (u > 1 ? 0.6 : 1) / f); if (u > 1) put('viseme_U', mouth.out * (f > 1 ? 0.4 : 1) / u); }
    put('viseme_FF', mouth.tuck * 0.9); put('tongueOut', mouth.tongue * 0.55); put('viseme_TH', Math.max(0, mouth.tongue - 0.5) * 1.1); // past the teeth only for "th"
    // Corners go out for "ee" and in for "oo". Drawing them in is the outward shapes run backwards, which body.js allows for these two.
    const wider = mouth.wide > 0 ? Math.max(0, mouth.wide - now('wide')) : Math.min(0, mouth.wide - Math.min(0, now('wide'))), each = size('mouthStretchLeft', 'wide') + size('mouthDimpleLeft', 'wide');
    if (each > 1 && wider) for (const n of [...both('mouthStretch'), ...both('mouthDimple')]) { const m = this.name(n); if (S[m]) out[m] = clamp((out[m] ?? 0) + clamp(wider / each, -0.8, 0.8) * much / this.gain(n), -0.8, 1); }
    for (const n of both('mouthPress')) put(n, mouth.press * 0.3);
    // Whatever is still missing between the lips comes from lifting the top one and lowering the bottom one; anything extra is closed.
    // Lips are round, so pressed ones have to overlap by a few millimetres before they look sealed.
    const want = mouth.gap * (1 - mouth.press) - 3 * mouth.press, missing = want - now('gap');
    if (missing > 0 && want > 0) {
      const lift = Math.min(0.55, 0.25 + mouth.teeth * 0.6), u = 2 * size('mouthUpperUpLeft', 'gap'), l = 2 * size('mouthLowerDownLeft', 'gap');
      if (u > 1) for (const n of both('mouthUpperUp')) put(n, Math.min(0.7, missing * lift / u)); if (l > 1) for (const [i, n] of both('mouthLowerDown').entries()) put(n, Math.min(0.9, missing * (1 - lift) / l * (i ? 0.94 : 1.06)));
    }
    this.close(out, want, much);
  }
  // Brings the lips to `want` millimetres apart, or less, whatever the jaw and the expression are doing.
  close(out, want, much = 1) {
    if (!this.shapes) return;
    let gap = this.rest; for (const n in this.shapes) if (out[n]) gap += this.shapes[n].gap * clamp(out[n], -1, 1) * this.gain(n);
    const c = this.name('mouthClose'), by = -this.shapes[c]?.gap * this.gain(c); let need = gap > want && by > 1 ? (gap - want) / by : 0;
    if (want < 1) for (const b of this.beside) { let g = b.rest; for (const n in b.by) if (out[n]) g += b.by[n] * clamp(out[n], -1, 1) * this.gain(n); const k = -b.by[c] * this.gain(c); if (g > want && k > 1) need = Math.max(need, (g - want) / k); }
    if (need) out[c] = (out[c] ?? 0) + need * much;
  }
}
