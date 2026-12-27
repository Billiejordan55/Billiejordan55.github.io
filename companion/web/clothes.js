// Her outfits in words: what she is wearing, what she could change into, and the requests that make her change.
// The clothes themselves are in renderer/wardrobe.js. Names, prices and `words` (what people call each one) are in goods.js.
import { GOODS, slotOf } from './goods.js';

export const FIRST_OUTFIT = 'brocade';
const all = () => Object.values(GOODS).filter(g => g.kind === 'outfit');
export const hasOutfit = (wallet, id) => GOODS[id]?.kind === 'outfit' && (GOODS[id].price === 0 && !GOODS[id].reward || wallet.owns(id));
// Nothing chosen means the jacket she arrived in.
export const outfitOf = ids => ids.findLast(id => slotOf(id) === 'outfit' && GOODS[id]) ?? FIRST_OUTFIT;
// Some places have clothes of their own, which she changes into on arriving. They give way as soon as something else is chosen, and are never saved.
let trip = null;
export const packFor = (id, ids = []) => { trip = id ? { id, instead: outfitOf(ids) } : null; };
export const outfitNow = ids => trip && outfitOf(ids) === trip.instead ? trip.id : outfitOf(ids);
// Puts an outfit to use. False if it isn't theirs yet.
export function putOn(wallet, id) {
  if (!wallet.ready || !hasOutfit(wallet, id)) return false;
  if (id === FIRST_OUTFIT) { const on = outfitOf(wallet.using); return on === FIRST_OUTFIT || wallet.use(on, false); }
  if (!wallet.owns(id)) wallet.buy(id, 0); // a free one
  return wallet.use(id);
}

const flat = t => t.toLowerCase().replace(/[’']/g, '').replace(/t[- ]shirt/g, 'tshirt').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const ASK = /^(?:(?:hey|ok|okay|so|now|mira|please|can you|could you|would you|will you|i want you to|id like you to|id love you to|lets see you|go|and|just|then) )*(?:(?:put|try|throw|pop) on|wear|(?:get )?chang(?:e|ed) (?:back )?(?:in)?to|get into|switch (?:back )?to|dress up in) (?:(?:on|the|your|that|those|a|an|some|my|new|nice) )*(.+?)(?: (?:on|again|back|now|for me|please|instead|today|tonight|outfit|clothes|then|mira))*$/;
const PUT = /^(?:(?:please|can you|could you) )*put (?:the |your |that )?(.+?) (?:back )?on(?: (?:please|now|again|for me))*$/;
// A plain request such as “wear the dress”. Anything less plain is left to her. Returns an outfit's id, or null.
export function outfitNamed(text) {
  const t = flat(text), said = (t.match(PUT) ?? t.match(ASK))?.[1]; if (!said) return null;
  return all().find(g => [flat(g.name), ...g.words.map(flat)].includes(said))?.id ?? null;
}

// What her instructions say about her clothes. She can only change into what is theirs.
export function clothesRules(wallet, now = outfitNow(wallet.using)) {
  const mine = all().filter(g => g.id !== now && hasOutfit(wallet, g.id)), rest = all().filter(g => !g.reward && !hasOutfit(wallet, g.id)), on = now === FIRST_OUTFIT ? wallet.using.map(id => GOODS[id]).find(g => g?.kind === 'jacket')?.tell : null;
  return `Your clothes: you are wearing ${on ?? GOODS[now].tell}. This is what the user sees now, whatever was said about clothes earlier. In your wardrobe: ${mine.map(g => `${g.tell} [${g.id}]`).join('; ') || 'nothing else yet'}. When they ask you to change into one of these, or agree when you suggest it, say something short and end your reply with [[wear: its id]], such as [[wear: ${mine[0]?.id ?? FIRST_OUTFIT}]]. You change in a moment and out of sight, so never describe undressing. Don't use the tag when they only mention clothes, or for what you already have on. The tag is never shown.${rest.length ? ` In the store and not yours yet: ${rest.map(g => g.tell).join('; ')}. If they ask for one, say it's in the store, for play coins. Never push them to get it.` : ''} You have no other clothes. If they ask for something else, say you don't have it and offer something you do have.`;
}
