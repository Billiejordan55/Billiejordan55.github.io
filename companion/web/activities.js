// Things Mira and the user do together in her apartment. Each starts from an object in the room, the "Do" list, or a request in chat.
// This file runs them: where she walks, what her hands do, what she says and which buttons show. The objects are in renderer/things.js.
import { Vector3 } from 'three';
import { Hands } from './renderer/hands.js';
import { Things, PLACES, DRINKS, DISHES } from './renderer/things.js';
import { DRAWINGS, FILMS, SHEET, sketch, long, show, running } from './renderer/pictures.js';
import { SEATS, isFree, roomOf } from './renderer/floor.js';
import { goneAt } from './renderer/room.js';
import { PoolTable } from './renderer/pool-table.js';
import { rack } from './pool.js';
import { WAITS, startPool } from './poolgame.js';
import { Dartboard } from './renderer/dartboard.js';
import { THROWS_FROM, startDarts } from './dartsgame.js';
import { AT_MACHINE, startDrift } from './arcadegame.js';
import { TALES, RUMOURS } from './adventure.js';
import { QUESTS } from './quests.js';

const V = (x, y, z) => new Vector3(x, y, z), pick = l => l[Math.floor(Math.random() * l.length)], RAD = Math.PI / 180;
const STOP = Symbol('stopped');
const cap = s => s[0].toUpperCase() + s.slice(1), keys = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v.name ?? v]));
// All out of copyright: Lewis Carroll 1865, H. G. Wells 1898, Emily Dickinson 1891.
export const BOOKS = {
  alice: { name: 'Alice in Wonderland', by: 'Lewis Carroll', pages: ['Alice was beginning to get very tired of sitting by her sister on the bank, and of having nothing to do: once or twice she had peeped into the book her sister was reading, but it had no pictures or conversations in it, “and what is the use of a book,” thought Alice, “without pictures or conversations?”',
    'So she was considering in her own mind (as well as she could, for the hot day made her feel very sleepy and stupid), whether the pleasure of making a daisy-chain would be worth the trouble of getting up and picking the daisies, when suddenly a White Rabbit with pink eyes ran close by her.',
    'There was nothing so very remarkable in that; nor did Alice think it so very much out of the way to hear the Rabbit say to itself, “Oh dear! Oh dear! I shall be late!”'] },
  worlds: { name: 'The War of the Worlds', by: 'H. G. Wells', pages: ['No one would have believed in the last years of the nineteenth century that this world was being watched keenly and closely by intelligences greater than man’s and yet as mortal as his own.',
    'With infinite complacency men went to and fro over this globe about their little affairs, serene in their assurance of their empire over matter.',
    'Yet across the gulf of space, minds that are to our minds as ours are to those of the beasts that perish, intellects vast and cool and unsympathetic, regarded this earth with envious eyes, and slowly and surely drew their plans against us.'] },
  poems: { name: 'A poem', by: 'Emily Dickinson', pages: ['Hope is the thing with feathers\nThat perches in the soul,\nAnd sings the tune without the words,\nAnd never stops at all,', 'And sweetest in the gale is heard;\nAnd sore must be the storm\nThat could abash the little bird\nThat kept so many warm.', 'I’ve heard it in the chillest land,\nAnd on the strangest sea;\nYet, never, in extremity,\nIt asked a crumb of me.'] },
};
const SUBJECTS = { city: 'The city', flower: 'A flower', cat: 'A cat', mountains: 'Mountains' };
const THROWS = { rock: 'Rock', paper: 'Paper', scissors: 'Scissors' }, BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
export const winner = (you, her) => you === her ? 0 : BEATS[you] === her ? 1 : -1;
export const doneness = k => k < 0.8 ? 'raw' : k < 1.18 ? 'right' : k < 1.45 ? 'crisp' : 'burnt';

