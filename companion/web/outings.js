// Going out with her: what she knows about each place, and the words that take you there.
export const OUT = {
  home: { name: 'Home', to: 'home', heading: 'Heading home…' },
  beach: { name: 'Beach', to: 'the beach', heading: 'Going to the beach…' },
  cafe: { name: 'Rooftop café', to: 'the rooftop café', heading: 'Going to the rooftop café…' },
};
const HERE = {
  home: 'You are both at home, in your apartment.',
  beach: 'The two of you are out together on a quiet beach, a few minutes before sunset. The sun is low over the sea, waves are breaking and running up the sand, and there is a warm breeze. Around you: a big driftwood log to sit on, a small campfire with a shorter log beside it, a striped blanket with a basket, a lantern and some fruit, a surfboard stood in the sand, palm trees, rocks at the water’s edge, and grassy dunes behind.',
  cafe: 'The two of you are out together at a rooftop café at dusk, the only guests up there. The sky is pink and deep blue, and the city’s windows are lighting up all around. Around you: a cushioned bench to sit on with a small table and coffee beside it, bistro tables with candles, strings of warm bulbs overhead, olive trees in pots, a glass railing, and the café’s little bar.',
};
const PLACE = { beach: 'beach|seaside|sea|ocean|shore', cafe: '(?:roof ?top )?(?:cafe|café|coffee shop|coffee place)|roof ?top(?: (?:bar|terrace))?|roof', home: 'home|(?:my|your|our|the) (?:apartment|flat|place|room)|apartment|flat' };
const GO = new RegExp(`^(?:(?:let['’]?s|let us|can we|could we|shall we|should we|we should|we could|i want to|i['’]?d like to|i wanna|wanna|want to|do you want to|would you like to|how about we|why don['’]?t we|come(?: on)?|take me|bring me|take us) )?(?:please |just |both |all )?(?:(?:go|head|come|get|walk|run|drive|get back|going)(?: out| over| down| up| back)*(?: with me)?(?: to)?|visit|back to|to)? ?(?:the |a |some )?(PLACES)(?: (?:together|with me|now|again|then|instead|today|tonight|please|for a (?:bit|while|coffee|walk)))*$`.replace('PLACES', Object.entries(PLACE).map(([k, v]) => `(?<${k}>${v})`).join('|')));
// Plain requests to go somewhere are acted on at once. Anything less plain is left to her. Returns a place, or null.
export function whereTo(text) {
  const t = text.toLowerCase().replace(/[.!?,]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:(?:hey|ok|okay|so|yeah|yes|well|now|mira|please) )+/, '').replace(/ mira$/, ''), m = t.match(GO); if (!m) return null;
  const id = Object.keys(PLACE).find(k => m.groups[k]); return t.split(' ').length === 1 || !/^(?:the |a )?\S+$/.test(t) ? id : null;
}
// What her instructions say about where she is.
export const placeRules = (id, going = null) => `Where you are: ${HERE[id]}${going && going !== id ? ` You have just agreed to go to ${OUT[going].to}, and you are on your way there with them now.` : ''}
You can go out together, to the beach or to a rooftop café, and back home. When they want to go to one of them, or agree when you suggest it, say something short and natural and end your reply with [[go: beach]], [[go: cafe]] or [[go: home]], which takes you both there. Don't use it when they only mention a place, or plan to go another day. Apart from these and the rooms of your apartment, there is nowhere else you can go yet; if they ask, say so and offer these. Notice what is around you now and then, as anyone would, without describing the whole scene. This tag is never shown.`;
