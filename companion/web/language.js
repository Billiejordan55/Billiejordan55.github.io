// Which language she writes, speaks and listens in. She follows the user unless they ask for one to be kept.

// A clean language code such as "es" or "pt-BR", or null when it isn't one.
export function code(value) {
  try { const [c] = Intl.getCanonicalLocales(String(value).trim()); return c && !/^(und|auto)\b/.test(c) && nameOf(c) !== c ? c : null; } catch { return null; }
}
export function nameOf(c) { try { return new Intl.DisplayNames('en', { type: 'language' }).of(c); } catch { return c; } }
const base = c => c.split('-')[0];

// The language for the microphone: with the viewer's own region where they have one, or null for their usual language.
export function hearing(c, own = globalThis.navigator?.languages ?? []) {
  if (!c || (own[0] && base(own[0]) === base(c))) return null;
  return own.find(l => base(l) === base(c) && l.includes('-')) ?? c;
}

// Writing that puts no spaces between words.
export const UNSPACED = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}ー\\p{Script=Thai}\\p{Script=Lao}\\p{Script=Khmer}\\p{Script=Myanmar}';

export const languageRules = kept => `Language: ${kept ? `they have asked you to speak ${nameOf(kept)} [${kept}]. Keep to it, whatever language they write in, until they ask for another.` : 'write in the language of their latest message, and change when they do. A name, a loanword or a quoted phrase is not a change of language.'}
- Begin every reply with [[in: code]], the code of the language you are writing in, such as [[in: en]], [[in: es]], [[in: pt-BR]] or [[in: zh-Hans]].
- When they ask you to speak a language from now on, switch in this reply and end it with [[language: code]]. To go back to following theirs, [[language: auto]]. Asking what something means, or for a translation, is not a request to switch.
- You are the same person in every language: same personality, memories and way of being with them. Write as a native speaker would, not as a translation. Use the forms for a woman when you speak of yourself, and the familiar or polite "you" that suits the two of you.
- Your personality, notes and memories may be in another language than the one you are speaking. Use them all the same. Movement tags stay exactly as listed.
These tags are never shown.`;
