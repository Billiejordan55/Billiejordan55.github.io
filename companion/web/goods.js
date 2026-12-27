// Everything in the store, as plain data. Prices are in play coins.
// `slot`: only one thing per slot is used at a time. `look`: where the camera goes to show it, as [x, y, z], yaw, pitch, distance.
const at = (point, yaw, pitch, zoom) => ({ point, yaw, pitch, zoom });
const FACE = { view: 'face', yaw: 0.3 }, HALF = { view: 'half', yaw: 0 }, WHOLE = { view: 'full', yaw: 0 };

export const KINDS = {
  outfit: { name: 'Outfits', about: 'Touch one to see it on her. You can also ask her in chat, such as “wear the dress”.' },
  home: { name: 'Apartment', about: 'Pieces that stay in her apartment. Use as many at once as you like.' },
  room: { name: 'Light', about: 'The light in her apartment and the city outside. Four are free.' },
  worn: { name: 'Accessories', about: 'She keeps them on whatever she’s doing.' },
  jacket: { name: 'Jacket', about: 'New colours for her brocade jacket. Using one puts the jacket on.' },
  effect: { name: 'Effects', about: 'Something in the air around her, for as long as you like.' },
  scene: { name: 'Scenes', about: 'A short performance with its own effect. Once bought, start it from Moves in chat, or just type its name.' },
  gift: { name: 'Gifts', about: 'Hand her something and she’ll answer you. Each reply counts as one message of your Claude usage.' },
};

