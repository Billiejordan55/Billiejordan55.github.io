// How much the graphics card is asked to do, chosen once from the device. Computers always get `full`, which is the picture as designed.
// ratio: sharpest and softest picture, in pixels per screen pixel. slow: seconds per frame that count as falling behind. shadow: size of the shadow pictures, against the full ones.
// every: how many frames share one set of shadows. samples: edge smoothing. folds and discs: how many looks each pixel takes for contact shadows and background blur.
export const LEVELS = {
  full: { ratio: 2, least: 0.75, slow: 1 / 45, fps: 0, shadow: 1, every: 1, samples: 4, folds: 14, discs: 28, contact: true, small: false },
  phone: { ratio: 1.75, least: 1, slow: 1 / 27, fps: 60, shadow: 0.5, every: 2, samples: 4, folds: 8, discs: 12, contact: true, small: true },
  low: { ratio: 1.25, least: 0.9, slow: 1 / 25, fps: 60, shadow: 0.5, every: 3, samples: 2, folds: 6, discs: 8, contact: false, small: true },
};
// A phone or tablet is used by finger only. A laptop with a touch screen still has a pointer that can hover, so it counts as a computer.
export function levelFor({ finger = false, memory, asked } = {}) {
  if (LEVELS[asked]) return asked;
  return !finger ? 'full' : memory && memory < 4 ? 'low' : 'phone';
}
const here = globalThis.matchMedia && globalThis.location;
const name = here ? levelFor({ finger: matchMedia('(hover: none) and (pointer: coarse)').matches, memory: navigator.deviceMemory, asked: new URLSearchParams(location.search).get('level') }) : 'full';
export const LEVEL = { name, ...LEVELS[name] };
// On phones pictures are made smaller before they reach the graphics card, so that the longer side is `most` pixels.
export function shrink(t, most) { const { width: w, height: h } = t.image, k = most / Math.max(w, h); if (k >= 1) return; const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d').drawImage(t.image, 0, 0, c.width, c.height); t.image = c; }
