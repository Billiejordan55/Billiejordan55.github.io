// What only phones need: room for the on-screen keyboard, and a stick to walk with.
const small = matchMedia('(max-width: 640px), (max-width: 860px) and (orientation: portrait), (min-width: 641px) and (max-height: 500px) and (orientation: landscape)');
const finger = matchMedia('(hover: none) and (pointer: coarse)');
const writes = e => !!e?.matches?.('textarea, input:not([type=range], [type=checkbox], [type=button])');

// Some phones shrink the page for the keyboard and some lay it over the page. Either way `--kb` is what it covers, and `typing` makes room by putting the bar away.
export function fitPhone(changed) {
  const root = document.body, view = window.visualViewport; let was = '', tallest = 0, wide = 0;
  const fit = () => {
    if (innerWidth !== wide) { wide = innerWidth; tallest = 0; } tallest = Math.max(tallest, innerHeight);
    const on = small.matches && writes(document.activeElement), zoomed = (view?.scale ?? 1) > 1.05;
    const over = on && view && !zoomed ? Math.max(0, Math.round(innerHeight - view.height - view.offsetTop)) : 0, kb = over > 80 ? over : 0;
    const typing = !!kb || (on && finger.matches && tallest - innerHeight > 120), now = `${kb} ${typing}`; if (now === was) return; was = now;
    root.style.setProperty('--kb', `${kb}px`); root.classList.toggle('typing', typing); changed();
  };
  for (const e of ['resize', 'scroll']) view?.addEventListener(e, fit); addEventListener('resize', fit);
  addEventListener('focusin', fit); addEventListener('focusout', () => setTimeout(fit, 60));
}

// Push it a little to walk, all the way to run. It works beside a second finger that turns the view.
export class Stick {
  constructor(box, steer, used) {
    const knob = box.firstElementChild; let id = null;
    const move = e => {
      const b = box.getBoundingClientRect(), r = b.width / 2, dx = (e.clientX - b.left - r) / r, dy = (e.clientY - b.top - r) / r, far = Math.hypot(dx, dy), k = far > 1 ? 1 / far : 1;
      knob.style.transform = `translate(${dx * k * r * 0.6}px, ${dy * k * r * 0.6}px)`; steer(dx * k, -dy * k);
    };
    const drop = e => { if (e && e.pointerId !== id) return; id = null; knob.style.transform = ''; box.classList.remove('held'); steer(0, 0); };
    box.addEventListener('pointerdown', e => { if (id !== null) return; e.preventDefault(); id = e.pointerId; box.setPointerCapture(id); box.classList.add('held'); move(e); used?.(); });
    box.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) box.addEventListener(n, drop);
    document.addEventListener('visibilitychange', () => { if (document.hidden && id !== null) drop(); });
  }
}