// asks: words that start it. choose: which kind, from the words used.
const ASK = "(?:let'?s|let us|can we|could we|shall we|should we|we should|we could|i want to|i'd like to|i'd love to|i wanna|do you want to|d'you want to|would you like to|want to|wanna|how about we|why don'?t we|will you|would you|can you|could you|please|go and|go|come and|come|time to|you should)";
const COUNTER = 0.94;
export const ACTIVITIES = {
  tea: { name: 'Make a drink', says: 'making a drink with the user in the kitchen', kinds: keys(DRINKS), at: PLACES.tea, you: [-2.5, 3.55, 40], view: [2.0, 0.24, 1.9],
    words: /^(make|have|get|grab|brew|pour|drink)( me| us| yourself)?( a| an| some| the)?( nice| hot| cup of| mug of| quick)*( |$)(tea|coffee|hot chocolate|cocoa|chocolate|drinks?|cuppa)\b/, kind: t => /coffee/.test(t) ? 'coffee' : /choc|cocoa/.test(t) ? 'chocolate' : /tea|cuppa/.test(t) ? 'tea' : null },
  cook: { name: 'Cook something', says: 'cooking with the user in the kitchen', kinds: keys(DISHES), at: { x: -0.26, z: 3.86, turn: 0 }, you: [-1.1, 3.6, 42], view: [2.05, 0.3, 1.9],
    words: /^cook( |$)(me |us |a |an |some |the |with |something|together|dinner|lunch|breakfast|noodles|ramen|curry|pancakes?|food)|^cook$|^make( me| us)? (a |an |some |the )?(noodles|ramen|curry|pancakes?|dinner|lunch|breakfast|food|meal|something to eat)\b/, kind: t => /curry/.test(t) ? 'curry' : /pancake|breakfast/.test(t) ? 'pancakes' : /noodle|ramen/.test(t) ? 'noodles' : null },
  window: { name: 'Look at the city', says: 'standing at the big window with the user, looking out at the rainy city', get at() { return isFree(2.42, -2.92) ? { x: 2.42, z: -2.92, turn: 180 } : { x: 2.42, z: -2.1, turn: 180 }; }, get you() { return this.at.z < -2.5 ? [2.98, -2.28, 190] : [2.95, -1.75, 190]; }, view: [0.14, 0.05, 2.7],
    words: /^(look|stare|gaze|watch|see)( out)?( at| of| over)?( the| that)? ?(window|city|view|rain|skyline|lights)\b|^(look out|go to|stand (by|at)) (of )?the window\b|^people ?watch/ },
  read: { name: 'Read together', says: 'reading a book aloud to the user on the sofa', kinds: keys(BOOKS), at: { x: 3.28, z: 1.2, turn: 90 }, you: 'sofa', view: [0.4, 0.1, 2.5],
    words: /^(?!read the (?:notice|board|quest))read( |$)(to me|me|a|an|something|some|the|together|with me|alice|war|poem|poetry|us)?\b|^(tell|read) me a (story|poem)\b/, kind: t => /alice/.test(t) ? 'alice' : /war|worlds|martian|wells/.test(t) ? 'worlds' : /poe/.test(t) ? 'poems' : null },
  plants: { name: 'Water the plants', says: 'watering the plants with the user', at: { x: -2.36, z: -2.02, turn: 208 }, you: [-3.02, -1.72, 160], view: [0.95, 0.22, 2.7],
    words: /^(water|look after|take care of|check on|feed)( the| your| our)? (plants?|flowers?)\b/ },
  movie: { name: 'Watch a film', says: 'watching a film with the user on the sofa', kinds: keys(FILMS), at: 'sofa', you: 'sofa', view: [-0.42, 0.05, 2.9],
    words: /^(watch|see|put on|have|play)( |$)(a |an |some |the |another )?(movies?|films?|something|tv|telly|movie night|night train|small robot|last lighthouse)\b|^(movie|film) (night|time)\b/, kind: t => /train/.test(t) ? 'train' : /robot/.test(t) ? 'robot' : /light/.test(t) ? 'lighthouse' : null },
  draw: { name: 'Draw together', says: 'drawing with the user at the easel', kinds: SUBJECTS, at: { x: 1.15, z: 3.56, turn: 0 }, you: [0.3, 3.3, 40], view: [2.45, 0.1, 2.2],
    words: /^(draw|paint|sketch)( |$)(me|a|an|something|some|the|us|together|with me|picture)?\b/, kind: t => /cat|kitten/.test(t) ? 'cat' : /flower|rose/.test(t) ? 'flower' : /mountain|hill/.test(t) ? 'mountains' : /city|town/.test(t) ? 'city' : null },
  stretch: { name: 'Stretch', says: 'stretching with the user on the rug', at: { x: 0, z: -0.35, turn: 0 }, you: [0, 1.25, 180], both: [1.05, 0.12, 4.6], view: [0.35, 0.12, 4.2],
    words: /^(stretch|exercise|work ?out|do( some| a)?( bit of)? (yoga|stretch(es|ing)?|exercises?|workout))\b/ },
  rps: { name: 'Rock paper scissors', says: 'playing rock paper scissors with the user', at: { x: 0, z: -0.2, turn: 0 }, you: [0, 0.95, 180], both: [1.15, 0.1, 3.2, [0, 0, 0.5]], tall: [0.75, 0.1, 2.4], view: [0.12, 0.06, 2.3],
    words: /^(play |have a (game|round) of )?(rock[, ]*(and )?paper[, ]*(and )?scissors?|rps)\b/ },
  pool: { name: 'Play pool', says: 'playing pool with the user in the games room', at: WAITS, you: [6.2, 0.46, 0], view: null,
    words: /^(play |have a (game|round) of |shoot )?(some |a game of )?(pool|billiards|eight ?ball|8 ?ball)$|^(play|shoot) (some |a game of )?(pool|billiards|eight ?ball|8 ?ball)\b/ },
  darts: { name: 'Play darts', says: 'playing darts with the user in the games room', at: THROWS_FROM, you: [4.75, 2.95, 20], view: null,
    words: /^(play |have a (game|round) of |throw |shoot )?(some |a game of )?darts\b(?! board)/ },
  drift: { name: 'Play Star Drift', says: 'playing Star Drift, a space shooter, with the user on the red arcade machine in the games room', at: AT_MACHINE, you: [6.2, 3.75, 100], view: null,
    words: /^(play |have a (game|round|go) (of|on|at) )(on )?(some |a game of |the |an? )?(star ?drift|(red )?arcade( games?| machines?)?|space shooter|video ?games?)\b|^star ?drift\b/ },
  // In the adventure world. place: they go there first. quick: over as soon as it has begun, with no buttons.
  ride: { name: 'Ride the horses', says: 'riding with the user', place: 'adventure', quick: true, words: /^(ride|mount)( (the |our |a |some )?(horses?|horseback|together|with me|out))*$|^((go )?(horse ?)?riding|((go )?(for|on) |have |take )a (horse )?ride|get on (the |our |your )?horses?|saddle up|mount up)( together| with me| now)?$/ },
  tavern: { name: 'Sit by the tavern fire', says: 'sitting by the fire in the Drowsy Griffin with the user', place: 'adventure', words: /^(go |head |get |sit |rest |stop )?(back )?(to |in |into |at |by )?(the |a )?(tavern|inn|pub|drowsy griffin|griffin)( fire)?( together| for a (drink|bit|while|rest))?$|^(have|get|grab) (a |an |some )?(drinks?|ale|mead|cider) (at|in) the (tavern|inn|pub|griffin)$/ },
  board: { name: 'Read the notice board', says: 'reading the notice board in the village square with the user', place: 'adventure', words: /^(look at|read|check|see|go to|visit) (the |that )?(notice ?board|board|quests?|notices?)$|^(get|find|take|start|do|go on|have) (us )?(a |an |another |the )?(new |next )?(quests?|adventure)$/ },
};
// “Let’s stop”, “that’s enough”, “stop the movie”: ends what is going on.
export const STOPS = /^(ok(ay)? )?(done|(i'?m|we'?re|i am) (done|finished)|that'?s enough|enough|turn (it|the (film|movie)) off|turn off the (film|movie)|(can we |could we |let'?s |please )?(stop|finish|end|quit)( (this|here|now|it))?( (reading|drawing|cooking|watching|playing|stretching))?( ((the |this )?(film|movie|book|story|poem|drawing|game|tea|coffee)))?( (now|please))?)$/;
export function asked(text) {
  const t = text.toLowerCase().replace(/[’]/g, "'").replace(/[.!?,]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(hey|ok|okay|yeah|yes|now|so|hmm|well|alright|oh) /, '').replace(/^mira /, '');
  if (t.split(' ').length > 14) return null; const lead = new RegExp(`^(${ASK} )+(just |maybe |also )?`), m = t.match(lead), rest = m ? t.slice(m[0].length) : t;
  if (/^(can|do|could) you (cook|read|draw|paint|sketch|stretch|exercise)$/.test(t)) return null; // a question about her, not a request
  if (/\b(don'?t|not|yesterday|earlier|last|ago|without you|later|tomorrow|sometime)\b/.test(t.replace('last lighthouse', ''))) return null;
  for (const [id, a] of Object.entries(ACTIVITIES)) if (a.words.test(rest) || a.words.test(rest.replace(/^(have|do|play) /, ''))) return { id, kind: a.kind?.(rest) ?? null };
  return null;
}

export class Activities {
  // speak(text): says a line aloud if her voice is on. perform(name): one of her moves. changed(on): an activity began or ended. ready(): whether the room is on screen.
  constructor({ speak, perform, changed, kept, ready, record, hush = () => {}, blackjack, wardrobe, goHome = () => null, out = () => false, trips = [], rooms = [], where = () => 'home', travel = () => null, name = () => 'Mira' }) { Object.assign(this, { travel, blackjack, wardrobe, goHome, out, trips, rooms, where, name });
    Object.assign(this, { speak, perform, changed, kept, ready, record, hush }); this.on = this.game = null; this.kind = null; this.clock = 0; this.waits = []; this.run = 0; this.body = this.things = this.hands = null; this.stage = ''; this.sharp = null; this.tick = null; this.spot = null; this.log = []; this.build();
  }
  attach({ body, scene, camera, canvas, you, follow }) { Object.assign(this, { body, scene, camera, canvas, you, follow }); this.hands = new Hands(body); this.things = new Things(scene); this.poolTable = new PoolTable(scene); this.poolTable.show(rack()); this.dartboard = new Dartboard(scene); if (this.kept.get('drawing') in SUBJECTS) sketch(this.things.sheet.c, DRAWINGS[this.kept.get('drawing')](), 0, 1e9); this.listen(); }

  // ---- what is on screen ----
  build() {
    const make = (tag, o = {}, ...in_) => { const e = Object.assign(document.createElement(tag), o); e.append(...in_); return e; };
    this.menu = make('section', { id: 'doing-list', hidden: true }, make('h2', { textContent: 'Things to do' }), make('p', { textContent: 'Pick one, click its object in the room, or just ask her.' })); this.menu.setAttribute('aria-label', 'Things to do');
    const list = make('div', { className: 'do-list' }); for (const [id, a] of Object.entries(ACTIVITIES)) { const b = make('button', { type: 'button', textContent: a.name, onclick: () => { this.showMenu(false); if (id === 'ride' && this.adventure?.riding.riding) this.adventure.riding.dismount(); else this.start(id); } }); b.dataset.do = id; list.append(b); } if (this.blackjack) list.append(make('button', { type: 'button', textContent: 'Play blackjack', onclick: () => { this.showMenu(false); this.blackjack(); } })); this.list = list; if (this.wardrobe) list.append(make('button', { type: 'button', className: 'her-clothes', textContent: 'Change her outfit', onclick: () => { this.showMenu(false); this.wardrobe(); } })); this.menu.append(list);
    if (this.rooms.length) this.menu.append(make('h2', { id: 'do-rooms', textContent: 'Rooms' }), make('div', { className: 'do-list' }, ...this.rooms.map(({ id, name, go }) => { const b = make('button', { type: 'button', textContent: name, onclick: () => { this.showMenu(false); go(); } }); b.dataset.trip = id; return b; })));
    // Going out. On phones this is the only way there besides asking, so that the picture has fewer buttons on it.
    if (this.trips.length) this.menu.append(make('h2', { id: 'do-out', textContent: 'Go out' }), make('div', { className: 'do-list' }, ...this.trips.map(({ id, name, go }) => { const b = make('button', { type: 'button', textContent: name, onclick: () => { this.showMenu(false); go(); } }); b.dataset.trip = id; return b; })));
    this.bar = make('section', { id: 'doing', hidden: true }); this.bar.setAttribute('aria-label', 'What you are doing'); this.words = make('p', { id: 'do-line' }); this.words.setAttribute('role', 'status');
    this.meter = make('div', { id: 'do-meter', hidden: true }, make('i'), make('b')); this.pad = make('canvas', { id: 'do-pad', width: SHEET.w, height: SHEET.h, hidden: true }); this.pad.setAttribute('aria-label', 'Your half of the drawing. Draw with the mouse or a finger.');
    this.row = make('div', { className: 'row' }); this.bar.append(this.words, this.meter, this.pad, this.row); this.tip = make('div', { id: 'do-tip', hidden: true }); document.body.append(this.menu, this.bar, this.tip); this.drawPad();
  }
  showMenu(on = this.menu.hidden) { this.menu.hidden = !on; for (const b of this.menu.querySelectorAll('[data-trip]')) b.hidden = [this.where()].flat().includes(b.dataset.trip); const away = this.where() === 'adventure'; for (const b of this.list.children) { const a = ACTIVITIES[b.dataset.do]; b.style.order = a?.place && away ? -1 : 0; if (b.dataset.do === 'ride') b.textContent = this.adventure?.riding.riding ? 'Get off the horses' : a.name; } document.getElementById('do')?.setAttribute('aria-expanded', on); if (on) this.menu.querySelector('.do-list button').focus({ preventScroll: true }); }
  // Buttons under the line, as { id: label }. The last is always the way out.
  buttons(list = {}) { this.offers = list; const had = document.activeElement?.dataset?.act; this.row.replaceChildren(...Object.entries({ ...list, stop: 'Finish' }).map(([id, label], i) => { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: label, className: i === 0 && id !== 'stop' ? 'primary' : '', onclick: () => this.press(id) }); b.dataset.act = id; return b; })); if (had) (this.row.querySelector(`[data-act="${had}"]`) ?? this.row.firstChild).focus({ preventScroll: true }); }
  say(text, aloud = true) { this.words.textContent = text; if (aloud) { this.speak(text); this.log.push(text); this.log = this.log.slice(-4); } }
  press(id) { if (id === 'stop') { this.stop(); return; } if (this.chosen) { const c = this.chosen; this.chosen = null; c(id); } else this.extra?.(id); }

  // ---- time: everything waits on the 3D clock, so it pauses when the page does ----
  wait(s) { return new Promise((yes, no) => this.waits.push({ at: this.clock + s, yes, no })); }
  async until(test, most = 20) { const end = this.clock + most; while (!test() && this.clock < end) await this.wait(0.08); return test(); }
  // Waits for one of the buttons, or gives null after a while.
  async choose(list, most = 1e9) { this.buttons(list); let got = null; this.chosen = id => { got = id; }; const end = this.clock + most; while (got === null && this.clock < end) await this.wait(0.08); this.chosen = null; return got; }

  // ---- beginning and ending ----
  async start(id, kind = null) {
    const a = ACTIVITIES[id]; if (!a || !this.body || !this.ready()) return false; const there = a.place ? this.where() === a.place ? null : this.travel(a.place) : this.goHome(); if (there && !await there) return false; if (this.on) this.end(false); this.onStart?.(); // the card table closes first
    if (a.quick) { this.showMenu(false); await this[id](a); return true; }
    const run = ++this.run; this.on = id; this.kind = kind && a.kinds?.[kind] ? kind : null; this.stage = 'just starting'; this.log = []; this.spot = null; this.you.follows = false; this.bar.hidden = false; this.meter.hidden = this.pad.hidden = true; this.words.textContent = a.name; this.buttons(); document.body.classList.add('doing'); this.showMenu(false);
    this.changed(true); dispatchEvent(new CustomEvent('companion:did', { detail: { what: 'activity', id } }));
    try { await this[id](a); if (run === this.run) this.end(); } catch (e) { if (e !== STOP) console.error(e); if (run === this.run) { this.end(); if (e === STOP) this.speak('Hm, I can’t get there right now.'); } } // she gave up on the way
    return true;
  }
  stop(line = pick(['That was nice.', 'Good. We should do that again.', 'Okay. What next?'])) { if (!this.on) return; this.end(); if (line) this.speak(line); }
  end(last = true) {
    this.leave?.(); this.leave = this.game = null; this.run++; for (const w of this.waits.splice(0)) w.no(STOP); if (this.on === 'movie') this.hush(false); this.on = this.sharp = null; this.tick = this.chosen = this.extra = null; this.spot = null; this.hands.free(); this.hands.leanTo = 0; this.hands.eyes = null; this.things.tidy(); this.things.openTo = 0; for (const s of this.steams ?? []) this.things.still(s); this.steams = []; for (const m of ['hers', 'yours']) this.things.fill(m, 0); this.things.cook(0);
    this.body.mood = 'warm'; this.you.them.halt(); this.bar.hidden = true; document.body.classList.remove('doing'); if (!last) return;
    const f = this.follow, was = this.saw, y = this.you; this.saw = this.shot = null;
    if (y.body) { if (this.wasZoom) f.goal.zoom = this.wasZoom; this.wasZoom = null; if (was && y.watching && !was.watching) { y.follow(false); this.turnedTo?.(); } }
    else { if (was) { f.goal = { ...was.goal }; f.slide.copy(was.slide); f.held = was.held; } if (this.body.acting?.posture !== 'sit' && roomOf(y.them) !== 'games') y.them.goTo(0, 0, { face: 0 }); }
    this.changed(false); if (this.where() === 'adventure') y.follows = !!y.body;
  }

  // ---- getting there ----
  // She walks somewhere and faces the right way. If the user calls her away on the way, she tries again, then gives up.
  async go({ x, z, turn }) {
    const w = this.you.them, b = this.body, far = () => Math.hypot(w.x - x, w.z - z); this.spot = null;
    for (let n = 0; n < 3; n++) { let there = false; if (!await this.until(() => !b.busy, 14)) b.interrupt(); w.goTo(x, z, { then: () => { there = true; } }); await this.until(() => there || !w.going && !b.busy, 25); if (there && far() < 0.5) break; if (n === 2) throw STOP; }
    const near = b.base['body.turn'] + ((turn - b.base['body.turn'] + 180) % 360 + 360) % 360 - 180; this.spot = { x: w.x, z: w.z, turn: near }; w.face = near; await this.until(() => Math.abs(near - b.base['body.turn']) < 6, 3);
  }
  async sofa() { const b = this.body, sat = () => b.acting ? b.acting.posture === 'sit' : b.base['leftLeg.knee'] > 60; this.spot = null; if (!sat()) { this.perform('sit'); if (!await this.until(() => sat() && !b.busy, 24)) throw STOP; } this.spot = { sat }; }
  // The user's own character comes along.
  bring(a) {
    const y = this.you; if (!y.body) return;
    if (a.you === 'sofa') { if (!y.seated) { const s = SEATS.find(s => s.id === (this.on === 'movie' ? 'sofa-left' : 'sofa-right')); if (s) y.sit(s); } return; }
    const [x, z, turn] = a.you, face = () => { y.walker.face = turn; if (this.follow.within > 0.5) this.follow.face(turn); }; if (Math.hypot(y.walker.x - x, y.walker.z - z) < 0.3) face(); else y.walk(x, z, face);
  }
  // Shows what she is doing, once she is there. The camera stays free, and someone looking through their own eyes keeps doing so.
  look([yaw, pitch, zoom, slide = [0, 0, 0]]) {
    const f = this.follow, y = this.you; if (y.body && f.within > 0.5 && !y.watching) return;
    this.saw ??= { goal: { ...f.goal }, slide: f.slide.clone(), held: f.held, watching: y.watching }; if (y.body && !y.watching) { y.follow(true); this.turnedTo?.(); }
    f.goal = { yaw: yaw + Math.round((f.goal.yaw - yaw) / 6.2832) * 6.2832, pitch, zoom }; f.slide.set(...slide); f.held = slide.some(Boolean) ? 4.4 : null; this.shot = zoom;
  }
  async kinds(a, ask) { if (this.kind) return this.kind; this.say(ask); this.hands.eyes = 'you'; const got = await this.choose(a.kinds, 14); this.buttons(); return this.kind = got ?? pick(Object.keys(a.kinds)); }
  steam(at, amount) { const s = this.things.steam(at, amount); (this.steams ??= []).push(s); return s; }
  carry(name, side, shape) { this.things.carry(name, () => this.hands.grip(side), shape); }
  get facing() { return this.body.base['body.turn'] * RAD; }

  // ---- in the adventure world ----
  async ride() { if (!this.adventure.riding.riding) this.adventure.riding.mount(); }
  async afoot() { const r = this.adventure.riding; if (r.riding || r.herOn || r.coming) { r.dismount(); await this.until(() => !r.riding && !r.herOn, 6); } }
  // The notices one after another. Taking one closes the board, so the picture is clear again for the way there.
  async board() {
    const Q = this.adventure.quests, y = this.you; this.stage = 'walking over to the board'; this.say('Let’s see who needs us.'); await this.afoot(); if (y.body) y.walk(-3.95, -8.6, () => { y.walker.face = 180; }); await this.go({ x: -2.9, z: -8.55, turn: 190 });
    for (let n = 0; ;) {
      const left = Q.left, on = Q.on; if (!left.length && !on) { this.stage = 'at the board, with every quest on it finished'; this.say('Nothing left with our names on it. We’ve helped the whole village.'); await this.wait(5); return; }
      if (on && !n) { this.stage = `at the board; you two are already on “${on.name}”`; this.say(`We’re still on “${on.name}”. ${Q.step.goal}.`, false); const got = await this.choose(left.length ? { on: 'Keep going', other: 'Another one' } : { on: 'Keep going' }, 40); if (got !== 'other') { this.speak('Right. Lead the way.'); return; } }
      const id = left[n % left.length], q = QUESTS[id]; n++; this.stage = `reading a notice called “${q.name}”`; this.say(`${q.name} (${q.coins} play coins)\n${q.notice}`, false); const got = await this.choose(left.length > 1 ? { take: 'Take this one', next: 'Next notice' } : { take: 'Take this one' }, 90);
      if (got === 'take') { Q.take(id); this.speak(pick(['We’ll do it. Look for the light, it’ll show us where.', 'That one’s ours, then. Shall we ride?'])); this.adventure.note(`${q.steps[0].goal}. A column of light marks the place.`); return; } if (got === null) return;
    }
  }
  async tavern() {
    const y = this.you; this.stage = 'on the way to the tavern fire'; this.say(pick(['A fire and a seat. Yes. Come on.', 'I thought you’d never ask.'])); await this.afoot(); const [mine, hers] = ['settle-left', 'settle-right'].map(id => SEATS.find(s => s.id === id)); if (y.body && y.seated !== mine) y.sit(mine);
    const b = this.body, sat = () => b.acting?.posture === 'sit' && b.seat === hers; this.you.follows = false; if (!sat()) { b.interrupt(); y.them.goTo(hers.x, hers.z, { then: () => { b.seat = hers; b.play('sit'); } }); if (!await this.until(() => sat() && !b.busy, 40)) throw STOP; } this.spot = { sat }; this.hands.eyes = 'you'; this.look([-0.95, 0.1, 2.7]);
    this.stage = 'sitting by the fire'; this.say(pick(['Boots off, almost. What’ll it be?', 'There. Now it’s an evening.'])); let tale = Math.floor(Math.random() * TALES.length), word = Math.floor(Math.random() * RUMOURS.length);
    for (;;) {
      const got = await this.choose({ tale: 'Tell me a tale', rumour: 'Heard anything?', cheers: 'Cheers' }, 1e9);
      if (got === 'tale') { const t = TALES[tale++ % TALES.length]; this.stage = 'telling an old tale by the fire'; for (let i = 0; i < t.length; i++) { this.say(t[i]); if (await this.choose(i < t.length - 1 ? { more: 'Go on' } : { more: 'Good one' }, 26) === null) continue; } this.stage = 'sitting by the fire'; }
      if (got === 'rumour') { this.say(RUMOURS[word++ % RUMOURS.length]); }
      if (got === 'cheers') { if (y.body) y.say('Cheers.'); this.say(pick(['To the road.', 'To Bramble and Ash, who do all the work.', 'To whatever’s over the next hill.'])); if (!b.busy) b.play('thumbs_up'); }
    }
  }

  // ---- the activities ----
  async tea(a) {
    const T = this.things, H = this.hands, kind = await this.kinds(a, 'What are you in the mood for?'), [name, colour] = DRINKS[kind]; this.say(pick([`${name} it is. Come on.`, `Good choice. ${name} for two.`])); this.bring(a); H.eyes = null; await this.go(a.at); this.look(this.you.body && a.both || a.view); this.stage = `pouring ${name.toLowerCase()}`;
    H.eyes = PLACES.pot.clone().setY(COUNTER); H.leanTo = 13; const tilt = { v: 0 }, over = V(0, 0, 0), spout = V(0, 0, 0); let cupAt = null; this.tick = dt => { if (cupAt) over.addScaledVector(cupAt.clone().setY(COUNTER + 0.15).sub(T.pot.localToWorld(spout.set(0.137, 0.112, 0))), Math.min(1, dt * 6)); }; this.steam(() => T.pot.position.clone().add(V(0, 0.14, 0)), 0.5);
    H.to('right', PLACES.pot.clone().add(V(-0.09, 0.085, -0.01)), 0.8, 'handle'); await this.wait(0.85); const held = o => { o.position.x += 0.1; o.position.y -= 0.075; o.rotation.set(0, 0.12, -tilt.v); };
    this.carry('pot', 'right', held);
    for (const [cup, near] of [['yours', PLACES.yours], ['hers', PLACES.hers]]) {
      over.copy(near).add(V(-0.235, 0.24, 0)); H.to('right', over, 0.9); H.eyes = near; await this.wait(0.95); cupAt = near; await this.tween(0.6, k => { tilt.v = 0.72 * k; });
      const lip = V(0, 0, 0); T.pour(() => T.pot.localToWorld(lip.set(0.137, 0.112, 0)).clone(), near.y + 0.03, colour); await this.tween(1.7, k => T.fill(cup, k * 0.92, colour)); T.pour(null); cupAt = null; await this.tween(0.4, k => { tilt.v = 0.72 * (1 - k); }); const c = T[cup]; this.steam(() => c.position.clone().add(V(0, 0.1, 0)), 0.8);
    }
    H.to('right', PLACES.pot.clone().add(V(-0.09, 0.085, -0.01)), 0.8); await this.wait(0.8); T.send('pot', 0.15);
    H.to('right', PLACES.hers.clone().add(V(-0.045, 0.05, 0)), 0.7, 'mug'); await this.wait(0.75); const sip = { v: 0 }; this.carry('hers', 'right', o => { o.position.y -= 0.026; o.rotation.set(0, this.facing + 2.6, 0); o.rotateOnWorldAxis(V(Math.cos(this.facing), 0, -Math.sin(this.facing)), -sip.v); });
    const chest = [0.03, -0.1, 0.25]; H.to('right', chest, 0.8); H.leanTo = 0; H.eyes = 'you'; await this.turnTo(a.at.turn + (this.you.spot ? 62 : 118)); this.stage = `holding a mug of ${name.toLowerCase()}; the user's is on the counter`; this.say(pick(['There. Yours is the one by the pot. Careful, it’s hot.', 'And one for you. Mind, it’s hot.']));
    let left = 0.92;
    const lips = V(0, 0, 0); this.tick = () => { const b = this.body; if (!b.dHead) return; lips.copy(b.headLocal(-0.04, 1.503, 0.118).applyQuaternion(b.dHead)).add(b.pos('Head')); };
    const drink = async () => { H.eyes = null; H.to('right', lips, 0.9); await this.wait(0.8); await this.tween(0.5, k => { sip.v = 0.62 * k; }); await this.wait(0.6); left = Math.max(0.05, left - 0.15); T.fill('hers', left); await this.tween(0.4, k => { sip.v = 0.62 * (1 - k); }); H.to('right', chest, 0.8); H.eyes = 'you'; await this.wait(0.8); };
    for (let n = 0; ; n++) {
      const got = await this.choose({ sip: 'Take a sip', cheers: 'Cheers' }, 13); this.buttons({ sip: 'Take a sip', cheers: 'Cheers' });
      if (got === 'cheers') { H.to('right', [0.08, -0.04, 0.46], 0.6); await this.wait(0.7); this.say(pick(['Cheers.', 'To rainy nights.', 'To us not burning anything.'])); await this.wait(0.8); }
      if (got === 'sip') T.fill('yours', Math.max(0.05, T.yours.userData.full - 0.18));
      await drink(); if (got === 'sip') this.say(pick(['Mm. That’s good.', 'Exactly what I needed.', 'Best part of the day.', 'Okay, we’re good at this.'])); if (left < 0.1) { this.say('All gone. Another one sometime?'); await this.wait(4); return; }
    }
  }
  async cook(a) {
    const T = this.things, H = this.hands, kind = await this.kinds(a, 'I’m hungry. What are we making?'), name = DISHES[kind][0].toLowerCase(), pan = PLACES.hob.clone().setY(COUNTER + 0.09); T.dish(kind); this.say(`${cap(name)}. You keep an eye on the time, I’ll do the stirring.`); this.bring(a); H.eyes = null; await this.go(a.at); this.look(this.you.body && a.both || a.view);
    H.eyes = pan; H.leanTo = 9; T.heat = 1; this.stage = `heating the pan for ${name}`; await this.choose({ add: 'Put it in the pan' }, 9); this.buttons();
    H.to('right', PLACES.bowl.clone().add(V(-0.06, 0.05, -0.02)), 0.7, 'mug'); await this.wait(0.75); const tip = { v: 0 }; this.carry('bowl', 'right', o => { o.position.x += 0.066; o.position.y -= 0.04; o.rotation.set(0, 0, -tip.v); });
    H.to('right', pan.clone().add(V(-0.15, 0.13, -0.03)), 0.8); await this.wait(0.8); await this.tween(0.6, k => { tip.v = 1.7 * k; }); T.cook(0.02); await this.tween(0.5, k => { tip.v = 1.7 * (1 - k); }); H.to('right', PLACES.bowl.clone().add(V(-0.06, 0.05, -0.02)), 0.7); await this.wait(0.7); T.send('bowl', 0.12);
    H.to('right', PLACES.spoon.clone().add(V(-0.03, 0.05, -0.02)), 0.7, 'tool'); await this.wait(0.75); this.carry('spoon', 'right', o => { const tipAt = V(at.x, COUNTER + 0.055, at.z), d = o.position.clone().sub(tipAt).normalize(); o.quaternion.setFromUnitVectors(V(0, 1, 0), d); o.position.copy(tipAt); }); const at = pan.clone();
    let k = 0.02, a1 = 0, round = 1.6, said = 0, tasting = false; const grip = V(0, 0, 0), smoke = this.steam(() => pan, 1); H.to('right', grip, 0.6); this.meter.hidden = false; this.meter.className = '';
    this.tick = dt => { k += dt / 34; a1 += dt * (tasting ? 0 : round * 2); at.set(pan.x + Math.cos(a1) * 0.055, 0, pan.z + Math.sin(a1) * 0.045); if (!tasting) grip.set(pan.x - 0.075 + Math.cos(a1) * 0.05, COUNTER + 0.235, pan.z - 0.1 + Math.sin(a1) * 0.035); T.cook(k); T.stir(a1); smoke.amount = 0.6 + k * 1.2; this.meter.firstChild.style.width = `${Math.min(100, k / 1.6 * 100)}%`; };
    this.say('In it goes. Tell me when it looks done.', false); this.stage = `stirring ${name} in the pan`;
    for (;;) {
      const got = await this.choose({ serve: 'Take it off', taste: 'Let her taste it' }, 4); const how = doneness(k); this.stage = `stirring ${name}; right now it is ${{ raw: 'not cooked yet', right: 'just right', crisp: 'going a bit dark', burnt: 'burning' }[how]}`;
      if (got === 'taste') { tasting = true; H.to('right', [0.06, 0.03, 0.2], 0.8); this.things.letGo('spoon'); this.carry('spoon', 'right', o => { const m = this.body.pos('Head').add(V(Math.sin(this.facing) * 0.12, 0.03, Math.cos(this.facing) * 0.12)); const d = o.position.clone().sub(m).normalize(); o.quaternion.setFromUnitVectors(V(0, 1, 0), d); o.position.copy(m); }); await this.wait(1.4); this.say({ raw: 'Not yet. Give it a bit longer.', right: 'Oh, that’s perfect. Take it off.', crisp: 'It’s getting crispy. Quick.', burnt: 'That is charcoal.' }[how]); await this.wait(0.6); H.to('right', grip, 0.7); await this.wait(0.7);
        this.carry('spoon', 'right', o => { const t = V(at.x, COUNTER + 0.055, at.z), d = o.position.clone().sub(t).normalize(); o.quaternion.setFromUnitVectors(V(0, 1, 0), d); o.position.copy(t); }); tasting = false; continue; }
      if (got === 'serve' || k > 1.62) { this.tick = null; T.heat = 0; smoke.amount = 0.6; this.meter.hidden = true; const end = doneness(k); T.send('spoon', 0.5); H.free('right'); H.leanTo = 0; H.eyes = 'you'; this.stage = `finished cooking ${name}, which came out ${{ raw: 'undercooked', right: 'perfect', crisp: 'a bit crispy', burnt: 'burnt' }[end]}`;
        this.say(k > 1.62 ? 'I think we just invented charcoal. My fault, I was talking.' : { raw: 'Bold. It’s still a bit raw in the middle, but I respect the hurry.', right: 'Look at that. Perfect timing.', crisp: 'A little crispy. I like it crispy.', burnt: 'Well. The smoke alarm would have loved that.' }[end]); if (end === 'right') this.gesture('clap'); if (end === 'burnt') this.gesture('laugh');
        if (await this.choose({ again: 'Cook something else' }, 25) === 'again') { this.kind = null; T.cook(0); this.steams.forEach(s => T.still(s)); this.steams = []; await this.cook(a); } return; }
      if (said === 0 && how === 'right') { said = 1; this.say('That smells about right, no?'); } if (said === 1 && how === 'crisp') { said = 2; this.say('Um. It’s going dark.'); }
    }
  }
  async window(a) {
    const H = this.hands; this.say(pick(['Come and look at this.', 'I never get tired of this view.'])); this.bring(a); const at = a.at; await this.go(at); this.look(a.view); this.stage = 'watching the rain and the lights together'; H.eyes = V(at.x + 0.5, 1.4, -9); this.body.mood = 'warm';
    const seen = [['That window up there has been lit every night this week. I think they’re writing a novel.', 1.6, 3.2], ['See the drop on the left? I bet it wins the race.', 0.4, 0.4], ['That pink sign flickers when it rains hard. Nobody ever fixes it. I hope they don’t.', 1.4, 2.4], ['If you could have any window in that whole city, which one?', -0.6, 2.8], ['Down there it’s all umbrellas. From here they look like fish.', 0.2, -1.6], ['It’s so loud down there and so quiet up here.', -1, 1]]; let n = Math.floor(Math.random() * seen.length);
    this.say('It looks better in the rain.');
    for (;;) { const got = await this.choose({ point: 'What do you see?', lean: 'Just look' }, 40); if (got === 'lean') { H.free(); this.hands.eyes = V(at.x, 1.2, -8); this.say(pick(['Mm.', 'I could stay here all night.', 'Listen to that rain.']), true); continue; }
      const [line, dx, dy] = seen[n++ % seen.length], far = V(at.x + dx * 2, 1.4 + dy, -10); H.eyes = far; const d = far.clone().sub(this.body.pos('Spine2')).normalize(); H.to('right', this.body.pos('Spine2').add(V(0, 0.18, 0)).addScaledVector(d, 0.6), 0.8, 'point'); await this.wait(0.7); this.say(line); await this.wait(3); H.free('right'); await this.wait(1.6); H.eyes = 'you'; await this.wait(2.4); H.eyes = V(at.x + 0.5, 1.4, -9); }
  }
  async read(a) {
    const T = this.things, H = this.hands, kind = await this.kinds(a, 'I’ll read to you. Which one?'), book = BOOKS[kind]; this.say(`${kind === 'poems' ? 'Poems, then' : book.name}. Let me find it.`); H.eyes = null; await this.go(a.at); this.stage = 'taking a book from the shelf';
    H.eyes = V(3.75, 1.42, 1.25); T.openTo = T.open = 0; T.book.position.set(3.74, 1.36, 1.22); H.to('right', V(3.68, 1.4, 1.22), 0.9, 'book'); await this.wait(0.95); T.book.visible = true; const shut = o => { o.rotation.set(0, this.facing, 0); o.rotateX(0.5); }; this.carry('book', 'right', shut); H.to('right', [0.02, -0.24, 0.27], 0.8); H.eyes = null; await this.wait(0.6);
    this.bring(a); await this.sofa(); this.look(a.view); this.stage = `reading ${book.name} by ${book.by} to the user`; T.text(book.pages[0]); H.leanTo = 3; H.to('left', [0.06, -0.27, 0.3], 0.8, 'book'); H.to('right', [0.06, -0.27, 0.3], 0.8, 'book'); await this.wait(0.7); T.openTo = 1;
    const mid = V(0, 0, 0); this.things.letGo('book'); this.things.carry('book', () => mid.copy(H.grip('left')).lerp(H.grip('right'), 0.5), o => { const f = this.facing; o.position.add(V(Math.sin(f) * 0.02, 0.015, Math.cos(f) * 0.02)); o.rotation.set(0, f + Math.PI, 0); o.rotateX(0.62); });
    const eyes = () => T.book.position.clone(); H.eyes = eyes();
    for (let p = 0; p < book.pages.length; p++) { H.eyes = eyes(); this.page = `${book.name}, page ${p + 1}: “${book.pages[p]}”`; this.words.className = 'page'; this.say(book.pages[p]); const last = p === book.pages.length - 1, got = await this.choose(last ? { again: 'Another book' } : { next: 'Next page', listen: 'Read it again' }, 60);
      if (got === 'listen') { p--; continue; } if (last) { this.words.className = ''; this.page = ''; if (got === 'again') { this.kind = null; T.openTo = 0; this.kind = await this.kinds(a, 'What next?'); const b2 = BOOKS[this.kind]; await this.readMore(b2, T, H, eyes); } break; }
      H.to('right', [0.02, -0.2, 0.3], 0.4, 'page'); await this.wait(0.35); T.text(book.pages[p + 1]); T.turnPage(); H.to('right', [0.1, -0.24, 0.3], 0.6, 'book'); await this.wait(0.7); }
    this.words.className = ''; this.page = ''; T.openTo = 0; H.eyes = 'you'; this.say(pick(['I like stopping there. It leaves something for next time.', 'What did you think?'])); await this.wait(5);
  }
  async readMore(book, T, H, eyes) { T.openTo = 1; this.stage = `reading ${book.name} by ${book.by} to the user`; for (let p = 0; p < book.pages.length; p++) { T.text(book.pages[p]); if (p) T.turnPage(); H.eyes = eyes(); this.page = `${book.name}, page ${p + 1}: “${book.pages[p]}”`; this.words.className = 'page'; this.say(book.pages[p]); if (await this.choose(p < book.pages.length - 1 ? { next: 'Next page' } : { done: 'Close the book' }, 60) === 'done') break; } }
  async plants(a) {
    const T = this.things, H = this.hands, before = +this.kept.get('watered') || 0, days = before ? Math.floor((Date.now() - before) / 864e5) : null; this.say(days === null ? 'They could use a drink. Come on.' : days < 1 ? 'Again? We did them today. A tiny bit, then.' : days < 4 ? 'Good timing. They’re just getting thirsty.' : `It’s been ${days} days. They’re going to be so happy.`); this.bring(a); await this.go(a.at); this.look(this.you.body && a.both || a.view); this.stage = 'picking up the watering can';
    const home = PLACES.can.clone(), tilt = { v: 0 }; H.eyes = home; H.leanTo = 38; H.to('right', home.clone().add(V(0, 0.3, 0.02)), 1.1, 'handle'); await this.wait(1.15); this.carry('can', 'right', o => { const f = this.facing; o.position.y -= 0.235; o.rotation.set(0, f - Math.PI / 2, 0); o.rotateZ(-tilt.v); }); H.leanTo = 0; H.to('right', [0.12, -0.34, 0.3], 0.9); await this.wait(0.8);
    const water = async (soil, line) => { H.eyes = soil; H.leanTo = 6; H.to('right', V(this.body.pos('Spine2').x * 0.42 + soil.x * 0.58, 0.98, this.body.pos('Spine2').z * 0.42 + soil.z * 0.58), 0.8); await this.wait(0.8); await this.tween(0.6, k => { tilt.v = 0.62 * k; }); const lip = V(0, 0, 0); T.pour(() => T.can.localToWorld(lip.set(0.262, 0.215, 0)).clone(), soil.y, undefined, true); this.say(line); await this.wait(3.4); T.pour(null); await this.tween(0.5, k => { tilt.v = 0.62 * (1 - k); }); H.leanTo = 0; H.to('right', [0.12, -0.34, 0.3], 0.7); await this.wait(0.7); };
    await water(V(-2.75, 0.48, -2.75), pick(['There you go, gorgeous.', 'This one’s dramatic. If you skip a day it sulks.', 'Slowly. It doesn’t like being rushed.'])); this.stage = 'one plant watered, one to go';
    this.say('And the other one.', false); H.eyes = null; this.bring({ you: [2.2, -2.2, 105] }); await this.go({ x: 2.95, z: -2.05, turn: 150 }); this.look([-0.85, 0.22, 2.7]); await water(V(3.35, 0.48, -2.75), pick(['This is the easy one. It’ll grow anywhere.', 'It has a new leaf. Look.', 'Is it strange that I talk to them?'])); this.kept.set('watered', String(Date.now()));
    H.eyes = null; this.bring(a); await this.go(a.at); this.look(a.view); H.eyes = home; H.leanTo = 38; H.to('right', home.clone().add(V(0, 0.3, 0.02)), 1); await this.wait(1); T.send('can', 0.15); H.free(); H.leanTo = 0; H.eyes = 'you'; this.stage = 'finished watering both plants'; this.say(pick(['Done. They look happier already.', 'All watered. Thank you for helping.'])); this.gesture('face_smile'); await this.wait(4);
  }
  async movie(a) {
    const T = this.things, H = this.hands, kind = await this.kinds(a, 'Movie night. Which one?'), film = FILMS[kind]; this.say(`${film.name}. Come and sit.`); this.bring(a); H.eyes = null; await this.sofa(); const f = this.follow, y = this.you, screen = PLACES.screen; H.eyes = screen; H.leanTo = -2; H.to('right', [0.07, -0.42, 0.24], 0.9, 'loose'); H.to('left', [0.05, -0.41, 0.26], 0.9, 'loose'); T.show(true);
    const see = what => { if (y.body && what === 'screen') { if (y.watching) { y.follow(false); this.turnedTo?.(); } this.wasZoom ??= f.goal.zoom < 0.5 ? null : f.goal.zoom; f.goal.zoom = 0.15; f.goal.pitch = 0.02; f.now.zoom = Math.min(f.now.zoom, 0.6); f.face(-8); f.recentre(); }
      else if (y.body) { y.follow(true); this.saw ??= { watching: false }; this.turnedTo?.(); f.goal = { yaw: Math.round(f.goal.yaw / 6.2832) * 6.2832 - 0.35, pitch: 0.05, zoom: 2.6 }; } else this.look(what === 'screen' ? [Math.PI - 0.5, 0.07, 1.7, [0.75, 0.06, 0]] : a.view); this.seeing = what; this.sharp = what === 'screen' ? screen : null; };
    if (y.body) await this.until(() => y.seated && !y.body.busy, 9); see('screen'); this.hush(true); const c = T.film.c, total = running(film); let t = 0, frame = 0, on = true; this.stage = `watching “${film.name}”. ${film.about}`;
    this.tick = dt => { if (!on) return; t += dt; if ((frame += dt) > 1 / 20) { frame = 0; show(c, film, t); T.film.map.needsUpdate = true; } T.shine.color.setHSL(0.58 + 0.06 * Math.sin(t * 0.7), 0.45, 0.62); };
    this.say(film.name, false); const offers = () => ({ side: this.seeing === 'screen' ? 'Look at her' : 'Watch the screen', pause: on ? 'Pause' : 'Play' }); const remarks = { train: [[26, 'I like that they never say where it’s going.'], [55, 'Oh. It’s beautiful.']], robot: [[24, 'Careful with it, little guy.'], [46, 'I’m not crying. You’re crying.'], [56, 'He found a friend!']], lighthouse: [[27, 'Come on, little boat.'], [50, 'They saw the light.']] }[kind].slice();
    while (t < total) { const got = await this.choose(offers(), 1); if (got === 'side') see(this.seeing === 'screen' ? 'her' : 'screen'); if (got === 'pause') { on = !on; this.stage = `${on ? 'watching' : 'paused in the middle of'} “${film.name}”. ${film.about}`; } if (remarks[0] && t > remarks[0][0]) { this.say(remarks.shift()[1]); H.eyes = 'you'; await this.wait(2.2); H.eyes = screen; } }
    this.tick = null; T.show(false); H.eyes = 'you'; see('her'); this.stage = `just finished watching “${film.name}”. ${film.about}`; this.say({ train: 'I’d get on that train. Would you?', robot: 'I want one. Do you think he’d like it here?', lighthouse: 'All those nights with nobody coming, and it still kept the light on.' }[kind]); if (await this.choose({ again: 'Watch another' }, 30) === 'again') { this.kind = null; await this.movie(a); }
  }
  async draw(a) {
    const T = this.things, H = this.hands, kind = await this.kinds(a, 'Let’s make something. What should I draw?'); this.say(pick([`${SUBJECTS[kind]}. Okay. No laughing.`, `${SUBJECTS[kind]}. I can do that.`])); this.bring(a); H.eyes = null; await this.go(a.at); this.look(this.you.body && a.both || a.view); T.blank(); this.kept.set('drawing', kind);
    const strokes = DRAWINGS[kind](), total = long(strokes), pen = V(0, 0, 0), hold = V(0, 0, 0); H.eyes = pen; T.onSheet(300, 200, pen); H.to('right', T.pencil.position.clone(), 0.8, 'tool'); await this.wait(0.85); this.carry('pencil', 'right', o => { const d = o.position.clone().sub(pen).normalize(); o.quaternion.setFromUnitVectors(V(0, 1, 0), d); o.position.copy(pen); });
    const reach = () => hold.copy(pen).add(V(-0.045, -0.055, -0.085)); H.to('right', reach(), 0.6); this.stage = `drawing ${SUBJECTS[kind].toLowerCase()} on the easel. The user can draw on the same sheet`; this.say('You can add to it. It’s your picture too.'); this.pad.hidden = false; this.mirror(); this.changed(true);
    let n = 0; this.tick = dt => { const was = n; n = Math.min(total, n + dt * 13); const p = sketch(T.sheet.c, strokes, was, n); if (p) T.onSheet(...p, pen); reach(); T.sheet.map.needsUpdate = true; this.mirror(); };
    let said = 0; const lines = ['Hm. Bit wonky. I like it wonky.', 'What do you think, more colour?', 'Nearly there.'];
    while (n < total) { await this.choose({}, 1); if (n / total > (said + 1) / 4 && lines[said]) this.say(lines[said++]); }
    this.tick = null; T.send('pencil', 0.6); H.free(); H.eyes = 'you'; this.stage = `finished drawing ${SUBJECTS[kind].toLowerCase()}. It hangs on the easel`; this.say(pick(['There. Ours. It stays on the easel.', 'Done. I’m keeping this one.'])); if (await this.choose({ again: 'New drawing' }, 90) === 'again') { this.kind = null; this.pad.hidden = true; await this.draw(a); }
  }
  async stretch(a) {
    this.say('Good idea. Come on to the rug.'); this.bring(a); await this.go(a.at); this.look(this.you.body && a.both || a.view); this.hands.eyes = null; const list = [['stretch', 'Arms up, all the way. And breathe.'], ['roll_neck', 'Now your neck. Slowly.'], ['shake_arms', 'Shake it out.'], ['splits', 'Okay, showing off a little. You don’t have to do this one.'], ['push_ups', 'Four push-ups. Count them with me.'], ['yawn', 'And now I’m sleepy. That’s allowed.']];
    for (const [move, line] of list) { this.stage = `stretching: ${move.replace('_', ' ')}`; this.say(line); this.free = true; this.perform(move); if (this.you.body && ['stretch', 'yawn'].includes(move)) this.you.emote(move); await this.wait(1); if (move === 'splits') { await this.wait(3.5); this.perform('REST'); } await this.until(() => !this.body.busy, 16); if (move !== 'yawn' && await this.choose({ next: 'Next one' }, 6) === 'stop') return; } this.free = false; this.stage = 'finished stretching'; this.say('Better. My shoulders thank you.'); await this.wait(3.5);
  }
  async rps(a) {
    const H = this.hands; this.say('Ready? Best of as many as you like.'); this.bring(a); await this.go(a.at); this.look(this.you.body && (this.camera.aspect < 0.8 ? a.tall : a.both) || a.view); H.eyes = 'you'; const score = [0, 0], down = [0.06, -0.3, 0.32], high = [0.06, -0.12, 0.34], last = []; H.to('right', down, 0.6, 'rock');
    for (;;) {
      this.stage = `playing rock paper scissors. Score so far: the user ${score[0]}, you ${score[1]}`; const you = await this.choose(THROWS); this.buttons(); if (!(you in THROWS)) continue;
      // She throws fairly: her pick never depends on this turn's button, only now and then on what they have played before.
      const often = last.length > 3 && Math.random() < 0.35 ? pick(last.slice(-4)) : null, her = often ? Object.keys(BEATS).find(k => BEATS[k] === often) : pick(Object.keys(THROWS)); last.push(you); H.to('right', down, 0.2, 'rock');
      for (const w of ['Rock', 'Paper', 'Scissors']) { this.say(`${w}…`, false); H.to('right', high, 0.2); await this.wait(0.22); H.to('right', down, 0.17); await this.wait(0.2); } H.to('right', [0.08, -0.17, 0.42], 0.18, her); await this.wait(0.35);
      const r = winner(you, her); if (r > 0) score[0]++; if (r < 0) score[1]++; this.say(`${THROWS[her]}. ${r > 0 ? pick(['You win.', 'Ugh. Yours.', 'How? Again.']) : r < 0 ? pick(['That’s mine.', 'I win.', 'Too easy.']) : pick(['Same! Again.', 'Great minds.'])} ${score[0]} to ${score[1]}.`); this.body.mood = r < 0 ? 'playful' : 'smile'; await this.wait(2.2); this.body.mood = 'warm'; H.to('right', down, 0.6, 'rock');
    }
  }

  async pool() { await startPool(this); }
  async darts() { await startDarts(this); }
  async drift() { await startDrift(this); }
  // In the middle of a game she walks to another place. Nobody waits for ever if the way is blocked.
  async stroll({ x, z, turn }) {
    const w = this.you.them, b = this.body; this.spot = null; if (!await this.until(() => !b.busy, 8)) b.interrupt(); let there = false; if (Math.hypot(w.x - x, w.z - z) > 0.12) { w.goTo(x, z, { then: () => { there = true; } }); await this.until(() => there || !w.going, 25); }
    w.halt(); const now = b.base['body.turn'], near = now + ((turn - now + 180) % 360 + 360) % 360 - 180; this.spot = { x: w.x, z: w.z, turn: near }; w.face = near; await this.until(() => Math.abs(near - b.base['body.turn']) < 7, 3);
  }

  // ---- small helpers ----
  tween(s, f) { const from = this.clock; return (async () => { for (;;) { const k = Math.min(1, (this.clock - from) / s); f(k * k * (3 - 2 * k)); if (k === 1) return; await this.wait(0); } })(); }
  async turnTo(turn) { const b = this.body.base, near = b['body.turn'] + ((turn - b['body.turn'] + 180) % 360 + 360) % 360 - 180; if (this.spot) this.spot.turn = near; this.you.them.face = near; await this.until(() => Math.abs(near - b['body.turn']) < 8, 3); }
  gesture(name) { if (!this.body.busy) this.perform(name); }

  // ---- drawing on the same sheet ----
  mirror() { this.pad.getContext('2d').drawImage(this.things.sheet.cv, 0, 0); }
  drawPad() {
    const p = this.pad; let from = null; const at = e => { const r = p.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * SHEET.w, (e.clientY - r.top) / r.height * SHEET.h]; };
    p.onpointerdown = e => { p.setPointerCapture(e.pointerId); from = at(e); e.preventDefault(); }; p.onpointerup = p.onpointercancel = () => { from = null; };
    p.onpointermove = e => { if (!from) return; const to = at(e), c = this.things.sheet.c; c.strokeStyle = '#7a3fa0'; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(...from); c.lineTo(...to); c.stroke(); from = to; this.things.sheet.map.needsUpdate = true; this.mirror(); };
  }

  // ---- asking and clicking ----
  // Takes something the user said. 'begin' when it starts an activity, which she then also answers; 'done' when it was only a word for what they are already doing.
  hear(text) {
    const t = text.toLowerCase().replace(/[’]/g, "'").replace(/[.!?,]+/g, '').trim();
    if (this.on) {
      if (STOPS.test(t)) { this.stop(); return 'done'; }
      const hit = Object.entries(this.offers ?? {}).find(([id, label]) => t === id || t === label.toLowerCase() || t === label.toLowerCase().replace(/^(a|the) /, '')); if (hit) { this.press(hit[0]); return 'done'; }
    }
    const a = asked(text); if (!a || !this.body || !this.ready()) return null; if (a.id === this.on && !a.kind) return null; this.start(a.id, a.kind); return 'begin';
  }
  // [[do: tea]] or [[do: movie robot]] in one of her replies.
  tag(words) { const [id, kind] = words.trim().toLowerCase().split(/[\s,:]+/); if (id === 'dismount') { this.adventure?.riding.dismount(); return; } if (id === 'ride' && this.adventure?.riding.riding) return; if (ACTIVITIES[id] && id !== this.on) this.start(id, kind); }
  listen() {
    this.canvas.addEventListener('pointerdown', () => this.showMenu(false)); addEventListener('keydown', e => { if (e.key === 'Escape' && !this.menu.hidden) { this.showMenu(false); document.getElementById('do')?.focus(); } });
  }

  // ---- every frame ----
  before(dt, posing = false) {
    if (!this.body) return; this.clock += dt; const w = this.you.them, b = this.body;
    for (const x of this.waits.filter(x => x.at <= this.clock)) { this.waits.splice(this.waits.indexOf(x), 1); x.yes(); }
    if (this.on) {
      const s = this.spot; if (s && !b.busy) {
        // Called away or stood up: the activity is over. Otherwise she stays turned to what she is doing.
        if (s.sat ? !s.sat() : w.going || Math.hypot(w.x - s.x, w.z - s.z) > 0.7) { this.stop(null); return; }
        if (!s.sat && w.face === null && this.on !== 'stretch') w.face = s.turn;
      }
      if (w.going && this.saw && this.shot && this.follow.body === b) this.follow.goal.zoom = Math.max(this.follow.goal.zoom, this.shot); // keeps its distance as she walks
      this.tick?.(dt);
    }
    if (!this.you.spot && !w.going && w.face !== null && w.up && !b.busy) w.update(dt, []); // without the user's character, renderer/you.js leaves the last turn to us
    this.hands.before(dt, !!this.on && !posing && !b.busy);
  }
  after(dt) { this.things?.update(dt); this.things?.clear(goneAt({ x: 0, y: 1, z: 4.5 }) > 0.4); }
  // How far off the view should be sharp, when that isn't at her.
  focus(eye) { return this.sharp ? this.sharp.distanceTo(eye) : null; }
  // What they are doing, for her chat.
  describe() { return !this.on ? '' : `You are ${ACTIVITIES[this.on].says}. Right now: ${this.stage}.${this.page ? ` On the page: ${this.page}` : ''}${this.log.length ? ` The last things you said aloud while doing it: ${this.log.filter(l => l.length < 160).map(l => `“${l}”`).join(' ')}` : ''}`; }
}
