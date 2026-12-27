// Chooses which recording of a real person plays: at rest, while she listens, while she talks, and for each gesture or emote.
import { Spring } from './motion.js';
import { plain } from './clips.js';
import { keepTime, dancePulse } from './rhythm.js';
import { SCENES, REST_POOL, CALM, FIDGETS, LISTEN, TALK, SEATED, SEATED_FIDGETS, DANCE_MOOD } from '../scenes.js';

const WALK = 'walk_neutral_01', STRIDE_FROM = 0.6;
const pick = (list, not) => { const l = list.filter(x => x !== not); return (l.length ? l : list)[Math.floor(Math.random() * (l.length || list.length))]; };

export class Acting {
  get free() { return this.loose.x; } // 1 when her feet go where the recording puts them
  constructor(clips) {
    this.main = clips; this.over = clips.again(); this.overW = 0; // `over` moves her upper body while she sits or crouches
    this.mode = null; this.posture = 'stand'; this.scene = null; this.loose = new Spring(); this.last = null; this.since = 0; this.nodAt = 3;
    this.main.start('idle_neutral_01'); this.over.start('idle_breathe_02', { loop: true });
  }
  has(name) { return !!SCENES[name]; }
  // Whether anything here can play this scene.
  can(name) { return !SCENES[name] || SCENES[name].clips.some(c => this.main.list[plain(c)]); }
  // Of these recordings, the ones that are here. The user's own body carries fewer than she does.
  held(names) { const l = names.filter(n => this.main.has(n)); return l.length ? l : names; }

  // Starts a gesture or emote and says how long it lasts. A dance strings together stretches of several recordings, for as long as it is asked to.
  perform(name, pace = 1, forever = false) {
    if (SCENES[name].dance) {
      const s = SCENES[name]; this.mode = 'scene'; this.scene = { ...s, name, t: 0, pace, seconds: forever ? Infinity : s.dance / pace, next: 0 }; return this.scene.seconds;
    }
    const s = SCENES[name], clip = pick(this.held(s.clips), this.last), seated = this.posture !== 'stand' && !s.whole; this.last = clip;
    const player = seated ? this.over : this.main, seconds = this.main.seconds(clip) / pace;
    player.start(clip, { fade: s.fade ?? 0.35, pace }); this.mode = 'scene';
    this.scene = { ...s, name, clip, seated, t: 0, seconds: seconds - (s.end ? 0 : 0.3) }; if (s.end) this.scene.seconds = seconds - 0.02;
    return this.scene.seconds;
  }
  // The next stretch of a dance: 8 to 14 seconds of a recording she hasn't just used, starting on a beat, as it was danced or mirrored.
  stretch(music) {
    const S = this.scene, M = this.main, mood = S.mood && music && DANCE_MOOD[music.mood], pool = this.held(mood || S.clips), clip = pick(pool, this.last), B = M.beatsOf(clip); this.last = clip;
    const span = S.through ? (M.seconds(clip) - B[1] - 0.9) / S.pace : 8 + Math.random() * 6, room = S.through ? 0 : Math.max(0, B.findLastIndex(b => b < M.seconds(clip) - span * S.pace - 1.5)), at = 1 + Math.floor(Math.random() * room);
    // With music, the recording starts as far into its beat as the music is into its own.
    const into = music ? dancePulse(music, B[at + 1] - B[at], S.pace) % 1 : 0;
    M.start(clip + (Math.random() < 0.5 ? '~' : ''), { fade: S.t ? 0.8 : 0.6, from: B[at] + into * (B[at + 1] - B[at]), pace: S.pace }); S.next = S.t + span;
  }
  finish() { if (this.scene?.end) this.posture = this.scene.end; this.scene = null; this.mode = null; }
  // Breaks off a gesture. Sitting down and getting up are always carried through, so she never hangs half way.
  drop() { if (this.scene) this.finish(); }

  // What her face does during a gesture: the look that belongs to this moment of it, or null.
  get face() { const s = this.scene; if (!s?.face) return null; let now = null; const long = s.dance ? 16 : s.seconds; for (const [at, look] of s.face) if (s.t % (s.dance ? long : Infinity) >= at * long) now = look; return now; }

