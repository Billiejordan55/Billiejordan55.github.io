// Darts: what a dart scores, the count down from 301, and what Mira aims at. No pictures here; see renderer/dartboard.js and dartsgame.js.
// Metres from the middle of the board, as somebody throwing sees it: x to the right, y up. A board of the usual size.
export const NUMBERS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5]; // clockwise from the top
export const RINGS = { bull: 0.00635, outer: 0.0159, triple: [0.099, 0.107], double: [0.162, 0.17] };
export const START = 301;
export function hit(x, y) {
  const r = Math.hypot(x, y), of = (value, times, name) => ({ value, times, points: value * times, name }); if (r <= RINGS.bull) return of(25, 2, 'bullseye'); if (r <= RINGS.outer) return of(25, 1, '25'); if (r > RINGS.double[1]) return of(0, 0, 'miss');
  const n = NUMBERS[Math.round((Math.atan2(x, y) / (Math.PI / 10) + 20)) % 20], in_ = ([a, b]) => r >= a && r <= b; return in_(RINGS.triple) ? of(n, 3, `triple ${n}`) : in_(RINGS.double) ? of(n, 2, `double ${n}`) : of(n, 1, String(n));
}
// The middle of a bed.
export function bed(value, times = 1) { if (value === 25) return times === 2 ? [0, 0] : [0, 0.011]; const a = NUMBERS.indexOf(value) * Math.PI / 10, r = times === 3 ? 0.103 : times === 2 ? 0.166 : 0.134; return [Math.sin(a) * r, Math.cos(a) * r]; }

const other = who => who === 'you' ? 'her' : 'you';
// Three darts each, down from 301 to exactly nothing. Going below puts the whole turn back.
export class Count {
  constructor(first = 'you') { this.turn = first; this.left = { you: START, her: START }; this.darts = []; this.winner = null; this.was = START; }
  throw(x, y) {
    const who = this.turn, h = hit(x, y), now = this.left[who] - h.points; if (!this.darts.length) this.was = this.left[who]; this.darts.push(h); const out = { ...h, who, bust: now < 0, over: false, total: this.darts.reduce((n, d) => n + d.points, 0) };
    if (now < 0) this.left[who] = this.was; else this.left[who] = now; if (now === 0) this.winner = who;
    if (now <= 0 || this.darts.length === 3) { out.over = true; this.darts = []; if (!this.winner) this.turn = other(who); } return out;
  }
}
// What to aim for with this much left.
export function target(left) {
  if (left > 60) return [20, 3]; if (left <= 20) return [left, 1]; if (left === 25) return [25, 1]; if (left === 50) return [25, 2];
  if (left <= 40) return [left - 20 > 5 ? left - 20 : left - 10, 1]; return [20, 1]; // the wide beds, so that one more finishes it
}
const bell = random => (random() + random() + random() + random() - 2) * 1.73; // near enough a bell curve, one wide
export function aimed(left, wide = 0.021, random = Math.random) { const [x, y] = bed(...target(left)); return [x + bell(random) * wide, y + bell(random) * wide]; }
// How far the user's hand strays after holding still for t seconds: it settles, then tires.
export function sway(t, seed = 0) { const r = 0.008 + 0.034 * Math.exp(-t * 1.7) + 0.009 * Math.max(0, t - 3.5); return [r * (Math.sin(t * 2.3 + seed) * 0.7 + Math.sin(t * 4.1 + seed * 2) * 0.4), r * (Math.cos(t * 1.9 + seed * 3) * 0.7 + Math.sin(t * 3.7 + seed) * 0.4)]; }
