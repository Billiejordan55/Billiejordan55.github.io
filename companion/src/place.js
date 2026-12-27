// The sums behind her window: its shape, its size and keeping her on a screen. Sizes are in Windows' own scaled pixels.
export const SMALLEST = 340, SHAPE = 0.95; // height, and width for each pixel of it: room for her arms, and her words beside her
const wide = h => Math.max(440, h * SHAPE);
export const tidy = b => ({ x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) });
// First time: standing on the taskbar, toward the right.
export const START = a => { const height = a.height * 0.6, width = wide(height); return { x: a.x + a.width - width * 0.95, y: a.y + a.height - height, width, height }; };
// A new height, with her feet staying where they are.
export function fit(b, height, area) {
  const h = Math.max(SMALLEST, Math.min(area.height, height)), w = wide(h);
  return inside({ x: b.x + b.width / 2 - w / 2, y: b.y + b.height - h, width: w, height: h }, area);
}
// She may stand partly past an edge, but her middle stays on the screen and her head and feet inside it.
export function inside(b, a) {
  const reach = Math.min(b.width * 0.5, b.height * 0.2), mid = Math.max(a.x + reach, Math.min(a.x + a.width - reach, b.x + b.width / 2));
  return { ...b, x: mid - b.width / 2, y: Math.max(a.y - b.height * 0.05, Math.min(a.y + a.height - b.height, b.y)) };
}