export const GOODS = {
  // `words` are what people call it in chat. The shapes and colours are under the same names in renderer/wardrobe.js.
  brocade: { kind: 'outfit', slot: 'outfit', name: 'Brocade jacket', price: 0, about: 'The gold, black and red jacket she arrived in.', tell: 'your high-collared brocade jacket in gold, black and red', words: ['jacket', 'brocade', 'gold jacket', 'usual jacket', 'usual', 'usual clothes', 'first outfit', 'original outfit'], look: WHOLE },
  crop_shorts: { kind: 'outfit', slot: 'outfit', name: 'Crop top and shorts', price: 0, about: 'A soft ribbed crop top, denim shorts and sneakers.', tell: 'a cream crop top, denim shorts and sneakers', words: ['crop top', 'cream crop top', 'shorts', 'denim shorts', 'crop top and denim shorts'], look: WHOLE },
  tee_jeans: { kind: 'outfit', slot: 'outfit', name: 'T-shirt and jeans', price: 0, about: 'A loose pale T-shirt, blue jeans and sneakers.', tell: 'a loose T-shirt, blue jeans and sneakers', words: ['tshirt', 'tee', 'jeans', 'blue jeans', 'tee and jeans', 'jeans and a tshirt', 'jeans and tshirt'], look: WHOLE },
  lounge: { kind: 'outfit', slot: 'outfit', name: 'Sweatshirt and joggers', price: 250, about: 'Grey, soft and made for the sofa.', tell: 'a grey sweatshirt and joggers', words: ['sweatshirt', 'joggers', 'sweats', 'sweatpants', 'tracksuit', 'something comfy', 'something comfortable', 'comfy clothes'], look: WHOLE },
  sweater: { kind: 'outfit', slot: 'outfit', name: 'Knit sweater', price: 300, about: 'Oatmeal wool with black jeans and boots.', tell: 'an oatmeal knit sweater, black jeans and boots', words: ['sweater', 'jumper', 'wool sweater', 'knit jumper', 'something warm'], look: WHOLE },
  bomber: { kind: 'outfit', slot: 'outfit', name: 'Neon bomber', price: 500, about: 'A dark bomber jacket with lines that glow pink.', tell: 'a dark bomber jacket with glowing pink lines, black jeans and boots', words: ['bomber', 'bomber jacket', 'neon jacket', 'neon bomber jacket'], look: WHOLE },
  dress: { kind: 'outfit', slot: 'outfit', name: 'Evening dress', price: 600, about: 'Deep green satin to below the knee, with tall boots.', tell: 'a deep green satin evening dress and tall boots', words: ['dress', 'green dress', 'satin dress', 'something fancy', 'something elegant'], look: WHOLE },
  traveller: { kind: 'outfit', slot: 'outfit', name: 'Travelling clothes', price: 0, about: 'A linen tunic, leather jerkin, wool hood and tall boots. She puts them on by herself in Hollowmere.', tell: 'travelling clothes: a linen tunic, a leather jerkin, a green wool hood pushed back and tall boots', words: ['traveller', 'travelling outfit', 'traveling clothes', 'adventure clothes', 'adventurer', 'adventurer outfit', 'adventure outfit', 'riding clothes', 'tunic', 'jerkin'], look: WHOLE },
  reward_crop_top: { kind: 'outfit', slot: 'outfit', name: 'Striped crop top', price: 0, reward: true, about: 'Black with neon stripes, and black denim shorts.', tell: 'a black crop top with neon stripes, black denim shorts and sneakers', words: ['striped crop top', 'black crop top', 'neon crop top', 'reward crop top'], look: WHOLE },

  lanterns: { kind: 'home', name: 'Paper lanterns', price: 350, about: 'Five red lanterns that sway a little under the ceiling.', tell: 'red paper lanterns hanging by the window', look: at([-0.2, 1.95, -2.6], -0.2, -0.02, 6.4) },
  string_lights: { kind: 'home', name: 'String lights', price: 150, about: 'Warm bulbs strung across the big window.', tell: 'warm string lights across the window', look: at([-1.4, 2.25, -3.1], 0.12, -0.03, 3.4) },
  name_sign: { kind: 'home', name: 'Her name in neon', price: 450, about: 'A pink neon sign of her name. If you rename her, it changes too.', tell: 'your name in pink neon at the window', look: at([-1.15, 2.05, -3], 0.05, 0, 2.6) },
  fish_tank: { kind: 'home', name: 'Fish tank', price: 600, about: 'Seven small fish by the window. They don’t need feeding.', tell: 'a lit tank of seven small fish by the window', look: at([2.42, 0.82, -2.7], -0.12, 0.06, 2.3) },
  telescope: { kind: 'home', name: 'Brass telescope', price: 300, about: 'Pointed at the towers across the street.', tell: 'a brass telescope pointed at the city', look: at([-2.05, 0.95, -2.75], 0.3, 0.05, 3.1) },
  arcade: { kind: 'home', name: 'Arcade cabinet', price: 800, about: 'Night Road, a driving game that plays itself all night.', tell: 'an arcade cabinet called Night Road', look: at([-3.4, 1.05, 2.64], Math.PI / 2, 0.02, 3.6) },
  blossom_tree: { kind: 'home', name: 'Cherry bonsai', price: 250, about: 'In flower all year, on the low table.', tell: 'a cherry bonsai in flower on the low table', look: at([-2.55, 0.6, 0.92], 1.2, 0.2, 1.5) },
  disco_ball: { kind: 'home', name: 'Mirror ball', price: 400, about: 'Turns slowly and sends light over the whole room.', tell: 'a mirror ball sending specks of light around the room', look: at([0.75, 2.1, -0.6], 0.1, -0.05, 3.4) },
  holo_planet: { kind: 'home', name: 'Hologram planet', price: 500, about: 'A ringed planet of light, turning over its projector.', tell: 'a hologram of a ringed planet', look: at([-2.25, 0.9, -0.95], 0.35, 0.08, 3) },
  robot_vacuum: { kind: 'home', name: 'Robot vacuum', price: 200, about: 'Circles the rug, and waits if she’s in the way.', tell: 'a small robot vacuum that circles the rug', look: at([0, 0.2, 1.3], 0.2, 0.5, 4.2) },

  dawn: { kind: 'room', name: 'First light', price: 0, about: 'Cool and calm, as the apartment first was.' },
  ember: { kind: 'room', name: 'Ember', price: 0, about: 'Low, warm and amber.' },
  rose: { kind: 'room', name: 'Rose silk', price: 0, about: 'Soft pink over everything.' },
  city: { kind: 'room', name: 'Late city', price: 0, about: 'Blue, with pink edges.' },
  golden: { kind: 'room', name: 'Golden hour', price: 250, about: 'The last bright minutes before sunset.' },
  jade: { kind: 'room', name: 'Jade', price: 250, about: 'Deep green, like light through glass.' },
  violet: { kind: 'room', name: 'Ultraviolet', price: 250, about: 'Purple, for late nights.' },
  blackout: { kind: 'room', name: 'Blackout', price: 300, about: 'The power’s out. Only the city lights her.' },

  round_glasses: { kind: 'worn', slot: 'eyes', name: 'Round glasses', price: 150, about: 'Thin gold wire.', tell: 'round gold-rimmed glasses', look: FACE },
  neon_visor: { kind: 'worn', slot: 'eyes', name: 'Neon visor', price: 250, about: 'Dark glass with lit edges.', tell: 'a dark visor with neon edges', look: FACE },
  gold_earrings: { kind: 'worn', slot: 'ears', name: 'Gold drops', price: 180, about: 'Earrings that catch the light.', tell: 'gold drop earrings', look: { view: 'face', yaw: 0.6 } },
  headphones: { kind: 'worn', slot: 'ears', name: 'Red headphones', price: 220, about: 'Big, soft and a little too loud.', tell: 'big red headphones', look: { view: 'face', yaw: 0.6 } },
  camellia: { kind: 'worn', slot: 'hair', name: 'Red camellia', price: 120, about: 'A flower for her hair.', tell: 'a red camellia in your hair', look: { view: 'face', yaw: 0.8 } },

  emerald: { kind: 'jacket', slot: 'jacket', name: 'Emerald', price: 200, about: 'Green thread on black.', tell: 'your brocade jacket in emerald green', look: HALF },
  midnight: { kind: 'jacket', slot: 'jacket', name: 'Midnight', price: 200, about: 'Blue thread on black.', tell: 'your brocade jacket in midnight blue', look: HALF },
  crimson: { kind: 'jacket', slot: 'jacket', name: 'Crimson', price: 200, about: 'Red thread on black.', tell: 'your brocade jacket in crimson', look: HALF },
  silver: { kind: 'jacket', slot: 'jacket', name: 'Silver', price: 250, about: 'Pale thread on black.', tell: 'your brocade jacket in silver', look: HALF },

  petals: { kind: 'effect', slot: 'air', name: 'Petals', price: 200, about: 'Cherry petals, falling slowly.', tell: 'cherry petals are drifting down around you', look: WHOLE },
  snow: { kind: 'effect', slot: 'air', name: 'Snow', price: 200, about: 'It’s snowing indoors. She doesn’t mind.', tell: 'it is snowing indoors, softly', look: WHOLE },
  fireflies: { kind: 'effect', slot: 'air', name: 'Fireflies', price: 250, about: 'Small lights that come and go.', tell: 'fireflies are drifting around the room', look: WHOLE },

  victory: { kind: 'scene', name: 'Victory', price: 150, about: 'She cheers and claps in a burst of confetti.', moves: ['cheer', 'clap'], effect: 'confetti', look: WHOLE },
  encore: { kind: 'scene', name: 'Encore', price: 150, about: 'A bow, a hand on her heart and a kiss, under falling petals.', moves: ['bow', 'hand_on_heart', 'blow_kiss'], effect: 'petals', look: WHOLE },
  midnight_dance: { kind: 'scene', name: 'Midnight dance', price: 250, about: 'A dance and a spin among fireflies.', moves: ['dance', 'spin'], effect: 'fireflies', look: WHOLE },
  snow_day: { kind: 'scene', name: 'Snow day', price: 150, about: 'She looks up, shivers, and laughs at the snow.', moves: ['look_around', 'shiver', 'giggle'], effect: 'snow', look: WHOLE },
  dance_off: { kind: 'scene', name: 'Dance-off', price: 300, about: 'Her silliest dance, then her wildest, then confetti.', moves: ['dance_silly', 'dance_wild', 'cheer'], effect: 'confetti', late: true, look: WHOLE },
  acrobat: { kind: 'scene', name: 'Acrobat', price: 350, about: 'A backflip, a handstand with splits, and a bow for the crowd.', moves: ['backflip', 'handstand_splits', 'bow'], effect: 'confetti', late: true, look: WHOLE },

  coffee: { kind: 'gift', name: 'Coffee', price: 15, about: 'Hot, the way she likes it.', say: 'I got you a coffee.', tell: 'a coffee', move: 'hands_together' },
  ramen: { kind: 'gift', name: 'Ramen', price: 25, about: 'From the place downstairs.', say: 'I brought you ramen from the place downstairs.', tell: 'ramen from the place downstairs', move: 'clap' },
  chocolates: { kind: 'gift', name: 'Chocolates', price: 30, about: 'A small box. She may not share.', say: 'I got you a box of chocolates.', tell: 'a box of chocolates', move: 'giggle' },
  book: { kind: 'gift', name: 'A book', price: 40, about: 'Secondhand, with someone’s notes in the margins.', say: 'I found you a secondhand book. Someone wrote notes in the margins.', tell: 'a secondhand book with notes in the margins', move: 'hand_on_heart' },
  flowers: { kind: 'gift', name: 'Flowers', price: 60, about: 'Whatever looked best at the stall.', say: 'I brought you flowers.', tell: 'a bunch of flowers', move: 'hand_on_heart' },
};
for (const [id, g] of Object.entries(GOODS)) g.id = id;
export const slotOf = id => GOODS[id]?.slot ?? null;
export const inKind = kind => Object.values(GOODS).filter(g => g.kind === kind && (!g.reward || kind === 'outfit')); // rewards are given, not sold. Clothes show how to get them.

