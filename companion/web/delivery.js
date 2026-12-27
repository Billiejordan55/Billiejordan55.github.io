// How each line is said. The voice reads the words, and these set its speed and the pause before it, so a kind word
// is slower than a joke. Worked out from the face she is making, the words and the punctuation.
const FACES = { sad: 'soft', concerned: 'soft', sleepy: 'soft', shy: 'soft', warm: 'soft', laugh: 'bright', playful: 'bright', surprised: 'bright', excited: 'bright', wink: 'bright' };
const SOFT = /\b(?:sorry|miss(?:ed)? you|rough|hurts?|sad|lonely|tired|hard day|i’?'?m here|take your time|breathe|goodnight|sleep well|it’?'?s okay)\b/i;
const BRIGHT = /!|\b(?:haha|hah|ooh|yay|wow|guess what|no way)\b/i;
export const RATES = { soft: 0.9, plain: 0.98, bright: 1.05 };

export const moodOf = tag => FACES[/^face_(\w+)$/.exec(tag)?.[1]] ?? null;
// What the words say wins over the face, which may have been put on for the line before.
export const feeling = (text, mood) => SOFT.test(text) ? 'soft' : BRIGHT.test(text) ? 'bright' : mood ?? 'plain';

// {rate, gapBeforeMs} for a line, given the line before it, if any.
export function delivery(text, { before = null, mood = null } = {}) {
  const f = feeling(text, mood); let rate = RATES[f], gap = 0;
  if (/^\S{1,8}(?:\s\S{1,8})?…|\.\.\./.test(text)) rate -= 0.04; // trailing off
  if (before) gap = /(?:…|\.\.\.)["”’)]*$/.test(before) ? 450 : /[?？؟]["”’)]*$/.test(before) ? 280 : 160;
  if (f === 'soft') gap *= 1.4;
  return { rate: Math.round(rate * 100) / 100, ...(gap && { gapBeforeMs: Math.round(gap) }) };
}
