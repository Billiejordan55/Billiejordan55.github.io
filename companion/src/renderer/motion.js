// Small pieces of motion maths used by the body and the hair.

// Follows a goal like a weight on a spring: w is how fast, z how much it settles (1 = no overshoot). Stable at any frame rate.
export class Spring {
  constructor(x = 0) { this.x = x; this.v = 0; }
  to(goal, w, z, dt) { this.v = (this.v + dt * w * w * (goal - this.x)) / (1 + 2 * z * w * dt + w * w * dt * dt); this.x += this.v * dt; return this.x; }
}
// The path from p0 to p1 in T seconds that starts at speed v0, ends at speed v1 and is as smooth as it can be in between. Returns [place, speed].
export function glide(p0, v0, p1, v1, T, t) {
  const s = Math.min(1, t / T), s2 = s * s, s3 = s2 * s, s4 = s3 * s, d = p1 - p0;
  return [p0 + v0 * T * (s - 6 * s3 + 8 * s4 - 3 * s4 * s) + d * (10 * s3 - 15 * s4 + 6 * s4 * s) + v1 * T * (-4 * s3 + 7 * s4 - 3 * s4 * s),
    v0 * (1 - 18 * s2 + 32 * s3 - 15 * s4) + d / T * 30 * (s2 - 2 * s3 + s4) + v1 * (-12 * s2 + 28 * s3 - 15 * s4)];
}
// How fast to pass through a pose on the way to the next: only slows to a stop where the motion turns back or ends.
export const through = (d0, d1) => d0 * d1 <= 0 ? 0 : 2 * d0 * d1 / (d0 + d1);
// A slow wander between about -1 and 1 that never visibly repeats.
export const wander = (t, seed) => (Math.sin(t + seed * 1.7) + 0.6 * Math.sin(t * 1.83 + seed * 4.1) + 0.4 * Math.sin(t * 3.17 + seed * 2.3)) / 1.6;
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const turnBy = a => ((a + 180) % 360 + 360) % 360 - 180; // the shorter way round
