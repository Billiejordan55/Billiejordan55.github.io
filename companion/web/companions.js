// Who the user can be with: Mira, who is ready-made, and characters they make themselves (create.js), each in a slot of their own.
// The first FREE of these cost nothing and the slots after that are locked. The lock is only for show until there are payments: it runs on the page, so a real one has to be checked by a server.
import { DEFAULTS } from './prompts.js';
import { tidy, describe, YOUNGEST, OLDEST } from './looks.js';

export const FREE = 2;
export const TRIAL = true; // while there are no payments, “Unlock” opens a slot for nothing. Set to false once there is something to pay with.
export const FIRST = 'mira';
export const SLOTS = ['own1', 'own2', 'own3', 'own4', 'own5'];
const MIRA = { id: FIRST, name: DEFAULTS.name, role: 'The night owl', about: 'Warm, quick and a little dry. Likes films, odd facts and conversations that run too late.', personality: DEFAULTS.personality };
// Everyone there is now: Mira, then whoever this user has made. bring() keeps it up to date.
export const COMPANIONS = { mira: MIRA };
export const isPaid = id => [FIRST, ...SLOTS].indexOf(id) >= FREE;
export const isOpen = (id, unlocked = []) => id === FIRST || SLOTS.includes(id) && (!isPaid(id) || unlocked.includes(id));
export const emptySlot = () => SLOTS.find(id => !COMPANIONS[id]) ?? null;

const text = (t, max) => typeof t === 'string' ? t.replace(/\s+/g, ' ').trim().slice(0, max) : '';
export const ageOf = n => Math.min(OLDEST, Math.max(YOUNGEST, Math.round(+n) || YOUNGEST + 7));
// A character as it is saved, with anything out of place put right. Null if it isn't one.
export function character(c) {
  if (!c || typeof c !== 'object' || !text(c.name, 40)) return null;
  // `now` is what they have become since, by being asked in chat; `personality` stays what they were made with.
  return { name: text(c.name, 40), age: ageOf(c.age), personality: text(c.personality, 4000) || DEFAULTS.personality, ...(text(c.now, 4000) && { now: text(c.now, 4000) }), look: tidy(c.look), at: Number.isFinite(c.at) ? c.at : 0 };
}
// Takes in the user's characters as saved, { own1: {…} }.
export function bring(made) {
  for (const id of SLOTS) {
    const c = character(made?.[id]); if (!c) { delete COMPANIONS[id]; continue; }
    const looks = describe(c.look, c.age); COMPANIONS[id] = { ...c, id, looks, role: 'Made by you', about: `${looks[0].toUpperCase()}${looks.slice(1)}.`, hello: `I’m ${c.name}. It’s good to finally be here. So, what should I know about you first?` };
  }
}
export const madeOnes = () => Object.fromEntries(SLOTS.filter(id => COMPANIONS[id]).map(id => [id, character(COMPANIONS[id])]));

// Where a companion's own things are kept. Mira has the plain names, so what was saved before there were others is still hers.
export const own = (name, id) => id === FIRST ? name : `${name}-${id}`;
// Theirs alone; everything else in the person document belongs to the user, whoever they are with.
export const THEIRS = ['name', 'personality', 'voice', 'before'];
