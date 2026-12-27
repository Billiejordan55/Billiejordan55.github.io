// Darts with Mira in the games room, down from 301: the turns, how the user throws, where she stands and what she says. The scoring is in darts.js, the board and the darts in renderer/dartboard.js.
import { Plane, Raycaster, Vector2, Vector3 } from 'three';
import { knock } from './knock.js';
import { Count, aimed, sway } from './darts.js';
import { BOARD } from './renderer/dartboard.js';
import { hideLamp } from './renderer/room.js';

const pick = l => l[Math.floor(Math.random() * l.length)], quietly = p => { p.catch(() => {}); return p; }, spin = a => a * 6.2832;
export const THROWS_FROM = { x: 5.35, z: 2.38, turn: 0 };
const BESIDE = { x: 6.02, z: 4.12, turn: 208 }; // by the board, while the user throws
const LOUD = { 180: 'One hundred and eighty!' }, WORDS = { bullseye: ['Bullseye.', 'Right in the middle.'], miss: { you: ['That’s the wall.', 'The wall says ow.'], her: ['That one slipped.', 'The wall was in the way.'] } };

export function startDarts(d) {
  const { dartboard: B, follow: F, hands: H, you } = d, canvas = d.canvas, was = F.place, tall = F.w < F.h * 0.8;
  const note = Object.assign(document.createElement('p'), { id: 'do-note' }); d.row.before(note);
  const G = d.game = { count: null, games: [0, 0], aiming: false, at: [0, 0], held: null, since: 0, seed: 0, thrown: null };
  const face = B.at(0, 0), ray = new Raycaster(), ndc = new Vector2(), wall = new Plane(new Vector3(0, 0, 1), -BOARD.z), hit = new Vector3();
  // On a touch screen the mark sits above the finger, so that it can be seen.
  const under = (e, lift = e.pointerType === 'mouse' ? 0 : 64) => { const r = canvas.getBoundingClientRect(); ray.setFromCamera(ndc.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - lift - r.top) / r.height * 2), d.camera); return ray.ray.intersectPlane(wall, hit) ? [BOARD.x - hit.x, hit.y - BOARD.y] : null; };
  const now = () => { const [x, y] = sway(G.held ? d.clock - G.since : 1.2, G.seed + (G.held ? 0 : d.clock * 0.5)); return [G.at[0] + x, G.at[1] + y]; };
  const set = e => { const p = under(e); if (p) G.at = p.map(n => Math.max(-0.3, Math.min(0.3, n))); };
  // Press on or near the board, hold until the mark is steady, let go to throw. Anywhere else the camera has it, as always.
  const swallow = e => { e.stopImmediatePropagation(); e.preventDefault(); };
  const down = e => { if (e.target !== canvas || !G.aiming || e.button || e.shiftKey || G.held) return; const p = under(e, 0); if (!p || Math.hypot(...p) > 0.36) return; swallow(e); d.showMenu(false); G.held = { id: e.pointerId }; G.since = d.clock; G.seed = Math.random() * 99; canvas.setPointerCapture?.(e.pointerId); set(e); };
  const move = e => { if (G.held?.id !== e.pointerId) return; swallow(e); set(e); }, loose = () => { if (G.aiming) G.thrown = now(); G.held = null; };
  const up = e => { if (G.held?.id !== e.pointerId) return; swallow(e); loose(); }, lost = e => { if (G.held?.id === e.pointerId) G.held = null; };
  const listeners = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', lost]]; for (const [n, f] of listeners) addEventListener(n, f, true);

  const view = (at, yaw, pitch, zoom) => { F.peek(() => at.clone(), zoom, pitch); F.goal.yaw = yaw + spin(Math.round((F.goal.yaw - yaw) / 6.2832)); };
  const closeUp = () => { d.sharp = face; view(face.clone().add(new Vector3(tall ? 0 : 0.1, 0, 0)), Math.PI, 0.02, tall ? 1.45 : 1.6); }, room = () => { d.sharp = null; view(new Vector3(5.42, 1.42, tall ? 3.4 : 3.55), tall ? 2.68 : 2.3, 0.16, tall ? 5.8 : 4.2); };
  d.leave = () => { for (const [n, f] of listeners) removeEventListener(n, f, true); note.remove(); B.tidy(); hideLamp(false); F.other = null; if (!you.body) { F.view('half'); const to = d.body.base['body.turn'] * Math.PI / 180; F.goal.yaw = to + spin(Math.round((F.goal.yaw - to) / 6.2832)); } else if (was.chase && was.goal.zoom > 1) F.view('half'); else F.place = was; };
  hideLamp(true); let holding = null; d.tick = () => { B.aim(G.aiming ? now() : null); holding?.(); };

  const state = (turn = []) => { const c = G.count, left = c.left; note.textContent = `Left: you ${left.you}, ${d.name()} ${left.her}${turn.length ? `. This turn: ${turn.map(h => h.points).join(', ')}` : ''}`; d.stage = `playing darts, down from 301 to exactly 0. ${c.turn === 'you' ? 'It is the user’s turn' : 'It is your turn'}. The user has ${left.you} left, you have ${left.her}. Games won so far: the user ${G.games[0]}, you ${G.games[1]}`; };
  const fly = async (dart, from, x, y) => { const to = B.at(x, y), start = from.clone(); for (const t = d.clock; ;) { const k = Math.min(1, (d.clock - t) / 0.3); B.fly(dart, start, to, k); if (k === 1) break; await d.wait(0); } knock(0.8, 260, 0.06); };

  async function yours() {
    const c = G.count, seen = []; closeUp(); state(); H.eyes = 'you'; let r;
    d.extra = id => { if (id === 'throw' && !G.held) loose(); }; d.buttons({ throw: 'Throw' });
    for (let n = 0; n < 3; n++) { G.thrown = null; G.aiming = true; await d.until(() => G.thrown, 1e9); G.aiming = false; if (!n) { B.clear('hers'); B.clear('yours'); } const [x, y] = G.thrown, eye = d.camera; H.eyes = face; await fly(B.yours[n], eye.localToWorld(new Vector3(0.12, -0.14, -0.35)), x, y); r = c.throw(x, y); seen.push(r); state(seen); if (r.over) break; if (r.times === 3 || r.name === 'bullseye' || r.name === 'miss') d.say(r.name === 'miss' ? pick(WORDS.miss.you) : r.name === 'bullseye' ? pick(WORDS.bullseye) : `${r.name[0].toUpperCase()}${r.name.slice(1)}!`, n < 2 && r.name !== 'miss'); await d.wait(0.35); }
    d.extra = null; d.buttons(); return r;
  }
  async function hers() {
    const c = G.count, seen = []; room(); state(); H.eyes = face; await d.stroll(THROWS_FROM); let r;
    for (let n = 0; n < 3; n++) {
      const dart = B.hers[n], palm = new Vector3(), ahead = new Vector3(0, 0.12, 1); if (!n) { B.clear('yours'); B.clear('hers'); } H.to('right', [0.13, 0.17, 0.24], 0.55, 'page'); await d.wait(n ? 0.35 : 0.5);
      holding = () => { dart.visible = true; H.grip('right', palm); B.point(dart, ahead); dart.position.copy(palm).add(new Vector3(0, 0.03, 0.09)); }; await d.wait(0.45 + Math.random() * 0.35); H.to('right', [0.13, 0.2, 0.13], 0.32); await d.wait(0.34); H.to('right', [0.1, 0.13, 0.52], 0.2); await d.wait(0.1); holding = null;
      const [x, y] = aimed(c.left.her); await fly(dart, dart.position, x, y); r = c.throw(x, y); seen.push(r); state(seen); if (r.over) break; if (r.name === 'miss') d.say(pick(WORDS.miss.her)); await d.wait(0.25);
    }
    H.free('right'); return r;
  }
  function remark(r) {
    const mine = r.who === 'her', left = G.count.left[r.who], next = mine ? 'Your turn.' : '', join = (...l) => d.say(l.filter(Boolean).join(' ')), feel = (mood, move) => { d.body.mood = mood; if (move && Math.random() < 0.7) d.gesture(move); };
    if (r.bust) { feel(mine ? 'embarrassed' : 'playful', mine ? 'roll_eyes' : 'giggle'); join('Too many, so that turn doesn’t count.', mine ? 'Ugh.' : 'Still ' + left + ' to go.', next); return; }
    const t = r.total; if (t >= 100) { feel(mine ? 'playful' : 'smile', mine ? 'flex' : 'clap'); join(LOUD[t] ?? `${t}!`, mine ? 'Look at that.' : 'Where did that come from?', next); return; }
    if (t < 20) { feel(mine ? 'embarrassed' : 'playful', mine ? 'sigh' : 'face_smug'); join(`${t}.`, mine ? 'We don’t talk about that one.' : pick(['Warming up?', 'The board’s the round thing.']), next); return; }
    if (left <= 40) { join(`${t}.`, mine ? `I only need ${left}.` : `${left} to go. No pressure.`, next); return; } join(`${t}.`, mine ? pick(['Not bad.', 'I’ll take it.', '']) : pick(['Good.', 'Solid.', 'Okay, my turn.']), next);
  }

  return (async () => {
    let first = 'you'; d.say(pick(['Three darts each, down from 301. You first.', 'First one to get from 301 to nothing. Off you go.'])); note.textContent = 'Hold on the board, let it steady, let go.'; d.bring({ you: [4.75, 2.95, 20] }); closeUp(); let walk = quietly(d.stroll(BESIDE));
    for (;;) {
      const c = G.count = new Count(first); let last; const hint = !G.games[0] && !G.games[1];
      while (!c.winner) {
        d.body.mood = 'warm'; if (c.turn === 'you') { const turn = quietly(yours()); if (hint && c.left.you === 301) note.textContent = 'Hold on the board, let it steady, let go.'; last = await turn; if (!c.winner) { remark(last); await d.wait(1.1); } }
        else { await walk; last = await hers(); if (!c.winner) { remark(last); await d.wait(1.6); walk = quietly(d.stroll(BESIDE)); } }
      }
      const won = c.winner === 'you'; G.games[won ? 0 : 1]++; note.textContent = `Games: you ${G.games[0]}, ${d.name()} ${G.games[1]}.`; d.stage = `between games of darts. Games won so far: the user ${G.games[0]}, you ${G.games[1]}. ${won ? 'The user' : 'You'} won the last one`; H.eyes = 'you'; d.body.mood = won ? 'smile' : 'playful'; d.gesture(won ? 'clap' : 'cheer');
      d.say(won ? pick(['Exactly nothing. You win. Again?', 'And that’s the game. Yours. Again?']) : pick(['Done! That’s me. Again?', 'Zero. I win. Again?'])); await d.choose({ again: 'Play again' }); d.buttons(); first = won ? 'her' : 'you'; B.tidy(); if (first === 'you') { d.say('You first.', false); walk = quietly(d.stroll(BESIDE)); } else walk = Promise.resolve();
    }
  })();
}
