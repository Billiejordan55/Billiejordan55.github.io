// Short soft knocks made on the spot, for balls, cushions and darts. As loud as the user's own setting for effects.
import { settings } from './settings.js';
let audio = null;
export function knock(hard, hz = 1900, long = 0.05) {
  const loud = settings.level('sound.effects') * Math.min(1, hard); if (loud < 0.01) return;
  try { const c = audio ??= new AudioContext(), o = c.createOscillator(), g = c.createGain(), t = c.currentTime; c.resume(); o.type = 'triangle'; o.frequency.setValueAtTime(hz, t); o.frequency.exponentialRampToValueAtTime(hz * 0.55, t + long); g.gain.setValueAtTime(loud * 0.3, t); g.gain.exponentialRampToValueAtTime(0.0001, t + long); o.connect(g).connect(c.destination); o.start(t); o.stop(t + long + 0.01); } catch { /* no sound here */ }
}
