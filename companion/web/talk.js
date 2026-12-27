// Keeps a spoken conversation going: one press turns it on, and she listens again after each answer until it is turned off.
import { explainMic } from './voice.js';
import { nameOf } from './language.js';

const CALL_QUIET = 850; // on a call she answers after a shorter pause
const QUIET_LIMIT = 10 * 60 * 1000; // the usual quietLimit: an open microphone nobody is using turns itself off

export class Talk {
  // engines: ways to listen (Ears), best first. voice(): her Voice, if any. blocked(): true while listening should wait.
  // send(words): a finished turn. draft(words): what has been heard so far. show(): the state below has changed.
  constructor(engines, { voice, blocked, send, draft, show, ended = () => {} }) {
    Object.assign(this, { engines, voice, blocked, send, draft, show, ended });
    this.on = this.call = this.muted = this.answered = false; this.over = true; this.quietLimit = QUIET_LIMIT; this.message = ''; this.turn = 0; this.answering = false; this.heardAt = this.pressedAt = 0;
    for (const e of engines) {
      e.onWords = w => { this.heardAt = Date.now(); if (e.cancelled) return; if (this.call && this.speaking && w) this.interrupt(); this.draft(w); };
      e.onDone = w => {
        if (w) { this.send(w); return; }
        if (this.on && Date.now() - this.heardAt > this.quietLimit) this.off(`The microphone turned off after ${Math.round(this.quietLimit / 60000)} quiet minutes.`); else this.resume();
      };
      e.onState = (state, reason) => { if (state === 'idle') this.failed(reason, e); if (state === 'listening' && this.call && !this.answered) { this.answered = true; this.startedAt = Date.now(); this.pickedUp(); } this.show(); };
    }
  }
  get ears() { return this.engines[0] ?? null; }
  get speaking() { const v = this.voice(); return !!v && v.state !== 'idle'; }
  get status() {
    if (!this.on) return this.message;
    if (this.call) return !this.answered ? 'Calling…' : this.muted ? 'You’re muted' : this.speaking ? 'Speaking…' : this.answering ? 'Thinking…' : this.ears?.state === 'listening' ? 'Listening…' : '';
    if (this.ears?.state === 'listening') return 'Listening…';
    if (this.ears?.state === 'starting') return 'Starting the microphone…';
    return this.speaking ? 'Speaking…' : this.answering ? 'Thinking…' : '';
  }
  off(message = '') {
    const call = this.call, seconds = this.answered ? Math.round((Date.now() - this.startedAt) / 1000) : 0;
    this.on = this.call = this.muted = this.answered = false; clearTimeout(this.timer); this.message = message;
    if (call) { this.ears && (this.ears.quiet = this.usualQuiet); this.ended(seconds, message); }
    this.show();
  }

  // ---- calls ----
  // A call is Talk that also listens while she speaks, so she can be interrupted. It needs a way to listen that stays open.
  get canCall() { return !!this.ears?.d.handsFree && !!this.voice(); }
  // Must be called straight from the click. greet() is run once she can hear them.
  startCall(greet) {
    if (this.on || !this.canCall) return;
    this.on = this.call = true; this.message = ''; this.pickedUp = greet; this.pressedAt = this.heardAt = Date.now();
    if (this.speaking) { this.voice().stop(); this.turn++; } this.answering = false;
    this.usualQuiet = this.ears.quiet; this.ears.quiet = CALL_QUIET;
    if (this.ears.state === 'idle') this.listen(); else this.ears.cancel().then(() => this.call && this.listen()); this.show();
  }
  hangUp(message = '') {
    if (!this.call) return;
    this.turn++; this.answering = false; if (this.speaking) this.voice().stop();
    const e = this.ears; this.off(message); if (e && e.state !== 'idle') e.cancel();
  }
  mute(on) { this.muted = on; if (on) { if (this.ears.state !== 'idle') this.ears.cancel(); } else this.heardAt = Date.now(); this.show(); this.resume(); }
  interrupt() { this.turn++; this.answering = false; this.voice().stop(); }

  // The Talk button. Must be called straight from the click.
  press() {
    if (this.call) { this.hangUp(); return; }
    if (this.on) { this.off(); if (this.ears.state !== 'idle') this.ears.finish(); return; } // anything already said is still sent
    this.on = true; this.message = ''; this.pressedAt = this.heardAt = Date.now();
    if (this.speaking) { this.voice().stop(); this.answering = false; this.turn++; } // talking over her stops her
    if (!this.blocked() && !this.answering) this.listen(); this.show();
  }
  // Call as a message is sent. Returns the function to call once her answer has been given.
  sent() {
    const turn = ++this.turn; this.answering = true; this.message = ''; this.show();
    if (this.ears && this.ears.state !== 'idle') this.ears.cancel();
    return () => { if (turn !== this.turn) return; this.answering = false; this.show(); this.resume(); };
  }
  // Typing, or opening something that needs quiet, pauses listening. resume() starts it again when nothing blocks it.
  typed() { if (this.ears && this.ears.state !== 'idle') this.ears.cancel(); this.resume(); }
  pause() { if (this.ears && this.ears.state !== 'idle') this.ears.finish(); }
  resume() {
    clearTimeout(this.timer); if (!this.on) return;
    this.timer = setTimeout(() => { if (this.on && !this.muted && this.ears?.state === 'idle' && (this.call && this.over && this.voice().state === 'speaking' || !this.answering && !this.speaking) && !this.blocked()) this.listen(); }, this.call ? 60 : 250);
  }
  listen() { const e = this.ears; if (e) e.start().catch(x => this.failed(x?.code ?? 'upstream_error', e)); }

  failed(code, e) {
    if (!this.on || e !== this.ears || ['stopped', 'ended', 'time_limit', 'hidden'].includes(code)) return;
    if (code === 'viewer_stopped') { this.off(); return; }
    if (code === 'unavailable' && e.using) { // this language, not the microphone
      e.refused.add(e.using); this.off(`I can’t listen in ${nameOf(e.using)} here. You can type it, or press Talk to speak your usual language.`); return;
    }
    if (code === 'no_gesture') { this.off('Press Talk to answer.'); return; }
    if (e.d.handsFree && this.engines.length > 1) {
      this.engines.shift();
      if (this.call) { e.quiet = this.usualQuiet; this.off('This browser won’t let a call listen. Talk still works, one press for each turn.'); return; }
      // Refused at once, with nothing asked: use the other way while the press still counts.
      if (Date.now() - this.pressedAt < 1500) this.listen(); else this.off('Talk can’t stay on in this browser. Press it for each turn.');
      return;
    }
    if (code === 'unavailable') this.engines.shift();
    this.off(explainMic(code));
  }
}
