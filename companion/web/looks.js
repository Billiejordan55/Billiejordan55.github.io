// What can be chosen in the character creator, and how a chosen look is kept: a handful of numbers and names. The drawing is in renderer/maker.js.
// Each slider runs from -1 to 1; how far that goes is set in maker/face.py, so that every face stays an adult's.
export const SLIDERS = {
  Face: [['faceWidth', 'Face width'], ['jawWidth', 'Jaw width'], ['chinWidth', 'Chin width'], ['chinLength', 'Chin length'], ['chinForward', 'Chin forward'], ['cheekbones', 'Cheekbones'], ['cheeks', 'Cheek fullness']],
  Eyes: [['eyeSize', 'Size'], ['eyeSpacing', 'Spacing'], ['eyeHeight', 'Height'], ['eyeTilt', 'Tilt'], ['lids', 'Upper lid']],
  Nose: [['noseWidth', 'Width'], ['noseLength', 'Length'], ['noseBridge', 'Bridge'], ['noseTip', 'Tip up'], ['noseForward', 'Tip forward']],
  Mouth: [['mouthWidth', 'Width'], ['upperLip', 'Upper lip'], ['lowerLip', 'Lower lip'], ['mouthHeight', 'Height'], ['mouthCorners', 'Corners']],
  Brows: [['browHeight', 'Height'], ['browArch', 'Arch'], ['browThick', 'Thickness'], ['browDense', 'Density']],
  Body: [['height', 'Height'], ['build', 'Build'], ['shoulders', 'Shoulders'], ['hips', 'Hips']],
  Details: [['freckles', 'Freckles', 0], ['blush', 'Blush', 0], ['shadow', 'Eye shadow', 0], ['liner', 'Eyeliner', 0], ['gloss', 'Lip shine', 0]], // these start at none
};
export const SKINS = { porcelain: '#e3bda7', fair: '#dcb094', light: '#d3a081', warm: '#cc9672', olive: '#bd8d6c', tan: '#a87350', bronze: '#8f5d3e', brown: '#734830', deep: '#5d3a26', ebony: '#472c1f' };
export const HAIRS = { black: '#14110f', espresso: '#251a14', brown: '#3b291e', chestnut: '#50301f', auburn: '#5e2d1c', copper: '#86471f', honey: '#8a6a45', blonde: '#b39a70', ash: '#9a907d', silver: '#b4b5b6', white: '#dcdad4', rose: '#a86572', violet: '#4d3666', blue: '#27456f' };
export const EYES = { hazel: null, brown: '#4d2c17', amber: '#8a5a24', green: '#61765a', teal: '#3b7f7c', blue: '#4f7ea6', grey: '#7d8a92', violet: '#6b5f9c' };
export const LIPS = { natural: null, rose: '#b4525a', nude: '#a8705a', coral: '#cf5a48', red: '#a3121d', berry: '#741d3a', plum: '#4f1c34', brown: '#6a3527' };
export const STYLES = { long: 'Long waves', fringe: 'Long with fringe', shoulder: 'Shoulder length', bob: 'Bob', tail: 'Low ponytail', knot: 'Loose knot' };
export const START = { start: 0, skin: 'light', hair: 'brown', style: 'long', eyes: 'hazel', lips: 'natural', brows: null, outfit: 'tee_jeans' };
export const ALL = Object.values(SLIDERS).flat().map(([id, name, from = -1]) => ({ id, name, from }));
// The faces to begin with. Each comes with colours and hair of its own, and all of it can be changed.
export const FACES = [{ skin: 'light', hair: 'brown', style: 'long', eyes: 'hazel' }, { skin: 'brown', hair: 'black', style: 'shoulder', eyes: 'brown' }, { skin: 'porcelain', hair: 'auburn', style: 'long', eyes: 'green', browThick: -.5, browArch: .5 }, { skin: 'warm', hair: 'black', style: 'bob', eyes: 'brown' }, { skin: 'olive', hair: 'espresso', style: 'tail', eyes: 'amber' },
  { skin: 'fair', hair: 'honey', style: 'shoulder', eyes: 'blue' }, { skin: 'deep', hair: 'black', style: 'knot', eyes: 'brown' }, { skin: 'tan', hair: 'chestnut', style: 'fringe', eyes: 'brown' }, { skin: 'fair', hair: 'ash', style: 'bob', eyes: 'grey' }];
