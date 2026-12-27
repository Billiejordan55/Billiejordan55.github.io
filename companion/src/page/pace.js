// Decides which screen refreshes get a new picture, so she costs little while nothing is happening.
export class Pace {
  constructor({ rest = 30, linger = 3000 } = {}) { this.rest = rest; this.linger = linger; this.last = null; this.until = 0; this.full = false; }
  // Seconds to move her on by, or 0 to skip this refresh.
  step(now, busy) {
    if (this.last === null) { this.last = now; this.until = now + this.linger; return 0; }
    if (busy) this.until = now + this.linger; const full = busy || now < this.until, gap = now - this.last;
    if (gap < 1000 / (full ? 60 : this.rest) - 4) return 0; // a fast screen needs no more than 60 a second
    this.full = full; this.last = now; return Math.min(gap, 100) / 1000;
  }
}
