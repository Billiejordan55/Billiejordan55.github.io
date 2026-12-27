// The adventure world's own rules: horses, quests and the tavern, and how the rest of the page hears about them. Loaded with the page, but quiet until the two of them are there.
import { Riding } from './riding.js';
import { Quests, QuestThings } from './quests.js';
import { place, onPlace } from './renderer/places.js';
import { groundAt } from './renderer/floor.js';
import { whereabouts, inTavern } from './renderer/land.js';
import { teachRun } from './renderer/you.js';

export const TALES = [
  ['They say the griffin on the sign was real once. It slept on this roof every winter, and nobody dared to light the fire until it woke.', 'One year the snow came early, and the landlady lit it anyway. The griffin only sighed, moved over to the chimney, and stayed till spring.', 'So that’s why it’s called drowsy. And why the best table is always the one by the fire.'],
  ['The old watchtower had one keeper. Every night he lit his lantern, so travellers in the hills could find the road.', 'One night of fog he kept it burning until the oil ran out, then the furniture, then the door.', 'In the morning nineteen people walked into this room, cold and alive. The tower never got a new door.'],
  ['There’s a stone by the north road that hums when it rains. My grandmother swore it was counting.', 'She sat with it a whole wet autumn to hear what it was counting to.', 'She never told me the number. She only said, “Not yet, love.” I think about that more than I should.'],
];
export const RUMOURS = ['Someone saw lights moving in the south woods, near the old shrine. Pale ones, close to the ground.', 'Old Wren hasn’t spoken to anyone in the village since spring. He does like letters, though.', 'Marta keeps looking up at the watchtower. She lost something there, if you ask me.', 'If you ride east past the paddock, the hill is the best view for miles.', 'The stones up north were there before the road. Horses don’t mind them. Dogs do.'];