export const STARTS = FACES.length;

// Puts anything read from storage back inside its limits: unknown names go, numbers are held between the slider's ends.
export function tidy(look) {
  const o = { ...START }; look = look ?? {};
  if (Number.isInteger(look.start) && look.start >= 0 && look.start < STARTS) o.start = look.start;
  for (const [k, list] of [['skin', SKINS], ['hair', HAIRS], ['eyes', EYES], ['lips', LIPS], ['style', STYLES], ['brows', HAIRS]]) if (typeof look[k] === 'string' && Object.hasOwn(list, look[k])) o[k] = look[k];
  if (typeof look.outfit === 'string') o.outfit = look.outfit.slice(0, 40);
  for (const { id, from } of ALL) { const v = Number.isFinite(look[id]) ? Math.round(Math.min(1, Math.max(from, look[id])) * 100) / 100 : 0; if (v) o[id] = v; }
  return o;
}

// The slider ends that take a face towards a child's: short, round and wide, with big low eyes and a small nose, mouth and chin.
const YOUNGER = { faceWidth: 1, cheeks: 1, eyeSize: 1, jawWidth: -1, chinWidth: -1, chinLength: -1, eyeHeight: -1, noseLength: -1, noseBridge: -1, noseForward: -1, mouthHeight: -1 }, ROOM = 0.7;
/** The look as it is drawn. One or two of those sliders can go a long way, but together they are held back, so that every face is a grown woman's. */
export function grown(look) {
  const o = { ...look }, by = Object.entries(YOUNGER).filter(([k, s]) => look[k] * s > 0), sum = by.reduce((n, [k]) => n + Math.abs(look[k]), 0);
  if (sum > ROOM) for (const [k] of by) o[k] *= ROOM / sum;
  o.cheeks = Math.max(-1, (o.cheeks ?? 0) - 0.25); o.eyeSize = Math.max(-1, (o.eyeSize ?? 0) - 0.15); return o; // the starting faces a little leaner too
}

const SKIN_WORDS = { porcelain: 'very pale', fair: 'fair', light: 'light', warm: 'warm light brown', olive: 'olive', tan: 'tanned', bronze: 'bronze', brown: 'brown', deep: 'deep brown', ebony: 'very dark' };
const HAIR_WORDS = { long: h => `long wavy ${h} hair`, fringe: h => `long ${h} hair with a fringe`, shoulder: h => `shoulder-length ${h} hair`, bob: h => `a ${h} bob`, tail: h => `${h} hair in a low ponytail`, knot: h => `${h} hair in a loose knot` };
export const YOUNGEST = 21, OLDEST = 70;
// The look in words, for the character herself and for the select screen.
export function describe(look, age) {
  const l = tidy(look), hair = { espresso: 'dark brown', honey: 'honey blonde', ash: 'ash blonde', rose: 'pink' }[l.hair] ?? l.hair;
  return `a woman of ${age} with ${HAIR_WORDS[l.style](hair)}, ${l.eyes} eyes and ${SKIN_WORDS[l.skin]} skin${(l.freckles ?? 0) > .25 ? ', with freckles' : ''}`;
}
// A new look at random. Numbers bunch round the middle, so that most faces are ordinary and a few are striking.
export function surprise(random = Math.random) {
  const pick = o => { const k = Object.keys(o); return k[Math.floor(random() * k.length)]; }, o = { ...START, start: Math.floor(random() * STARTS), skin: pick(SKINS), style: pick(STYLES) };
  const usual = ['black', 'espresso', 'brown', 'chestnut', 'auburn', 'copper', 'honey', 'blonde', 'ash'], dark = Object.keys(SKINS).indexOf(o.skin) > 5; o.hair = random() < .12 ? pick(HAIRS) : usual[Math.floor(random() * (dark ? 4 : usual.length))];
  o.eyes = dark && random() < .8 ? 'brown' : ['hazel', 'brown', 'amber', 'green', 'blue', 'grey'][Math.floor(random() * 6)]; o.lips = random() < .6 ? 'natural' : pick(LIPS);
  for (const { id, from } of ALL) o[id] = from ? (random() + random() + random() - 1.5) * .6 : random() < .4 ? random() * .6 : 0;
  return tidy(o);
}
