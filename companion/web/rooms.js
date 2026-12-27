import { ROOMS } from './renderer/room.js';

// The rooms of her apartment: going to one together, and what she knows about them. The rooms themselves are in renderer/room.js.
// her, you: where each ends up, as [x, z, the way they face in degrees]. alone: the way she faces when the user has no body, so the camera has the best of the room behind her.
export const SPOTS = {
  living: { to: 'the living room', her: [0, 0, 0], you: [-0.55, 1.7, 180], alone: 0, about: 'the living room, with the sofa at the big window, the bookshelves, the rug and the pink neon sign' },
  kitchen: { to: 'the kitchen', her: [0.1, 6.85, 150], you: [0.95, 5.55, -15], alone: 180, about: 'the kitchen, behind the counter: a long island with three stools under warm lamps, a wooden table for four, green tiles, the oven and a big fridge, and the front door' },
  bedroom: { to: 'the bedroom', her: [-5.75, 0.85, 40], you: [-4.75, 1.9, 200], alone: 0, about: 'the bedroom: a wide bed with a dark red blanket, a neon moon over it, its own window on the city, an open wardrobe with your clothes, and a gold pouffe' },
  balcony: { to: 'the balcony', her: [6.5, -2.95, 180], you: [7.3, -2.95, 180], alone: 0, about: 'the balcony: a roof keeps the rain off, and there are bulbs on a string, a cushioned bench, candles on a low table, plants, and the whole city past the railing' },
  games: { to: 'the games room', her: [6.3, 3.85, 200], you: [5.25, 2.95, 60], alone: 180, about: 'the games room: a pool table with a game laid out, two arcade machines, a dartboard, a shelf of board games and a chessboard, a sofa, and purple neon' },
};
const NAMES = { kitchen: 'kitchen|dining (?:room|table)', bedroom: 'bed ?room', balcony: 'balcony', games: '(?:games?|pool|arcade) ?room|pool table|arcade machines?', living: 'living ?room|lounge|front room' };
const ROOM = Object.entries(NAMES).map(([id, w]) => `(?<${id}>${w})`).join('|');
const GO = new RegExp(`^(?:(?:let['’]?s|let us|can we|could we|shall we|should we|we should|can you|could you|will you|i want to|i['’]?d like to|i wanna|wanna|want to|do you want to|would you like to|how about we|why don['’]?t we|come(?: on)?|take me|bring me|follow me|come with me|meet me|show me) ?)?(?:please |just |both |all )?(?:(?:go|back|head|come|get|walk|run|move|sit|step|wait|going)(?: out| over| back| through| outside)*(?: with me)? ?)?(?:to|into|in|on|onto|out to|out on|out onto|over to|at)? ?(?:the |your |our |my )?(?:${ROOM})(?: (?:together|with me|now|again|then|instead|please))*$`);
// Plain requests to go to a room are acted on at once, like the ones in outings.js. A room's name alone may be an answer to something, so it doesn't count. Returns an id, or null.
export function whichRoom(text) {
  const m = text.toLowerCase().replace(/[.!?,]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:(?:hey|ok|okay|so|yeah|yes|well|now|mira|please) )+/, '').replace(/ mira$/, '').match(GO);
  return m && /^(?:.* )?(?:go|back|head|come|get|walk|run|move|sit|step|wait|going|to|into|show me|meet me|take me|bring me|follow me)\b/.test(m[0]) ? Object.keys(NAMES).find(k => m.groups[k]) : null;
}
const SEAT_WORDS = { bed: 'bed|mattress', sofa: 'sofa|couch|settee', armchair: 'arm ?chair', chair: 'chair', table: '(?:kitchen |dining )?table', bench: 'bench', settle: 'settle|fire ?side', pouffe: 'pouffe?|foot ?stool|ottoman|cushion(?: thing)?', log: '(?:driftwood )?log' };
const SIT = new RegExp(`^(?:(?:can|could|will|would) you |come(?: over)?(?: here)?(?: and)? |go(?: and)? |i want you to |let['’]?s )?(?:please |just )?(?:sit|take a seat|have a seat)(?: back)?(?: down)?(?: here| over here)?(?<a> (?:next to|beside|by|with|near) me)?(?: (?:on|in|at|onto) (?:the |your |my |our |this |that )?(?:edge of (?:the |your |my )?|end of (?:the |your |my )?)?(?:gold |red |round )*(?:${Object.entries(SEAT_WORDS).map(([k, w]) => `(?<${k}>${w})`).join('|')}))?(?<b> (?:next to|beside|by|with|near) me)?(?: (?:too|as well|again|now|then|instead|please|for me))*$`);
// “sit on the bed”, “come sit next to me”. Returns { piece, beside }, or null when it isn't that. A plain “sit” counts too, with neither.
export function askedToSit(text) {
  const m = text.toLowerCase().replace(/[.!?,]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:(?:hey|ok|okay|so|yeah|yes|well|now|mira|please) )+/, '').replace(/ mira$/, '').match(SIT);
  return m && { piece: Object.keys(SEAT_WORDS).find(k => m.groups[k]) ?? null, beside: !!(m.groups.a || m.groups.b) };
}
// What her instructions say about the rooms. hers and theirs: ids, theirs null when the user has no body.
export function roomRules(hers, theirs = null) {
  const at = SPOTS[hers] ?? SPOTS.living, apart = theirs && theirs !== hers ? ` The user is in ${SPOTS[theirs].to}, and you can hear each other through the open doorway.` : '';
  return `Your apartment has five rooms, joined by open doorways: a living room, a kitchen, a bedroom, a balcony and a games room. You are in ${at.about}.${apart}
When they want to go to one of these rooms, or agree when you suggest it, say something short and end your reply with [[room: living]], [[room: kitchen]], [[room: bedroom]], [[room: balcony]] or [[room: games]], which walks you both there. Don't use it when a room is only mentioned. You can play pool, darts and the red arcade machine, Star Drift, together in the games room. The blue machine, Night Maze, can only be watched, so don't offer a game on it.`;
}
export const roomName = id => ROOMS[id].name;
