// A game of eight-ball with Mira in the games room: whose turn it is, how the user aims, where she stands, and what she says about it. The rules and the balls are in pool.js, what is seen of them in renderer/pool-table.js.
import { Plane, Raycaster, Vector2, Vector3 } from 'three';
import { settings } from './settings.js';
import { Eight, MOUTHS, R, SIDE, END, STEP, chances, moving, place, rack, sight, step, strike, think, watch } from './pool.js';
import { TABLE } from './renderer/pool-table.js';
import { isFree } from './renderer/floor.js';
import { hideLamp } from './renderer/room.js';

const pick = l => l[Math.floor(Math.random() * l.length)], DEG = 180 / Math.PI, FINE = 0.35 / DEG, MIDDLE = new Vector3(TABLE.x, TABLE.top, TABLE.z);
export const WAITS = { x: 7.56, z: 2.05, turn: 270 }; // where she waits, across the table from the view
const TALL = { x: 6.45, z: 3.6, turn: 180 }; // and in a tall window, where the table is seen from its end

let audio = null;
function knock(hard, hz = 1900, long = 0.05) {
  const loud = settings.level('sound.effects') * Math.min(1, hard); if (loud < 0.01) return;
  try { const c = audio ??= new AudioContext(), o = c.createOscillator(), g = c.createGain(), t = c.currentTime; c.resume(); o.type = 'triangle'; o.frequency.setValueAtTime(hz, t); o.frequency.exponentialRampToValueAtTime(hz * 0.55, t + long); g.gain.setValueAtTime(loud * 0.3, t); g.gain.exponentialRampToValueAtTime(0.0001, t + long); o.connect(g).connect(c.destination); o.start(t); o.stop(t + long + 0.01); } catch { /* no sound here */ }
}
const heard = tell => (what, a, b, hard) => { tell(what, a, b, hard); if (what === 'ball' && hard > 0.05) knock(hard / 3); else if (what === 'rail' && hard > 0.3) knock(hard / 9, 240, 0.07); else if (what === 'pot') knock(0.7, 170, 0.16); };

