// Plays recorded human motion (motions.json, made by motion/convert.py from the recordings named in CREDITS.txt).
// A name ending in ~ is that recording in a mirror, left for right.
// Several recordings can play at once while one fades into the next; `pose` holds the blended result.
export const plain = name => name.replace('~', '');
export class Clips {
  constructor(file) {
    this.bones = file.bones; this.list = file.clips; this.wide = 3 + 3 * file.bones.length;
    if (typeof file.data === 'string') { const raw = atob(file.data), bytes = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i); this.data = new Int16Array(bytes.buffer); } else this.data = file.data; // unpack.js hands over the numbers themselves
    this.beats = file.beats ?? {}; this.travels = file.travels ?? [];
    this.twin = this.bones.map(b => this.bones.indexOf(b.startsWith('Left') ? b.replace('Left', 'Right') : b.replace('Right', 'Left')));
    this.pose = { hips: [0, 0.923, 0], turns: Object.fromEntries(this.bones.map(b => [b, [0, 0, 0, 1]])) };
    this.playing = []; this.q = new Float64Array(4 * this.bones.length); this.sum = new Float64Array(4 * this.bones.length);
  }
  has(name) { return Object.hasOwn(this.list, plain(name)); }
  seconds(name) { const [, n, rate] = this.list[plain(name)]; return (n - 1) / rate; }
  // A second set of players over the same recordings, for when her arms do something her legs don't.
  again() { const c = Object.assign(Object.create(Clips.prototype), this); c.playing = []; c.q = new Float64Array(this.q.length); c.sum = new Float64Array(this.sum.length); c.pose = structuredClone(this.pose); return c; }

  // Starts a recording and fades the others out over `fade` seconds.
  start(name, { fade = 0.5, from = 0, pace = 1, loop = false } = {}) {
    for (const p of this.playing) { p.end = Math.min(p.end ?? 9, fade); }
    const p = { name, t: from, pace, loop, fade: Math.max(fade, 0.01), age: 0, start: this.playing.length ? 0 : 1, end: null, left: null, last: null };
    this.playing.push(p); return p;
  }
  get current() { return this.playing.at(-1); }

  // One recording at one moment, smoothed through the frames on either side.
  read(name, t, loop) {
    const [first, n, rate] = this.list[plain(name)], x = loop ? ((t * rate) % (n - 1) + n - 1) % (n - 1) : Math.min(Math.max(t * rate, 0), n - 1.0001), i = Math.floor(x), f = x - i, W = this.wide, d = this.data, q = this.q;
    const at = k => (first + (loop ? (k + n - 1) % (n - 1) : Math.min(Math.max(k, 0), n - 1))) * W, A = at(i - 1), B = at(i), C = at(i + 1), D = at(i + 2);
    const a = f * (f * (2 - f) - 1) / 2, b = (f * f * (3 * f - 5) + 2) / 2, c = f * (f * (4 - 3 * f) + 1) / 2, e = f * f * (f - 1) / 2;
    const hips = [0, 1, 2].map(k => (a * d[A + k] + b * d[B + k] + c * d[C + k] + e * d[D + k]) / 8000);
    for (let j = 0, o = 3; j < this.bones.length; j++, o += 3) {
      let X = 0, Y = 0, Z = 0, Q = 0, bx = 0, by = 0, bz = 0, bw = 1;
      for (let s = 0; s < 4; s++) {
        const p = (s === 0 ? B : s === 1 ? A : s === 2 ? C : D) + o, k = s === 0 ? b : s === 1 ? a : s === 2 ? c : e;
        const x = d[p] / 32767, y = d[p + 1] / 32767, z = d[p + 2] / 32767, w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z));
        if (!s) { bx = x; by = y; bz = z; bw = w; }
        const m = x * bx + y * by + z * bz + w * bw < 0 ? -k : k; X += m * x; Y += m * y; Z += m * z; Q += m * w;
      }
      const l = 1 / Math.hypot(X, Y, Z, Q); q[j * 4] = X * l; q[j * 4 + 1] = Y * l; q[j * 4 + 2] = Z * l; q[j * 4 + 3] = Q * l;
    }
    if (name.endsWith('~')) {
      hips[0] *= -1; const was = this.was ??= new Float64Array(q.length); was.set(q);
      this.twin.forEach((o, j) => { q[j * 4] = was[o * 4]; q[j * 4 + 1] = -was[o * 4 + 1]; q[j * 4 + 2] = -was[o * 4 + 2]; q[j * 4 + 3] = was[o * 4 + 3]; });
    }
    return hips;
  }

  // When the beats of a dance fall. A recording that came without them gets an even count.
  beatsOf(name) { return this.beats[plain(name)] ??= Array.from({ length: Math.max(3, Math.floor(this.seconds(name) / 0.8)) }, (_, i) => i * 0.8); }

  // Which beat of a dance falls at this moment of its recording, as a decimal, and how long that beat lasts.
  beatAt(name, t) {
    const B = this.beatsOf(name); let i = 0; while (i < B.length - 2 && B[i + 1] <= t) i++;
    const gap = B[i + 1] - B[i]; return [i + (t - B[i]) / gap, gap];
  }

  // Where a recording that takes her somewhere has taken her so far, or null. Her hips leave this out, so that fading into the next recording doesn't drag her back.
  get path() { const p = this.current; return p && this.travels.includes(plain(p.name)) ? this.gone : null; }

  update(dt) {
    let total = 0; const hips = [0, 0, 0], S = this.sum; S.fill(0);
    for (const p of this.playing) {
      p.t += dt * p.pace; p.age += dt; if (p.end !== null) { p.left ??= p.end; p.left -= dt; }
    }
    this.playing = this.playing.filter(p => p.left === null || p.left > 0);
    // The newest recording takes its full share and the ones before it split the rest.
    let rest = 1; const share = new Map(); for (const p of [...this.playing].reverse()) { const w = p.end === null ? Math.max(p.start, Math.min(1, p.age / p.fade)) : 1, k = p.end === null ? w * w * (3 - 2 * w) : 1; share.set(p, rest * k); rest *= 1 - k; }
    for (const p of this.playing) {
      const w = share.get(p); if (w < 1e-4 && p !== this.current) continue; total += w;
      const h = this.read(p.name, p.t, p.loop), q = this.q; if (this.travels.includes(plain(p.name))) { if (p === this.current) this.gone = [h[0], h[2]]; h[0] = h[2] = 0; } for (let k = 0; k < 3; k++) hips[k] += h[k] * w;
      const near = p.last ?? Float64Array.from(this.bones.flatMap(b => this.pose.turns[b]));
      // A turn and its negative are the same turn. Each recording sticks to one of the two, or a joint could flip half way through a fade.
      for (let j = 0; j < q.length; j += 4) if (near[j] * q[j] + near[j + 1] * q[j + 1] + near[j + 2] * q[j + 2] + near[j + 3] * q[j + 3] < 0) for (let k = 0; k < 4; k++) q[j + k] *= -1;
      p.last = Float64Array.from(q);
      for (let j = 0; j < q.length; j += 4) { const m = w; S[j] += q[j] * m; S[j + 1] += q[j + 1] * m; S[j + 2] += q[j + 2] * m; S[j + 3] += q[j + 3] * m; }
    }
    if (!total) return;
    for (let k = 0; k < 3; k++) this.pose.hips[k] = hips[k] / total;
    this.bones.forEach((b, i) => { const j = i * 4, l = 1 / (Math.hypot(S[j], S[j + 1], S[j + 2], S[j + 3]) || 1), t = this.pose.turns[b]; for (let k = 0; k < 4; k++) t[k] = S[j + k] * l; });
  }
}
