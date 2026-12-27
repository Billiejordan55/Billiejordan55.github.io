// Keeps a spoken conversation going: one press turns it on, and she listens again after each answer until it is turned off.
import { explainMic } from './voice.js';
import { nameOf } from './language.js';

const QUIET_LIMIT = 10 * 60 * 1000; // an open microphone nobody is using turns itself off

export class Talk {
  // engines: ways to listen (Ears), best first. voice(): her Voice, if any. blocked(): true while listening should wait.
  // send(words): a finished turn. draft(words): what has been heard so far. show(): the state below has changed.
  constructor(engines, { voice, blocked, send, draft, show }) {
    Object.assign(this, { engines, voice, blocked, send, draft, show });
    this.on = false; this.message = ''; this.turn = 0; this.answering = false; this.heardAt = this.pressedAt = 0;
    for (const e of engines) {
      e.onWords = w => { this.heardAt = Date.now(); if (!e.cancelled) this.draft(w); };
      e.onDone = w => {
        if (w) { this.send(w); return; }
        if (this.on && Date.now() - this.heardAt > QUIET_LIMIT) this.off('The microphone turned off after ten quiet minutes.'); else this.resume();
      };
      e.onState = (state, reason) => { if (state === 'idle') this.failed(reason, e); this.show(); };
    }
  }
  get ears() { return this.engines[0] ?? null; }
  get speaking() { const v = this.voice(); return !!v && v.state !== 'idle'; }
  get status() {
    if (!this.on) return this.message;
    if (this.ears?.state === 'listening') return 'Listening…';
    if (this.ears?.state === 'starting') return 'Starting the microphone…';
    return this.speaking ? 'Speaking…' : this.answering ? 'Thinking…' : '';
  }
  off(message = '') { this.on = false; clearTimeout(this.timer); this.message = message; this.show(); }

  // The Talk button. Must be called straight from the click.
  press() {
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
    this.timer = setTimeout(() => { if (this.on && this.ears?.state === 'idle' && !this.answering && !this.speaking && !this.blocked()) this.listen(); }, 250);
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
      // Refused at once, with nothing asked: use the other way while the press still counts.
      if (Date.now() - this.pressedAt < 1500) this.listen(); else this.off('Talk can’t stay on in this browser. Press it for each turn.');
      return;
    }
    if (code === 'unavailable') this.engines.shift();
    this.off(explainMic(code));
  }
}
