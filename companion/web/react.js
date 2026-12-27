import { Vector3 } from 'three';
import { Reach, FLOORS } from './renderer/reach.js';
import { SEATS } from './renderer/floor.js';
import { place } from './renderer/places.js';
import { PEOPLE } from './touchables.js';
import { ACTIVITIES } from './activities.js';

// What Mira does when something is clicked: she looks, moves, and says something about it. What can be clicked is in touchables.js, and how it is found in renderer/reach.js.
// The rest of the page: speak(text) says a line aloud if her voice is on; write(text) puts it in the chat; think(what, where) resolves to a line of her own or null; quiet() is true while she shouldn't talk.
const RAD = Math.PI / 180, turnBy = d => ((d + 180) % 360 + 360) % 360 - 180, GAP = 2.2, THINK = 9, WAIT = 4000;
const SITTING = /^(face_|look_|nod|shrug|giggle|laugh$|think|tilt_head|wave_small|raise_eyebrow|open_hands|hand_on_heart|hands_together|thumbs_up|clap|gasp|shake_head|point_at_viewer|tuck_hair|invite|beckon)/;
const RUBY = ['praise', 'praise', 'paw', 'spin', 'bow', 'shake'];
export class React {
  constructor(app) {
    Object.assign(this, app); this.last = new Map(); this.look = null; this.t = 0; this.said = -9; this.thought = -99; this.turnTo = null; this.taps = []; this.run = 0;
    this.reach = new Reach({ ...app, people: () => { const { you, body, dog } = this, l = []; if (body) l.push({ item: PEOPLE.mira, body }); if (dog()) l.push({ item: PEOPLE.ruby, dog: dog() }); if (you.body && you.group.visible) l.push({ item: PEOPLE.you, body: you.body, wide: 0.14 }); l.push(...this.more?.() ?? []); return l; } });
    this.tip = document.getElementById('do-tip'); this.listen();
  }
  listen() {
    const c = this.canvas; let from = null, wait = 0; const off = () => { this.tip.hidden = true; this.reach.show(null); };
    c.addEventListener('pointerdown', e => { off(); from = e.button === 0 && e.isPrimary && !e.shiftKey ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null; });
    c.addEventListener('pointerup', e => { if (from && !this.you.body && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 6 && e.timeStamp - from.t < 400) this.click(e); from = null; }); // with a body, renderer/you.js asks first
    c.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || e.buttons || this.doing.game || performance.now() - wait < 80) return; const hit = this.under(e); wait = performance.now(); this.point(hit, e); });
    c.addEventListener('pointerleave', off);
  }
  under(e) { return this.ready() ? this.reach.pick(e) : null; }
  // The mouse is over something: it glows, and says so in words only when a click starts something.
  point(hit, e) {
    const i = hit?.item, t = this.tip, says = i?.record ? this.music()?.playing ? 'Stop the music' : 'Play music' : i?.start && i.start !== this.doing.on ? ACTIVITIES[i.start].name : i?.sit && this.you.body && !this.sitting(i) ? 'Sit' : i?.tip ?? '';
    this.reach.show(hit && !i.person && !i.plain ? hit : null); this.canvas.style.cursor = i && !i.plain ? 'pointer' : 'grab'; t.hidden = !says; if (says) { t.textContent = says; t.style.left = `${Math.min(e.clientX + 14, innerWidth - 170)}px`; t.style.top = `${e.clientY + 16}px`; }
  }
  sitting(i) { return i.sit.includes(this.you.seated?.id); }
  // Returns true when the click was on something, and false when it should be a walk.
  click(e) {
    if (!this.ready()) return false; const hit = this.reach.pick(e), { you, body } = this; this.tip.hidden = true;
    if (!hit) { if (!you.body && body) this.react(FLOORS[place.id], body.pos('Hips').setY(body.level ?? 0)); return false; }
    const i = hit.item; if (e.pointerType !== 'mouse' && !i.person && !i.plain) this.reach.show(hit, 0.7);
    if (i.act) { i.act(); return true; }
    if (i.person) { this.person(i); return true; }
    if (i.record) { this.music()?.toggle(); this.notice(hit.at); return true; }
    if (i.start) { if (i.start !== this.doing.on) { this.doing.start(i.start); return true; } this.notice(hit.at); return true; }
    if (i.flicker) this.flicker(i.id);
    // They walk to the blanket or take the seat, and she has something to say about it.
    const seat = i.sit && you.body && !this.doing.on && !this.sitting(i) ? SEATS.filter(s => i.sit.includes(s.id) && you.free(s) && !you.byHer(s)).sort((a, b) => Math.hypot(a.x - hit.at.x, a.z - hit.at.z) - Math.hypot(b.x - hit.at.x, b.z - hit.at.z))[0] : null;
    if (seat) { if (you.seated) you.standUp(); you.sit(seat); } else if (i.floor && you.body && hit.floor) you.walk(hit.floor.x, hit.floor.z); else this.face(hit.at);
    this.react(i, hit.at); return true;
  }
  // The user's own character turns to what they pointed at.
  face(at) { const { you } = this, s = you.spot; if (s && !you.seated && !you.walker.going && you.walker.up && !(you.camera3.within > 0.5) && !this.doing.on) you.walker.face = Math.atan2(at.x - s.x, at.z - s.z) / RAD; }
  person(i) {
    const { you, body } = this, s = you.spot;
    if (i.id === 'you') { you.emote('wave'); this.react(i); return; }
    const at = i.id === 'ruby' ? this.dog() : you.them, d = s ? Math.hypot(s.x - at.x, s.z - at.z) : 0, near = i.id === 'ruby' ? 0.85 : 0.95, turn = () => { const s = you.spot; if (s && !you.seated) you.walker.face = Math.atan2(at.x - s.x, at.z - s.z) / RAD; };
    const go = i.id === 'ruby' ? () => { turn(); this.fuss(RUBY[this.pets = ((this.pets ?? -1) + 1) % RUBY.length]); this.react(i, this.dog().headAt()); } : () => { turn(); this.poke(i); };
    if (s && d > near + 0.35 && !this.doing.on && !you.seated) { if (i.id === 'mira' && !body.busy) this.gesture('wave_small'); you.walk(at.x + (s.x - at.x) / d * near, at.z + (s.z - at.z) / d * near, go); } else go();
  }
  // Clicked over and over, she stops being polite about it.
  poke(i) { this.taps = [...this.taps.filter(t => this.t - t < 7), this.t]; const much = this.taps.length >= 4; if (much) this.taps = []; this.react(much ? { ...i, id: 'mira-again', what: 'you, over and over, to tease you', moves: i.enoughMoves, lines: i.enough } : i); }
  notice(at) { this.look = at ? { at: at.clone?.() ?? new Vector3(at.x, at.y, at.z), until: this.t + 2.6 } : null; }
  pick(i, what) { const list = i[what]; if (!list?.length) return null; const k = `${i.id}.${what}`, was = this.last.get(k) ?? Math.floor(Math.random() * list.length), n = (was + 1) % list.length; this.last.set(k, n); return list[n]; }
  gesture(name) { const { body, you } = this; if (!name || body.busy || you.them.going) return false; if ((body.acting?.posture ?? 'stand') !== 'stand' && !SITTING.test(name)) name = 'nod'; this.perform(name); return true; }
  react(i, at = null) {
    const { body, you, doing } = this; if (!body) return; this.notice(at);
    if (!doing.on) {
      if (i.join) { if ((body.acting?.posture ?? 'stand') === 'stand') { if (!you.them.going && !body.busy) this.perform('sit'); } else this.gesture('nod'); }
      else this.gesture(this.pick(i, 'moves'));
      // Turns round when it is behind her. Without the user there to turn back to, she turns back by herself.
      const w = you.them; if (at && w.up && !w.going && !i.join) { const to = Math.atan2(at.x - w.x, at.z - w.z) / RAD; if (Math.abs(turnBy(to - w.turn)) > 65) { if (!you.spot) this.turnBack ??= w.turn; this.turnTo = to; } }
    }
    this.speakOf(i);
  }
  async speakOf(i) {
    if (this.quiet() || this.t - this.said < GAP) return; this.said = this.t; const run = ++this.run, own = this.english() ? this.pick(i, 'lines') : null; let line = null;
    // Her own words now and then, so clicking about doesn't use up their messages.
    if (this.t - this.thought > THINK) { this.thought = this.t; line = await Promise.race([this.think(i.what, place.id).catch(() => null), new Promise(r => setTimeout(r, WAIT, null))]); if (run !== this.run || this.quiet()) return; }
    line ??= own; if (!line) return; this.said = this.t; this.noted(i.what, line); this.write(line); this.speak(line);
  }
  flicker(id) { if (this.blink) return; const p = this.reach.here.parts.find(p => p.item?.id === id && p.mesh.geometry.attributes.color); this.blink = p ? { p, t: 0 } : null; }

  // Each frame, after the rest has decided where she looks and before her body moves.
  before(dt) {
    if (this.doing.game !== this.playing) { this.playing = this.doing.game; this.tip.hidden = true; this.reach.show(null); } // in a game the mouse is for aiming, so nothing glows under it
    this.t += dt; const w = this.you.them;
    if (this.turnTo !== null) { if (w && w.up && !w.going && !this.doing.on) w.face = this.turnTo; this.turnTo = null; }
    if (this.look) { if (this.t < this.look.until) this.body.viewer = this.look.at; else this.look = null; }
    else if (this.turnBack != null && !this.body.busy) { if (!this.you.spot && w.up && !w.going && !this.doing.on) w.face = this.turnBack; this.turnBack = null; }
  }
  after(dt) {
    this.reach.update(dt); const b = this.blink; if (!b) return; b.t += dt; const c = b.p.mesh.geometry.attributes.color, on = b.t > 0.9 ? 1 : [0.15, 1, 0.3, 0.9, 0.1, 0.1, 1, 0.4, 1][Math.floor(b.t * 10)] ?? 1;
    b.was ??= new Map([...new Set(b.p.index)].map(i => [i, [c.getX(i), c.getY(i), c.getZ(i)]])); for (const [i, v] of b.was) c.setXYZ(i, v[0] * on, v[1] * on, v[2] * on); c.needsUpdate = true; if (on === 1 && b.t > 0.9) this.blink = null;
  }
}
