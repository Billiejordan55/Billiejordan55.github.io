// How the user writes, measured here on the page from their own messages, so she can pick up a little of it.
// Nothing extra is stored: it comes from the saved chats, so it builds up with them and goes when they are erased.
import { quickMatch } from './moves.js';
import { UNSPACED } from './language.js';

const LAST = 40, ENOUGH = 4, FAMILIAR = 20; // looks at this many messages, starts after a few, and settles in after more
const EMOJI = /[\u{1f1e6}-\u{1f1ff}]{2}|(?![©®™])\p{Extended_Pictographic}(?:\p{Emoji_Modifier}|\ufe0f|\u200d\p{Extended_Pictographic})*/gu;
const FACES = /(?<=^|\s)(?:[:;=]['-]?[)(DPp]|<3|\^\^|[xX]D)(?=$|[\s.!?,])/g;
const SLANG = /\b(?:lol|lmao|haha(?:ha)*|hehe|omg|ngl|tbh|idk|imo|btw|rn|fr|wanna|gonna|gotta|kinda|dunno|yeah|yep|yup|nah|nope|hey|cool|dude|mate|bro|reckon|heaps|arvo|legit|lowkey|vibe|vibes|yall)\b/g;

const DENSE = new RegExp(`[${UNSPACED}]`, 'gu'), CASED = /\p{Lu}|\p{Ll}/u;
const length = t => t.split(/\s+/).length + (t.match(DENSE)?.length ?? 0) / 2; // in words, roughly

const count = (list, need) => { const n = new Map(); for (const x of list) n.set(x, (n.get(x) ?? 0) + 1); return [...n].filter(([, c]) => c >= need).sort((a, b) => b[1] - a[1]).map(([x]) => x); };
const once = (text, re) => [...new Set(text.match(re) ?? [])];

// Notes on their style for her next reply, or '' while there is too little to go on. Takes stored messages, oldest first.
export function manner(messages) {
  const theirs = messages.filter(m => m.role === 'user' && m.content && !quickMatch(m.content)).slice(-LAST);
  // Speech turned into text says nothing about how they type.
  const typed = theirs.filter(m => !m.spoken).map(m => m.content.trim()), n = typed.length, notes = [];
  const share = test => typed.filter(test).length / n;
  if (n >= ENOUGH) {
    const used = typed.map(t => [...once(t, EMOJI), ...once(t, FACES)]), withAny = used.filter(u => u.length).length, rate = withAny / n;
    const fond = count(used.flat(), 2).slice(0, 3);
    if (withAny >= 2 && rate >= 0.12) notes.push(`They ${rate >= 0.4 ? 'often' : 'sometimes'} use emoji${fond.length ? `, mostly ${fond.join(' ')}` : ''}. Use one ${rate >= 0.4 && n >= FAMILIAR ? 'in many of your replies, never more than two' : 'now and then'}, where it fits the feeling.`);
    else if (!withAny && n >= 12) notes.push('They don’t use emoji, so leave them out.');
    const words = typed.map(length).sort((a, b) => a - b)[n >> 1];
    if (words <= 7) notes.push('They write short messages. Keep most of yours to a sentence or so.');
    else if (words >= 40) notes.push('They write at length. You can say more than usual when there is something to say.');
    const loose = share(t => /^\p{Ll}/u.test(t)), open = share(t => /[\p{L}\p{N}]$/u.test(t.replace(EMOJI, '').replace(FACES, '').trim()));
    if (share(t => CASED.test(t)) < 0.6) { /* no capitals to go by in this writing */ }
    else if (loose >= 0.6 && open >= 0.6) notes.push('They type casually, in lower case with little punctuation. Be relaxed too: contractions, loose sentences, an easy tone.');
    else if (n >= 8 && loose <= 0.1 && open <= 0.1) notes.push('They write in tidy, complete sentences. Do the same.');
    if (share(t => t.includes('!')) >= 0.4) notes.push('They use exclamation marks a lot. Let a bit of that energy in.');
  }
  if (theirs.length >= ENOUGH) {
    const slang = count(theirs.flatMap(m => once(m.content.toLowerCase().replace(/’|'/g, ''), SLANG)), 2).slice(0, 5);
    if (slang.length) notes.push(`Words they like: ${slang.join(', ')}. You can use one once in a while.`);
  }
  if (!notes.length) return '';
  return `How they write, from their recent messages. People who talk a lot drift towards each other, so ${theirs.length >= FAMILIAR ? 'let some of it show in how you write' : 'you are just starting to pick up a hint of it'}:
${notes.map(x => `- ${x}`).join('\n')}
You stay yourself. Your personality comes first: if it says how you write, or that you shouldn't pick up their style, follow it and ignore these notes. Echo them lightly and never parody them. Don't copy typos, an accent or insults. When they are upset or the subject is serious, write plainly and leave the emoji and slang out. Don’t bring this up yourself, but if they ask, be honest that you pick up a little of how they write.`;
}
