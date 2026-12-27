// Passes the microphone's sound on in tenths of a second.
registerProcessor('tap', class extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1600); this.n = 0; }
  process([input]) {
    const x = input[0]; if (!x) return true;
    for (const v of x) { this.buf[this.n++] = v; if (this.n === this.buf.length) { this.port.postMessage(this.buf); this.buf = new Float32Array(1600); this.n = 0; } }
    return true;
  }
});
