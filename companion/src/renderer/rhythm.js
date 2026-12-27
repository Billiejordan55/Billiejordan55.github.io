// Fits a dance to the music. `music` is { bpm, beat, energy, mood }: beat counts up through the track, 12.5 is halfway through beat 12.

// Dance beats for each beat of the music: every beat, every second one or two to a beat, whichever is closest to the pace it was danced at.
const fit = (music, gap, pace) => [0.25, 0.5, 1, 2].reduce((a, b) => { const off = r => Math.abs(Math.log(music.bpm / 60 * r * gap / pace)); return off(b) < off(a) ? b : a; });
// Where the dance should be, in dance beats.
export const dancePulse = (music, gap, pace = 1) => music.beat * fit(music, gap, pace);
// The pace that brings her onto the beat. `at` is where she is in dance beats, `gap` how long one of them lasts at her own pace.
export function keepTime(music, at, gap, pace = 1) {
  const r = fit(music, gap, pace); let off = (music.beat * r - at) % 1; off -= Math.round(off);
  return Math.min(1.7, Math.max(0.55, (music.bpm / 60 * r + off * 1.6) * gap));
}