// A scene she can be asked for by name, such as "do the midnight dance". Null for anything else.
export function sceneNamed(text, owns) {
  const t = text.toLowerCase().replace(/[^a-z]+/g, ' ').trim().replace(/^(please |can you |could you |do |play |perform |show me |give me |the |a |an |your )+/, '').replace(/( scene| please| for me| again)+$/, '');
  return Object.values(GOODS).find(g => g.kind === 'scene' && owns(g.id) && g.name.toLowerCase().replace(/[^a-z]+/g, ' ') === t) ?? null;
}

// What she is told about all this (her clothes are in clothes.js), so that she can talk about what is really there.
export function surroundings(wallet, now = Date.now(), home = true, who = 'mira') {
  const using = wallet.using.map(id => GOODS[id]).filter(g => g?.tell && (who === 'mira' || g.kind !== 'worn')), of = kind => using.filter(g => g.kind === kind).map(g => g.tell), out = [];
  if (home && of('home').length) out.push(`In your apartment: ${of('home').join('; ')}.`);
  const on = [...of('worn')]; if (on.length) out.push(`You also have on ${on.join(', ')}.`);
  if (home && of('effect').length) out.push(`Right now ${of('effect').join(' and ')}.`);
  const day = t => { const n = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`; };
  const gifts = wallet.gifts.filter(g => GOODS[g.id] && (g.to ?? 'mira') === who).slice(-6).map(g => `${GOODS[g.id].tell} (${day(g.at)})`); if (gifts.length) out.push(`They have given you ${gifts.join(', ')}.`);
  return out.length ? `Around you now: ${out.join(' ')} The user picked these for you with the app's play coins, which aren't real money. Mention them only when it fits, and never push them to get more.` : '';
}
