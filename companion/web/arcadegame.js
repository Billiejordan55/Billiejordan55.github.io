// Star Drift with Mira: the user has a go, then she tries to beat it. Who is at the machine, how the user steers, and what she says. The game is in stardrift.js, its picture in renderer/arcades.js.
import { Euler, Plane, Raycaster, Vector2, Vector3 } from 'three';
import { knock } from './knock.js';
import { Drift, Pilot, W } from './stardrift.js';
import { redMachine as M } from './renderer/arcades.js';
import { hideLamp } from './renderer/room.js';

const pick = l => l[Math.floor(Math.random() * l.length)], quietly = p => { p.catch(() => {}); return p; }, spin = a => a * 6.2832;
export const AT_MACHINE = { x: 7.4, z: 3.45, turn: 100 };
const BESIDE = { x: 7.35, z: 4.15, turn: 142 }, STICK = new Vector3(7.8, 1.08, 3.16), BUTTONS = new Vector3(7.8, 1.03, 3.4);
const SOUNDS = { shot: [0.1, 1300, 0.05], hit: [0.35, 520, 0.09], hurt: [0.9, 150, 0.3], wave: [0.5, 900, 0.22] };

export function startDrift(d) {
  const { follow: F, hands: H, you } = d, canvas = d.canvas, was = F.place, tall = F.w < F.h * 0.8, screen = new Vector3(M.x, M.y, M.z);
  const note = Object.assign(document.createElement('p'), { id: 'do-note' }); d.row.before(note);
  const G = d.game = { drift: null, mine: false, keys: new Set(), held: null, games: [0, 0], go: false }; M.best = Number(d.kept.get('drift')) || 1500; // hers, from before
  // Where on the machine's screen the pointer is, from 0 at its left to W. The glass leans back a little.
  const lean = new Euler(-0.245, -Math.PI / 2, 0, 'YXZ'), glass = new Plane().setFromNormalAndCoplanarPoint(new Vector3(0, 0, 1).applyEuler(lean), screen), ray = new Raycaster(), ndc = new Vector2(), hit = new Vector3();
  const under = e => { const r = canvas.getBoundingClientRect(); ray.setFromCamera(ndc.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), d.camera); if (!ray.ray.intersectPlane(glass, hit)) return null; return { x: ((hit.z - M.z) / M.wide + 0.5) * W, on: Math.abs(hit.z - M.z) < M.wide * 0.56 && Math.abs(hit.y - M.y) < M.high * 0.62 }; };
  // On the glass the ship follows the finger, or the mouse without pressing. Anywhere else the camera has it, as always.
  const swallow = e => { e.stopImmediatePropagation(); e.preventDefault(); };
  const down = e => { if (e.target !== canvas || !G.mine || e.button || e.shiftKey || G.held) return; const p = under(e); if (!p?.on) return; swallow(e); d.showMenu(false); G.held = e.pointerId; canvas.setPointerCapture?.(e.pointerId); if (G.drift && !G.go) G.go = true; if (G.drift) G.drift.to = p.x; };
  const move = e => { if (!G.mine || !G.drift || (G.held === null ? e.target !== canvas || e.pointerType !== 'mouse' || e.buttons : G.held !== e.pointerId)) return; const p = under(e); if (G.held !== null) swallow(e); if (p && (p.on || G.held !== null)) G.drift.to = p.x; };
  const up = e => { if (G.held !== e.pointerId) return; G.held = null; swallow(e); };
  const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || !!document.querySelector('dialog[open]'), KEYS = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };
  const key = e => { const way = KEYS[e.code]; if (!way || !G.mine || e.type === 'keydown' && (typing() || e.ctrlKey || e.metaKey || e.altKey)) return; if (e.type === 'keydown') { swallow(e); if (G.drift) G.go = true; G.keys.add(way); } else G.keys.delete(way); };
  const listeners = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['keydown', key], ['keyup', key]]; for (const [n, f] of listeners) addEventListener(n, f, true);

  const view = (at, yaw, pitch, zoom) => { F.peek(() => at.clone(), zoom, pitch); F.goal.yaw = yaw + spin(Math.round((F.goal.yaw - yaw) / 6.2832)); };
  const closeUp = () => { d.sharp = screen; view(screen, -Math.PI / 2, 0.245, tall ? 2.15 : 1.05); }, room = () => { d.sharp = null; view(new Vector3(7.72, 1.32, 3.36), -2.12, 0.17, tall ? 3.3 : 2.1); };
  d.leave = () => { for (const [n, f] of listeners) removeEventListener(n, f, true); note.remove(); M.game = null; M.line = ''; hideLamp(false); F.other = null; if (!you.body) { F.view('half'); const to = d.body.base['body.turn'] * Math.PI / 180; F.goal.yaw = to + spin(Math.round((F.goal.yaw - to) / 6.2832)); } else if (was.chase && was.goal.zoom > 1) F.view('half'); else F.place = was; };
  hideLamp(true); let pilot = null; const left = STICK.clone();
  d.tick = dt => {
    const g = G.drift; if (!g) return; if (G.go) { if (pilot) pilot.play(g, dt); else for (const way of G.keys) g.to = g.x + way * 14; g.update(dt); } if (pilot) left.z = STICK.z + Math.max(-0.02, Math.min(0.02, (g.to - g.x) * 0.002));
    for (const s of g.heard.splice(0)) { const [loud, hz, long] = SOUNDS[s]; knock(loud * (pilot ? 0.4 : 1), hz, long); }
  };
  const fresh = who => { G.drift = M.game = new Drift(); G.mine = who === 'you'; G.go = false; pilot = who === 'you' ? null : new Pilot(0.35 + Math.random() * 0.3); };
  const ended = () => { const { score } = G.drift; G.mine = false; G.held = null; G.keys.clear(); if (score > M.best) { M.best = score; d.kept.set('drift', String(score)); return true; } return false; };
  const say = (mood, move, ...l) => { d.body.mood = mood; if (move && Math.random() < 0.8) d.gesture(move); d.say(l.filter(Boolean).join(' ')); };

  async function yours() {
    closeUp(); H.eyes = screen; fresh('you'); M.line = 'PRESS START'; d.stage = 'at Star Drift on the red arcade machine. It is the user’s turn to play'; d.extra = id => { if (id === 'start') G.go = true; }; d.buttons({ start: 'Start' }); note.textContent = matchMedia('(pointer: coarse)').matches ? 'Slide on the screen to steer. It fires by itself.' : 'Steer with the mouse or the arrow keys. It fires by itself.';
    await d.until(() => G.go, 1e9); M.line = ''; note.textContent = ''; d.extra = null; d.buttons(); let lives = 3; while (!G.drift.over) { await d.until(() => G.drift.over || G.drift.lives < lives, 1e9); if (!G.drift.over && G.drift.lives < lives) { lives = G.drift.lives; d.say(lives === 1 ? pick(['Last ship. Breathe.', 'One left. No pressure.']) : pick(['Ooh. Two left.', 'Watch the diving ones.'])); } } const best = ended(); await d.wait(1); return { score: G.drift.score, best };
  }
  async function hers(target) {
    room(); H.eyes = screen; note.textContent = `${target} to beat.`; await d.stroll(AT_MACHINE); H.leanTo = 9; H.to('left', left, 0.6, 'handle'); H.to('right', BUTTONS, 0.6, 'point'); fresh('her'); d.stage = `playing Star Drift on the red arcade machine, trying to beat the user’s ${target}`; await d.wait(0.7); G.go = true;
    let skip = false, passed = false; d.extra = id => { if (id === 'skip') skip = true; }; d.buttons({ skip: 'Skip to her score' });
    while (!G.drift.over && !skip) { await d.wait(0.1); if (!passed && G.drift.score > target) { passed = true; d.say(pick(['And I’m past you.', 'There goes your score.'])); d.body.mood = 'playful'; } }
    if (skip) for (let n = 0; !G.drift.over && n < 60 * 600; n++) { pilot.play(G.drift, 1 / 60); G.drift.step(); if (n % 400 === 399) await d.wait(0); } G.drift.heard.length = 0; d.extra = null; d.buttons(); const best = ended(); H.free(); H.leanTo = 0; await d.wait(0.7); return { score: G.drift.score, best };
  }

  return (async () => {
    d.say(pick(['Three ships. Get as far as you can, then I’ll beat it.', 'You go first. I’ll be right here, judging.'])); d.bring({ you: [6.2, 3.75, 100] }); let walk = quietly(d.stroll(BESIDE));
    for (;;) {
      const a = await yours(); note.textContent = `You: ${a.score}`; say(a.score > 1500 ? 'smile' : 'playful', a.best ? 'clap' : 'nod', `${a.score}.`, a.best ? 'That’s the best score on the machine!' : a.score < 700 ? pick(['It gets easier. Probably.', 'The ship is the green one.']) : pick(['Not bad at all.', 'Okay, that’s a real score.']), 'My turn.'); await walk; await d.wait(1.8);
      const b = await hers(a.score), won = a.score >= b.score; G.games[won ? 0 : 1]++; note.textContent = `You ${a.score}, ${d.name()} ${b.score}. Rounds: you ${G.games[0]}, ${d.name()} ${G.games[1]}.`; d.stage = `finished a round of Star Drift: the user scored ${a.score}, you scored ${b.score}. Rounds won: the user ${G.games[0]}, you ${G.games[1]}`; H.eyes = 'you';
      if (won) say('embarrassed', pick(['sigh', 'roll_eyes']), `${b.score}.`, pick(['You win that one. The stick was sticky.', 'Ugh. Yours. Again?'])); else say('playful', pick(['cheer', 'flex']), `${b.score}!`, pick(['I win. Want another go?', 'And that’s how it’s done. Again?']));
      await d.choose({ again: 'Play again' }); d.buttons(); H.eyes = null; walk = quietly(d.stroll(BESIDE));
    }
  })();
}