  update(dt, { talking, listening, tone, ahead, moving, still, held, music }) {
    const M = this.main, S = this.scene;
    if (still) { M.update(dt * 0.03); if (this.overW > 0.01) this.over.update(dt * 0.03); return; } // told to freeze
    this.since += dt;
    if (S) { S.t += dt; if (S.t >= S.seconds) this.finish(); else if (S.dance) { if (S.t >= S.next) this.stretch(music); const p = M.current; if (music && !p.loop) p.pace = keepTime(music, ...M.beatAt(p.name, p.t), S.pace); } }
    if (!this.scene) {
      const walking = this.posture === 'stand' && Math.abs(ahead) > (this.mode === 'walk' ? 0.32 : 0.36) && Math.abs(ahead) > moving * 0.75;
      const mode = walking ? 'walk' : this.posture === 'stand' && talking ? `talk-${tone}` : this.posture !== 'stand' ? this.posture : held ? 'calm' : listening ? 'listen' : 'rest';
      const cur = M.current, left = cur.loop ? 1e9 : (M.seconds(cur.name) - cur.t) / (cur.pace || 1), changed = mode !== this.mode;
      // A change of tone waits for a moment, so she doesn't cut from one gesture into another.
      const wait = changed && mode.startsWith('talk') && this.mode?.startsWith('talk') && this.since < 4;
      if ((changed && !wait) || left < 0.5) {
        const was = this.mode; this.mode = mode; this.since = 0;
        if (mode === 'walk') M.start(WALK, { fade: 0.3, loop: true, from: STRIDE_FROM });
        else if (mode === 'crouch') M.start('crouch_idle', { fade: 0.3, loop: true });
        else if (mode === 'sit') M.start(Math.random() < 0.15 && !changed ? pick(SEATED_FIDGETS, this.last) : pick(SEATED, cur.name), { fade: changed ? 0.3 : 0.6 });
        else if (mode.startsWith('talk')) { const n = pick(TALK[tone] ?? TALK.calm, cur.name), room = M.seconds(n) - 7; M.start(n, { fade: 0.5, from: changed ? Math.random() * Math.max(0, room) : 0 }); }
        else if (mode === 'calm') M.start(CALM.includes(cur.name) ? CALM.find(n => n !== cur.name) : CALM[0], { fade: 0.4 });
        else if (mode === 'listen') M.start(pick(LISTEN, cur.name), { fade: 0.7 });
        else { // at rest: mostly quiet standing, and now and then a small habit
          const n = !changed && Math.random() < 0.3 && !FIDGETS.includes(cur.name) ? pick(FIDGETS, this.last) : pick(REST_POOL, cur.name); if (FIDGETS.includes(n)) this.last = n;
          M.start(n, { fade: was?.startsWith('talk') ? 0.9 : 0.6 });
        }
      }
      if (this.mode === 'walk') M.current.pace = ahead / (M.list[WALK][3] / M.seconds(WALK));
      // Sitting or crouching, her arms and head do the talking.
      if (this.posture !== 'stand' && talking) { const o = this.over.current; if (!this.overTalk || this.over.seconds(o.name) - o.t < 0.5) { const n = pick(TALK[tone] ?? TALK.calm, o.name); this.over.start(n, { fade: 0.5, from: this.overTalk ? 0 : Math.random() * 6 }); } this.overTalk = true; }
      else this.overTalk = false;
    }
    const s = this.scene, near = (a, b, r) => a + (b - a) * Math.min(1, dt * r);
    this.overW = near(this.overW, (s?.seated || (this.posture !== 'stand' && this.overTalk)) ? 1 : 0, 6);
    this.loose.to((s && !s.seated && s.feet !== 'still') || this.mode === 'walk' || this.posture !== 'stand' ? 1 : 0, 13, 1, dt);
    M.update(dt); if (this.overW > 0.01) this.over.update(dt);
  }
}