const HEARTHSIDE = [-4.75, -18.95]; // a warm bit of floor, out of the way of the settle
export class Adventure {
  // did(what, id): something worth a reward happened. say(line): she says it aloud and it stands in the chat. note(text): a plain line in the chat.
  constructor({ you, body, follow, film, scene, dog, wallet, say, aside, note, did, name, changed = () => {} }) {
    Object.assign(this, { you, body, follow, film, scene, dog, wallet, say, aside, note, did, name }); this.world = null; this.told = false;
    this.quests = new Quests({ earn: (n, id) => wallet.earn(n, `quest: ${id}`), changed: () => { if (this.world) this.things.lay(); } }); this.things = new QuestThings(this.quests, i => this.reach(i));
    this.riding = new Riding({ you, body, follow, say: aside, note, name, changed }); you.use = () => this.use(); onPlace(({ id }) => this.moved(id));
  }
  get here() { return !!this.world; }
  moved(id) {
    const { you, body, film } = this, world = id === 'adventure' ? place.now : null; this.riding.enter(world); this.world = world; film.deep = world ? 0.22 : 1; you.others = you.others.filter(o => !o.horse); for (const b of [body, you.body]) if (b) b.level = b.high = 0;
    if (!world) { this.things.group.removeFromParent(); you.follows = false; you.dim = 1; return; }
    teachRun(body, world.run); this.scene.add(this.things.group); this.things.lay();
    if (!this.told) { this.told = true; this.note(matchMedia('(pointer: coarse)').matches ? 'Tap a horse to ride it, and tap it again to get off. The notice board has quests.' : 'Click a horse to ride it, or press E beside it. E gets you off again, and Shift goes faster. The notice board has quests.'); }
  }
  // E: what is in front of them. Returns false when there is nothing, so that E means sitting down as usual.
  use() {
    if (!this.world) return false; const { you, riding } = this, s = you.spot; if (!s) return false; const t = this.things.nearest(s, riding.riding ? 4 : 2.6); if (t) { this.reach(t.i); return true; }
    if (riding.riding || riding.coming) { riding.dismount(); return true; }
    if (you.seated) return false; if (this.world.horses.some(h => Math.hypot(h.x - s.x, h.z - s.z) < 2.7)) { riding.mount(); return true; }
    if (Math.hypot(s.x + 3.5, s.z + 9.2) < 2.2) { this.board(); return true; } return false;
  }
  board = () => {}; // set by app.js: opens the notice board
  // Goes to a thing of the quest and does what it asks for.
  reach(i) {
    const t = this.things.all.find(t => t.i === i), { you, riding } = this, s = you.spot; if (!t) return; const finish = () => { const got = this.quests.do(i); if (!got) return; if (you.body && !riding.riding) you.emote('nod'); this.done(got); };
    if (!s) { finish(); return; } const d = Math.hypot(t.x - s.x, t.z - s.z); if (d < (riding.riding ? 4 : 2.6)) { if (!riding.riding) you.walker.face = Math.atan2(t.x - s.x, t.z - s.z) * 180 / Math.PI; finish(); return; }
    if (riding.riding && inTavern(t.x, t.z)) { riding.dismount(); this.note('Horses wait outside. Get off here and walk in.'); return; }
    you.walk(t.x + (s.x - t.x) / d * 1.1, t.z + (s.z - t.z) / d * 1.1, () => { const n = you.spot; if (n && Math.hypot(t.x - n.x, t.z - n.z) < 4) finish(); });
  }
  done({ line, quest, id }) {
    this.say(line); if (!quest) return; this.did('quest', id); this.note(`Quest finished: ${quest.name}. ${quest.coins} play coins.`); if (!this.you.herSaddle && !this.body.busy) setTimeout(() => { if (this.world && !this.body.busy) this.you.perform('cheer'); }, 1200);
  }
  // “let’s ride”, “get off”, “wait here”. True if it was one of these.
  hear(text) {
    const t = text.toLowerCase().replace(/[’]/g, "'").replace(/[.!?,]+/g, '').trim().replace(/^((ok|okay|hey|now|let's|please|can we|we should|time to) )+/, ''), r = this.riding; if (!this.world) return false;
    if (/^(get off|get down|dismount|climb down|hop off|stop riding)( (the |our |your )?horses?)?( here| now)?$/.test(t) && (r.riding || r.herOn || r.coming)) { r.dismount(); return true; } return false;
  }
  before(dt) { if (this.world) this.riding.before(dt); }
  // After every body has its pose for this frame.
  after(dt) {
    const { you, body, world, dog } = this; if (!world) return; if (you.herSaddle) this.riding.after(dt); else you.stands(body, dt);
    const s = this.follow.subject, feet = [], hound = dog(); this.things.update(dt, you.spot ?? you.them); you.dim = 0.12 + 0.6 * world.indoors;
    for (const w of [you.spot && !you.saddle ? you.walker : null, you.herSaddle ? null : you.them]) if (w) feet.push([w.x, w.z, 0.32]); if (hound) feet.push([hound.x, hound.z, 0.25]); for (const h of world.horses) feet.push(...h.spots.map(o => [o.x, o.z, 0.42])); feet.sort((a, b) => Math.hypot(a[0] - s.x, a[1] - s.z) - Math.hypot(b[0] - s.x, b[1] - s.z));
    world.watch({ x: s.x, y: groundAt(s.x, s.z), z: s.z }, feet.slice(0, 6), !!(you.seated ?? body.acting?.posture === 'sit')); if (hound) this.trail(hound, dt);
  }
  // Ruby keeps up by herself, at a run if she has to.
  trail(d, dt) {
    const warm = (this.you.spot ? this.you.seated : this.body.acting?.posture === 'sit' && this.body.seat)?.id?.startsWith('settle'); if (warm) return this.bask(d); if (this.basking) { this.basking = false; d.do('free'); }
    const w = this.you.spot ?? this.you.them, far = Math.hypot(d.x - w.x, d.z - w.z); this.heel = (this.heel ?? 0) - dt; if (d.path.length && far > 3) d.want = Math.min(6.5, Math.max(1.65, far * 0.8)); if (far < 5 || d.stay || this.heel > 0) return; this.heel = 0.7;
    if (far > 30) { const a = this.follow.now.yaw, p = d.free?.(w.x + Math.sin(a + 0.4) * 9, w.z + Math.cos(a + 0.4) * 9); if (p) [d.x, d.z] = p; }
    const s = Math.sin((w.turn ?? 0) * Math.PI / 180), c = Math.cos((w.turn ?? 0) * Math.PI / 180); d.act = null; d.plan = []; d.until = 0; d.walkTo(d.free(w.x - s * 2.2 + c * 0.9, w.z - c * 2.2 - s * 0.9), Math.min(6.5, Math.max(1.65, far * 0.8)));
  }
  // While they sit by the tavern fire she lies down in front of it.
  bask(d) {
    if (d.stay) return; const [x, z] = d.free(...HEARTHSIDE), near = Math.hypot(d.x - x, d.z - z) < 0.5; if (!near && !d.path.length) { d.act = null; d.plan = []; d.until = 0; d.walkTo([x, z], 1.4); }
    if (near && !this.basking) { this.basking = true; d.do('lie'); } else if (near && this.basking && d.pose !== 'lie' && d.pose !== 'sleep' && !d.plan.length && !d.path.length) d.do('sleep');
  }
  describe() {
    if (!this.world) return ''; const w = this.you.them, h = this.riding, [a, b] = this.world.horses.map(h => h.name);
    return `You are both ${whereabouts(w.x, w.z)}. ${h.riding ? '' : `Two saddled horses, ${a} (bay, theirs) and ${b} (grey, yours), are ${Math.hypot(this.world.horses[0].x - w.x, this.world.horses[0].z - w.z) < 25 ? 'close by' : 'some way off, and come when you want to ride'}. `}${this.quests.describe(w)}`;
  }
}