export function startPool(d) {
  const { poolTable: T, follow: F, hands: H, you } = d, canvas = d.canvas, was = F.place, tall = F.w / F.h < 0.8 || F.tall < F.h * 0.55 && F.w < F.h, spot = tall ? TALL : WAITS;
  // The strength and the state of the game, between the line she says and the buttons.
  const note = Object.assign(document.createElement('p'), { id: 'do-note' }), power = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 100, value: 45 }), bar = Object.assign(document.createElement('label'), { id: 'do-power', hidden: true }); bar.append('Strength', power); d.row.before(note, bar);
  const G = d.game = { score: [0, 0], game: null, angle: 0, aiming: false, holds: true };
  const at = new Vector3(), ray = new Raycaster(), ndc = new Vector2(), flat = new Plane(new Vector3(0, 1, 0), -(TABLE.top + R));
  const under = e => { const r = canvas.getBoundingClientRect(); ray.setFromCamera(ndc.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), d.camera); return ray.ray.intersectPlane(flat, at) ? [at.x - TABLE.x, at.z - TABLE.z] : null; };
  const cue = () => G.game.balls[0], draw = () => { const c = cue(); T.aim(T.mine, c.x, c.z, G.angle, 0.02 + power.value / 100 * 0.2, G.game.balls); T.sight(c, sight(G.game.balls, G.angle)); T.mark(G.game.free ? c : null); };
  // A press on the table aims, or moves the white ball when it is theirs to place. Anywhere else the camera has it, as always.
  let held = null; const swallow = e => { e.stopImmediatePropagation(); e.preventDefault(); };
  const down = e => {
    if (e.target !== canvas || !G.aiming || e.button || e.shiftKey || held) return; const p = under(e); if (!p || Math.abs(p[0]) > TABLE.w || Math.abs(p[1]) > TABLE.l) return; const c = cue(), reach = e.pointerType === 'mouse' ? 0.05 : 0.11;
    swallow(e); d.showMenu(false); held = { id: e.pointerId, moves: G.game.free && Math.hypot(p[0] - c.x, p[1] - c.z) < reach }; canvas.setPointerCapture?.(e.pointerId); if (!held.moves) move(e);
  };
  const move = e => { if (!held || e.pointerId !== held.id) return; swallow(e); const p = G.aiming && under(e), c = cue(); if (!p) return; if (held.moves) [c.x, c.z] = place(G.game.balls, ...p); else if (Math.hypot(p[0] - c.x, p[1] - c.z) > R) G.angle = Math.atan2(p[0] - c.x, p[1] - c.z); draw(); };
  const up = e => { if (held?.id !== e.pointerId) return; held = null; swallow(e); };
  const listeners = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up]]; for (const [n, f] of listeners) addEventListener(n, f, true); power.oninput = () => { if (G.aiming) draw(); };

  // Low enough to see her face across the table.
  d.sharp = MIDDLE; hideLamp(true); const eye = MIDDLE.clone().add(tall ? new Vector3(0, 0.1, 0.22) : new Vector3(0.2, 0.12, 0)); F.peek(() => eye.clone(), tall ? 5.2 : 4.9, tall ? 0.92 : 0.68); const yaw = tall ? Math.PI : -Math.PI / 2; F.goal.yaw = yaw + Math.round((F.goal.yaw - yaw) / 6.2832) * 6.2832;
  d.leave = () => { for (const [n, f] of listeners) removeEventListener(n, f, true); note.remove(); bar.remove(); T.tidy(); T.show(rack()); hideLamp(false); F.other = null; if (!you.body) { F.view('half'); const to = d.body.base['body.turn'] / DEG; F.goal.yaw = to + Math.round((F.goal.yaw - to) / 6.2832) * 6.2832; } else if (was.chase && was.goal.zoom > 1) F.view('half'); else F.place = was; }; // back to her face, to behind them, or to where the view was

  // ---- every frame ----
  let shot = null, rest = 0, hold = null; const grip = new Vector3(), right = new Vector3(), left = new Vector3();
  d.tick = dt => {
    if (shot) { const busy = moving(G.game.balls); for (rest = Math.min(rest + dt, 0.1); rest > STEP; rest -= STEP) step(G.game.balls, shot.tell); T.show(G.game.balls, dt); shot.over = !busy; }
    // Between shots her cue stands beside her, and stays there while she uses her hands for something else.
    if (hold) hold(); else if (G.holds) { if (!d.body.busy && d.body.dChest) H.grip('right', grip); if (grip.lengthSq()) T.stand(T.hers, grip.x, grip.z, you.them.going ? 0.06 : 0); }
  };
  const carry = () => { hold = null; G.holds = true; H.leanTo = 0; H.to('right', [0.2, -0.16, 0.27], 0.7, 'tool'); H.free('left'); };
  // She walks somewhere near the table. Nobody waits for ever if the way is blocked.
  async function stand({ x, z, turn }) {
    const w = you.them, b = d.body; d.spot = null; if (!await d.until(() => !b.busy, 8)) b.interrupt(); let there = false; if (Math.hypot(w.x - x, w.z - z) > 0.12) { w.goTo(x, z, { then: () => { there = true; } }); await d.until(() => there || !w.going, 25); }
    w.halt(); const now = b.base['body.turn'], near = now + ((turn - now + 180) % 360 + 360) % 360 - 180; d.spot = { x: w.x, z: w.z, turn: near }; w.face = near; await d.until(() => Math.abs(near - b.base['body.turn']) < 7, 3);
  }
  const quietly = p => { p.catch(() => {}); return p; };
  // Where to stand for a shot: behind the white ball, or beside the table when that is in the way.
  function stance(c, angle) {
    const dx = Math.sin(angle), dz = Math.cos(angle), X = TABLE.x + c.x, Z = TABLE.z + c.z, side = [dz * 0.13, -dx * 0.13], turn = angle * DEG;
    for (let t = 0.5; t < 1.3; t += 0.05) { const x = X - dx * t + side[0], z = Z - dz * t + side[1]; if (isFree(x, z, 0.24)) return { x, z, turn }; }
    let best = null, near = 9; const px = X - dx * 1.05, pz = Z - dz * 1.05; for (let r = 0.05; r < 1.6 && !best; r += 0.05) for (let k = 0; k < 24; k++) { const x = px + Math.sin(k * 0.2618) * r, z = pz + Math.cos(k * 0.2618) * r; if (!isFree(x, z, 0.24)) continue; const far = Math.hypot(x - X, z - Z); if (far < near) { near = far; best = { x, z }; } }
    best ??= spot; const to = Math.atan2(X - dx * 0.4 - best.x, Z - dz * 0.4 - best.z) * DEG, off = ((turn - to + 180) % 360 + 360) % 360 - 180; return { ...best, turn: to + Math.max(-35, Math.min(35, off)) };
  }
  async function roll(angle, strength) { const w = watch(); strike(G.game.balls, angle, strength); knock(0.3 + strength * 0.4, 700, 0.05); rest = 0; shot = { tell: heard(w.tell), over: false }; await d.until(() => shot.over, 40); for (const b of G.game.balls) b.vx = b.vz = b.rx = b.rz = 0; shot = null; return w; }
  const state = () => {
    const g = G.game, side = who => g.groups ? `${who === 'you' ? 'You' : 'Mira'}: ${g.groups[who]}, ${g.left(who) || 'only the 8'} left` : null; note.textContent = g.groups ? `${side('you')}. ${side('her')}.` : g.opening ? '' : 'Pot any ball to choose solids or stripes.';
    d.stage = `playing eight-ball pool. ${g.turn === 'you' ? 'It is the user’s turn' : 'It is your turn'}. ${g.groups ? `The user is on ${g.groups.you} with ${g.left('you')} left; you are on ${g.groups.her} with ${g.left('her')} left (after those, the 8)` : 'Nobody has solids or stripes yet'}. Games won so far: the user ${G.score[0]}, you ${G.score[1]}`;
  };
  const feel = (mood, move) => { d.body.mood = mood; if (move && Math.random() < 0.7) d.gesture(move); };

  async function yours() {
    const g = G.game; state(); H.eyes = null; bar.hidden = false; const best = chances(g)[0]; G.angle = g.opening ? 0 : best?.angle ?? G.angle; G.aiming = true; if (g.opening) power.value = 92; draw(); // starts near something sensible, never on the perfect line
    if (best && !g.opening) { G.angle += (Math.random() < 0.5 ? -1 : 1) * (2 + Math.random() * 4) / DEG; draw(); }
    let go = false; d.extra = id => { if (id === 'shoot') go = true; else { G.angle += id === 'left' ? FINE : -FINE; draw(); } }; d.buttons({ shoot: g.opening ? 'Break' : 'Shoot', left: '◂', right: '▸' }); for (const [id, label] of [['left', 'Aim a little to the left'], ['right', 'Aim a little to the right']]) d.row.querySelector(`[data-act=${id}]`).setAttribute('aria-label', label);
    await d.until(() => go, 1e9); d.extra = null; G.aiming = false; held = null; bar.hidden = true; d.buttons(); T.sight(null); T.mark(null); const c = cue(), strength = power.value / 100, pull = 0.02 + strength * 0.2; const before = g.legal().map(b => b.n); g.free = false;
    await d.tween(0.16, k => T.aim(T.mine, c.x, c.z, G.angle, pull + 0.05 * k, g.balls)); const from = [c.x, c.z], around = g.balls.map(b => ({ ...b })); await d.tween(0.1, k => T.aim(T.mine, ...from, G.angle, (pull + 0.05) * (1 - k), around)); const rolling = quietly(roll(G.angle, strength)); H.eyes = MIDDLE; await d.wait(0.35); T.mine.visible = false; const saw = await rolling; if (g.opening) power.value = 45; return g.judge(saw, before);
  }
  async function hers() {
    const g = G.game, c = cue(), b = d.body, before = g.legal().map(b => b.n); state(); H.eyes = MIDDLE;
    if (g.free) { // the white ball is hers to place: behind the easiest pot she can see
      let best = null; const now = [c.x, c.z]; for (const o of g.legal()) for (const [px, pz] of MOUTHS) { const far = Math.hypot(px - o.x, pz - o.z), x = o.x - (px - o.x) / far * 0.32, z = o.z - (pz - o.z) / far * 0.32; if (Math.abs(x) > SIDE - 0.06 || Math.abs(z) > END - 0.06) continue; [c.x, c.z] = place(g.balls, x, z); const worth = chances(g)[0]?.worth ?? 0; if (!best || worth > best.worth) best = { worth, x: c.x, z: c.z }; }
      [c.x, c.z] = now; if (best) { await d.wait(0.5); await d.tween(0.7, k => { c.x = now[0] + (best.x - now[0]) * k; c.z = now[1] + (best.z - now[1]) * k; T.show(g.balls); }); } g.free = false;
    }
    let plan; for (const it = think(g, 0.62); ;) { const r = it.next(); if (r.done) { plan = r.value; break; } await d.wait(0); }
    await stand(stance(c, plan.angle)); const spine = b.pos('Spine2'), dx = Math.sin(plan.angle), dz = Math.cos(plan.angle), along = (TABLE.x + c.x - spine.x) * dx + (TABLE.z + c.z - spine.z) * dz; let back = 0.05; const around = g.balls.map(b => ({ ...b })); // how far her chest is behind the ball
    const grips = Math.min(1.33, Math.max(0.55, along + 0.02)), rests = Math.max(0.2, along - 0.62); hold = () => { T.aim(T.hers, c.x, c.z, plan.angle, back, around); T.along(T.hers, grips - back, right); T.along(T.hers, rests - back, left); right.y += 0.01; left.y -= 0.02; };
    H.eyes = MIDDLE.clone().add(new Vector3(c.x, 0, c.z)); H.leanTo = Math.min(46, 24 + Math.max(0, along - 0.6) * 40); H.to('right', right, 0.7, 'handle'); H.to('left', left, 0.7, 'paper'); await d.wait(1);
    for (let n = 0; n < 2; n++) { await d.tween(0.32, k => { back = 0.05 + 0.09 * k; }); await d.tween(0.32, k => { back = 0.14 - 0.11 * k; }); } const pull = 0.08 + plan.power * 0.16; await d.tween(0.42, k => { back = 0.03 + (pull - 0.03) * k; }); await d.wait(0.12); await d.tween(0.1, k => { back = pull * (1 - k); });
    const from = [c.x, c.z]; hold = () => { T.aim(T.hers, ...from, plan.angle, 0.004, around); T.along(T.hers, grips, right); T.along(T.hers, rests, left); }; const rolling = quietly(roll(plan.angle, plan.power)); H.eyes = MIDDLE; await d.wait(0.7); carry(); return { ...g.judge(await rolling, before), sure: plan.sure };
  }
  // What she has to say about a shot. Not every one is worth a word.
  function remark(r) {
    const mine = r.who === 'her', n = r.potted.filter(n => n !== 8).length, took = r.took && (mine ? `I’m on ${r.took}, then.` : `You’re on ${r.took}.`), next = r.again ? (mine ? null : 'Go again.') : mine ? 'Your turn.' : null, join = (...l) => d.say(l.filter(Boolean).join(' '));
    if (r.foul) { feel(mine ? 'embarrassed' : 'playful', mine ? 'shrug' : 'giggle'); const why = r.scratch ? 'The white went in.' : r.first === null ? (mine ? 'I hit nothing at all.' : 'You didn’t touch a thing.') : mine ? 'Wrong ball. Mine to regret.' : 'That was the wrong ball.'; join(why, mine ? 'Put it wherever you like.' : pick(['I’ll take that.', 'Thank you very much.'])); return; }
    if (took) { feel('smile', mine ? 'face_smug' : 'nod'); join(mine ? 'And in.' : pick(['Nice one.', 'Clean.']), took, next); return; }
    if (r.again) { feel(mine ? 'playful' : 'smile', mine ? pick(['face_smug', 'flex']) : pick(['clap', 'nod', 'gasp'])); join(mine ? pick(['And in.', 'Did you see that?', 'One more.', 'I meant that.']) : n > 1 ? 'Two at once? Show-off.' : pick(['Nice shot.', 'Oh, that was good.', 'Okay. Okay.', 'Hm. Lucky.']), next); return; }
    if (n) { join(mine ? 'That one was yours. You’re welcome.' : 'That was one of mine. Thanks.', next); return; }
    join(mine ? r.sure ? pick(['No! That was in.', 'So close.', 'The table’s crooked.']) : pick(['Nothing on. I’ll leave you that.', 'Tricky. Let’s see you do better.']) : pick(['Close.', 'Unlucky.', 'My turn.', 'Let me show you.']), next); if (mine && r.sure) feel('embarrassed', 'sigh');
  }

  return (async () => {
    let first = 'you'; d.say(pick(['Rack them up. You break.', 'Eight-ball. I should warn you, I’m competitive.', 'You break. Try to look cool doing it.'])); d.bring({ you: tall ? [5.36, 1.25, 90] : [6.2, 0.46, 0] }); let walk = quietly(stand(spot)); carry();
    for (;;) {
      const g = G.game = new Eight(first); T.show(g.balls); d.body.mood = 'warm'; if (G.score[0] + G.score[1] && first === 'you') d.say('You break.', false);
      let last = null; while (!g.winner) {
        if (g.turn === 'you') { const r = last = await yours(); if (!g.winner) { remark(r); await d.wait(g.turn === 'her' ? 0.8 : 0.4); } }
        else { await walk; const r = last = await hers(); if (!g.winner) { remark(r); if (g.turn === 'you') walk = quietly(stand(spot)); else await d.wait(1.1); } } T.show(g.balls); d.body.mood = 'warm';
      }
      const won = g.winner === 'you'; G.score[won ? 0 : 1]++; G.game.turn = null; note.textContent = `Games: you ${G.score[0]}, Mira ${G.score[1]}.`; d.stage = `between games of pool. Games won so far: the user ${G.score[0]}, you ${G.score[1]}. ${won ? 'The user' : 'You'} won the last one`; H.eyes = 'you';
      feel(won ? 'smile' : 'playful', won ? 'clap' : 'cheer'); const early = last.who !== g.winner; d.say(won ? early ? 'Oh no, the black. That one’s yours. Again?' : pick(['You win. That was a proper finish. Again?', 'Beaten at my own table. Again?']) : early ? 'The black, like that? Then it’s my game. Again?' : pick(['And that’s the game. Again?', 'I win. Again?']));
      walk = quietly(stand(spot)); await d.choose({ again: 'Play again' }); d.buttons(); first = won ? 'her' : 'you';
    }
  })();
}
