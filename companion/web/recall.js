// Finding old chats again. Everything here runs on the page, so looking something up costs nothing.
import { UNSPACED } from './language.js';
const DAY = 864e5;
const COMMON = new Set(`a about actually after again ago all also always am an and any anything are as ask at be because been before being big bit but by came can come could day did do does doing done dont each else even ever every everything few feel find first for from fun get getting give go going gonna good got great had has have having he hello help her here hers hey hi him his how i id if ill im in into is it its ive just kind know last later let like little long look lot made make many may maybe me mean might mind mine more most much must my myself need never new nice no not nothing now of off oh ok okay on once one only or other our out over own people please pretty put quite rather really recall remember right said same say saying says see she should so some someone something still stuff such sure take talk talked talking tell than thank thanks that thats the their them then there these they theyre thing things think this those though thought time to today told tomorrow tonight too try two up us use user very want wanted was way we well went were what whats when where which while who why will with without wont would wow yeah yes yesterday yet you your youre yours`.split(' '));

const RUN = new RegExp(`^[${UNSPACED}\\p{M}]+$`, 'u'), PIECES = new RegExp(`[${UNSPACED}\\p{M}]+|[\\p{L}\\p{M}\\p{N}]+?(?=[${UNSPACED}]|[^\\p{L}\\p{M}\\p{N}]|$)`, 'gu');
// Languages written without spaces are matched on neighbouring pairs of characters.
const pairs = w => RUN.test(w) && w.length > 2 ? Array.from({ length: w.length - 1 }, (_, i) => w.slice(i, i + 2)) : [w];

// Words worth matching on, cut back so that "hiking", "hiked" and "hikes" meet.
export function words(text) {
  return (String(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').normalize('NFC').match(PIECES) ?? []).flatMap(pairs).filter(w => w.length > 1 && !COMMON.has(w)).map(w => {
    if (w.length < 4) return w;
    const cut = w.replace(/ies$/, 'y').replace(/(?<=..[^s])(ing|ed|es|s)$/, '');
    return cut === w ? w.replace(/(?<=...)e$/, '') : cut.replace(/([^aeiouls])\1$/, '$1').replace(/(?<=..)e$/, '');
  });
}

const ASKING = /\b(remember|recall|remind me|last time|told you|tell you|mention(ed)?|we (talk|spoke|said|discuss)\w*|you said|i said|the other (day|night))\b/i;

// The items (each with a `text`) that share the most telling words with what was said, best first.
export function related(said, items, most = 3) {
  const wanted = [...new Set(words(said))], asking = ASKING.test(said); if (!wanted.length || !items.length) return [];
  const bags = items.map(i => new Set(words(i.text))), seen = new Map(wanted.map(w => [w, bags.filter(b => b.has(w)).length]));
  return items.map((item, n) => {
    const hits = wanted.filter(w => bags[n].has(w)), rare = hits.some(w => seen.get(w) <= Math.max(2, items.length * 0.08));
    return { item, n, score: hits.length > 1 || rare || (asking && hits.length) ? hits.reduce((s, w) => s + Math.log(1 + items.length / seen.get(w)), 0) : 0 };
  }).filter(r => r.score > 0).sort((a, b) => b.score - a.score || b.n - a.n).slice(0, asking ? most + 2 : most).map(r => r.item);
}

// Whether some text is about a fact the user wants forgotten: a name they share, or two telling words.
export function about(fact) {
  const names = new Set((fact.match(/(?<=\S\s+)\p{Lu}[\p{L}’'-]+/gu) ?? []).flatMap(words)), all = new Set(words(fact));
  return text => { const has = [...new Set(words(text))].filter(w => all.has(w)); return has.length > 1 || has.some(w => names.has(w) || all.size === 1); };
}

// The part of a long message around the first word that matters.
export function clip(text, max, near = '') {
  const t = text.replace(/\s+/g, ' ').trim(); if (t.length <= max) return t;
  const wanted = new Set(words(near)), hit = wanted.size ? [...t.matchAll(/\S+/g)].find(m => words(m[0]).some(w => wanted.has(w))) : null;
  const from = Math.max(0, Math.min(t.length - max, (hit?.index ?? 0) - max / 3 | 0));
  return `${from ? '…' : ''}${t.slice(from, from + max).trim()}${from + max < t.length ? '…' : ''}`;
}

export const isoDay = t => new Date(t).toLocaleDateString('en-CA');
export const dayStart = iso => new Date(`${iso}T00:00`).getTime();
export const dateOf = t => new Date(t).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', ...(new Date(t).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
// "today", "3 days ago", "in 2 days", counted in calendar days.
export function away(t, now = Date.now()) {
  const d = Math.round((dayStart(isoDay(t)) - dayStart(isoDay(now))) / DAY), n = Math.abs(d);
  if (n < 2) return ['yesterday', 'today', 'tomorrow'][d + 1];
  const [count, unit] = n < 14 ? [n, 'days'] : n < 60 ? [Math.round(n / 7), 'weeks'] : n < 700 ? [Math.round(n / 30.4), 'months'] : [Math.round(n / 365), 'years'];
  return d < 0 ? `${count} ${unit} ago` : `in ${count} ${unit}`;
}

// ---- dates that come round every year, kept as "MM-DD" ----
export const validDay = d => { const [, m, n] = /^(\d\d)-(\d\d)$/.exec(d ?? '') ?? []; return !!m && +m >= 1 && +m <= 12 && +n >= 1 && +n <= new Date(2024, +m, 0).getDate(); };
// The start of the nearest one, whether just gone or coming up. 29 February falls on the 28th in other years.
export function nearest(day, now = Date.now()) {
  const [m, d] = day.split('-').map(Number), y = new Date(now).getFullYear();
  return [y - 1, y, y + 1].map(y => new Date(y, m - 1, Math.min(d, new Date(y, m, 0).getDate())).getTime()).sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0];
}
export const dayName = (day, locale) => new Date(2024, +day.slice(0, 2) - 1, +day.slice(3)).toLocaleDateString(locale, { day: 'numeric', month: 'long' });
