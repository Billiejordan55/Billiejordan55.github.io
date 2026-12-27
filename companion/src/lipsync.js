// Words to mouth movement. Text becomes speech sounds (`sounds`), sounds get times (`track`), and `mouthAt` gives the
// mouth at any moment as distances on a real mouth. renderer/lips.js turns those into the shapes of whichever face she has.
// Sounds use the ARPAbet names of the CMU Pronouncing Dictionary, plus UE for the rounded front vowel in "tu" and "über".

// ---- English spelling ----
export const VOWELS = ['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER', 'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW'];
export const CONSONANTS = ['B', 'CH', 'D', 'DH', 'F', 'G', 'HH', 'JH', 'K', 'L', 'M', 'N', 'NG', 'P', 'R', 'S', 'SH', 'T', 'TH', 'V', 'W', 'Y', 'Z', 'ZH'];
const isVowel = p => VOWELS.includes(p) || p === 'UE';
// words.txt holds one letter per sound: A to O for a vowel, a to o for a stressed one, then these for consonants.
const CODE = Object.fromEntries([...VOWELS.flatMap((v, i) => [[String.fromCharCode(65 + i), v], [String.fromCharCode(97 + i), `${v}1`]]), ...CONSONANTS.map((c, i) => ['0123456789!#$%&()*+-/:;<'[i], c])]);
export const encode = list => list.map(p => Object.keys(CODE).find(k => CODE[k] === p)).join('');
const words = new Map();
export function learnWords(text) { for (const line of text.split('\n')) { const i = line.indexOf(' '); if (i > 0) words.set(line.slice(0, i), line.slice(i + 1)); } return words.size; }
words.set('mira', encode(['M', 'IH1', 'R', 'AH']));

const DIGIT = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
export function sayNumber(n) {
  if (n < 20) return DIGIT[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ` ${DIGIT[n % 10]}` : '');
  for (const [size, name] of [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand'], [100, 'hundred']]) if (n >= size) { const r = n % size; return `${sayNumber(Math.floor(n / size))} ${name}${r ? ` ${r < 100 ? 'and ' : ''}${sayNumber(r)}` : ''}`; }
}
const year = n => `${sayNumber(Math.floor(n / 100))} ${n % 100 ? (n % 100 < 10 ? 'oh ' : '') + sayNumber(n % 100) : 'hundred'}`;
const SHORT = { mr: 'mister', mrs: 'missus', dr: 'doctor', vs: 'versus', etc: 'et cetera', '&': 'and', '%': 'percent', '+': 'plus', '=': 'equals', '@': 'at', '°': 'degrees' };
const spellOut = t => t.replace(/[$£€](\d[\d,]*)(?!\.?\d)/g, (_, n) => `${sayNumber(+n.replace(/,/g, ''))} ${n === '1' ? 'dollar' : 'dollars'}`).replace(/\d{1,3}(?:,\d{3})+/g, d => sayNumber(+d.replace(/,/g, '')))
  .replace(/(\d{1,2}):(\d\d)/g, (_, h, m) => `${h} ${m === '00' ? '' : m}`).replace(/\d+\.\d+/g, d => { const [a, b] = d.split('.'); return `${a} point ${[...b].map(x => DIGIT[x]).join(' ')}`; })
  .replace(/\d+/g, d => ` ${d.length > 10 ? [...d].map(x => DIGIT[x]).join(' ') : d.length === 4 && +d >= 1100 && +d < 2000 || +d >= 2010 && +d < 2100 ? year(+d) : sayNumber(+d)} `)
  .replace(/\b(mr|mrs|dr|vs|etc)\b\.?/g, (_, w) => SHORT[w]).replace(/[&%+=@°]/g, c => ` ${SHORT[c]} `);

// Spelling rules for words the list doesn't have, such as names. Longest first; a digit marks where stress may fall.
const RULES = { tion: 'SH AH N', sion: 'ZH AH N', ough: 'AO', augh: 'AO', eigh: 'EY', tch: 'CH', igh: 'AY', dge: 'JH', sch: 'SH', ear: 'IH R', air: 'EH R', our: 'AO R', oor: 'AO R', ure: 'UH R', are: 'EH R', ore: 'AO R', ire: 'AY ER',
  th: 'TH', sh: 'SH', ch: 'CH', ph: 'F', wh: 'W', wr: 'R', kn: 'N', ck: 'K', ng: 'NG', nk: 'NG K', qu: 'K W', oo: 'UW', ee: 'IY', ea: 'IY', ou: 'AW', ow: 'OW', oa: 'OW', ai: 'EY', ay: 'EY', ey: 'IY', ei: 'EY', ie: 'IY', oi: 'OY', oy: 'OY', au: 'AO', aw: 'AO', ew: 'UW', ue: 'UW', ui: 'UW', ar: 'AA R', er: 'ER', ir: 'ER', or: 'AO R', ur: 'ER', ce: 'S', ci: 'S IH', cy: 'S IY', ge: 'JH', gi: 'JH IH',
  a: 'AE', e: 'EH', i: 'IH', o: 'AA', u: 'AH', y: 'IY', b: 'B', c: 'K', d: 'D', f: 'F', g: 'G', h: 'HH', j: 'JH', k: 'K', l: 'L', m: 'M', n: 'N', p: 'P', q: 'K', r: 'R', s: 'S', t: 'T', v: 'V', w: 'W', x: 'K S', z: 'Z' };
const LONG = { a: 'EY', e: 'IY', i: 'AY', o: 'OW', u: 'UW', y: 'AY' };
function guess(w) {
  const out = []; let stressed = false;
  for (let i = 0; i < w.length;) {
    if (w[i] === w[i - 1] && !'aeiou'.includes(w[i])) { i++; continue; }
    if (w[i] === 'e' && i === w.length - 1 && out.some(p => isVowel(p.replace('1', '')))) break; // silent e
    let n = [4, 3, 2].find(k => i + k <= w.length && RULES[w.slice(i, i + k)]) ?? 1, s = RULES[w.slice(i, i + n)];
    if (w[i] === 'g' && n === 2 && i + 2 === w.length && w[i + 1] === 'i') { n = 1; s = 'G'; }
    if (n === 1 && LONG[w[i]] && /^[bcdfgklmnprstvz]e$/.test(w.slice(i + 1))) s = LONG[w[i]]; // as in "made"
    if (n === 1 && i === w.length - 1 && w.length > 2) s = { a: 'AH', o: 'OW', i: 'IY', u: 'UW' }[w[i]] ?? s;
    for (const p of (s ?? '').split(' ').filter(Boolean)) { const v = isVowel(p); out.push(v && !stressed ? `${p}1` : p); stressed ||= v; }
    i += n;
  }
  return out;
}
const read = code => [...code].map(c => CODE[c]);
const VOICELESS = ['P', 'T', 'K', 'F', 'TH'], HISS = ['S', 'Z', 'SH', 'ZH', 'CH', 'JH'];
const plural = s => [...s, ...(HISS.includes(s.at(-1)) ? ['IH', 'Z'] : [VOICELESS.includes(s.at(-1)) ? 'S' : 'Z'])];
export function english(w, full = true) {
  const known = x => words.has(x) ? read(words.get(x)) : null;
  let s = full && known(w); if (s) return s;
  const stem = (cut, add = '') => w.length - cut > 2 ? known(w.slice(0, w.length - cut) + add) : null;
  if (/(?:'s|[^s]s)$/.test(w) && (s = stem(w.endsWith("'s") ? 2 : 1))) return plural(s);
  if (w.endsWith('es') && (s = stem(2))) return plural(s);
  if (w.endsWith('ed') && (s = stem(1) ?? stem(2) ?? (w.at(-3) === w.at(-4) ? stem(3) : null))) return [...s, ...(/^[TD]$/.test(s.at(-1)) ? ['IH', 'D'] : [VOICELESS.includes(s.at(-1)) || ['S', 'SH', 'CH'].includes(s.at(-1)) ? 'T' : 'D'])];
  if (w.endsWith('ing') && (s = stem(3) ?? stem(3, 'e') ?? (w.at(-4) === w.at(-5) ? stem(4) : null))) return [...s, 'IH', 'NG'];
  if (w.endsWith('ly') && (s = stem(2))) return [...(s.at(-1) === 'L' ? s.slice(0, -1) : s), 'L', 'IY'];
  return guess(w.replace(/'/g, ''));
}
// Little words are said quickly and loosely.
const WEAK = new Set("a an the and or but of to for from in on at as is am are was were be been it its he she we me him her his my you your they them that this than so if by with would could should can will just had has have do does i'm it's i've i'll i'd you're we're".split(' '));

// ---- other languages ----
// Written forms that map to sounds closely enough for lips. Longest first.
const ES = { ch: 'CH', ll: 'Y', rr: 'R', qu: 'K', gue: 'G EH', gui: 'G IY', gü: 'G W', ñ: 'N Y', ce: 'S EH', ci: 'S IY', ge: 'HH EH', gi: 'HH IY', a: 'AA', e: 'EH', i: 'IY', o: 'AO', u: 'UW', y: 'Y', j: 'HH', h: '', v: 'B', z: 'S', x: 'K S', c: 'K' };
const LATIN = {
  es: ES,
  it: { gli: 'L IY', gn: 'N Y', ch: 'K', gh: 'G', sci: 'SH IY', sce: 'SH EH', ci: 'CH IY', ce: 'CH EH', gi: 'JH IY', ge: 'JH EH', qu: 'K W', zz: 'T S', a: 'AA', e: 'EH', i: 'IY', o: 'AO', u: 'UW', h: '', z: 'T S', c: 'K' },
  pt: { ão: 'AW', õe: 'OY', nh: 'N Y', lh: 'L Y', ch: 'SH', ou: 'OW', ei: 'EY', qu: 'K', ç: 'S', ã: 'AH', õ: 'OW', ce: 'S EH', ci: 'S IY', ge: 'ZH EH', gi: 'ZH IY', x: 'SH', j: 'ZH', a: 'AA', e: 'EH', i: 'IY', o: 'AO', u: 'UW', h: '', c: 'K' },
  fr: { eaux: 'OW', eau: 'OW', aux: 'OW', oin: 'W AE', ain: 'AE', ein: 'AE', ien: 'Y AE', ill: 'IY Y', tion: 'S Y AO', au: 'OW', ou: 'UW', oi: 'W AA', ai: 'EH', ei: 'EH', eu: 'ER', œu: 'ER', an: 'AA', en: 'AA', am: 'AA', em: 'AA', on: 'AO', om: 'AO', in: 'AE', im: 'AE', un: 'ER', ch: 'SH', gn: 'N Y', ph: 'F', qu: 'K', th: 'T', ç: 'S', ce: 'S', ci: 'S IY', ge: 'ZH', gi: 'ZH IY', é: 'EY', è: 'EH', ê: 'EH', ô: 'OW', œ: 'ER', a: 'AA', e: 'UH', i: 'IY', o: 'AO', u: 'UE', y: 'IY', j: 'ZH', h: '', r: 'HH', c: 'K' },
  de: { tsch: 'CH', sch: 'SH', chs: 'K S', ch: 'HH', ck: 'K', ei: 'AY', ie: 'IY', eu: 'OY', äu: 'OY', au: 'AW', ah: 'AA', eh: 'EY', oh: 'OW', uh: 'UW', qu: 'K V', pf: 'P F', th: 'T', ä: 'EH', ö: 'ER', ü: 'UE', ß: 'S', a: 'AA', e: 'EH', i: 'IH', o: 'AO', u: 'UH', w: 'V', v: 'F', z: 'T S', j: 'Y', y: 'UE' },
};
LATIN.nl = { ...LATIN.de, sch: 'S HH', ij: 'AY', oe: 'UW', ui: 'AW', uu: 'UE', u: 'UE', g: 'HH', v: 'V', z: 'Z' };
const OTHER = { ...ES, ı: 'IH', ş: 'SH', ç: 'CH', ğ: '', ö: 'ER', ü: 'UE', ä: 'EH', å: 'AO', ø: 'ER', æ: 'AE', š: 'SH', č: 'CH', ž: 'ZH', ł: 'W', ą: 'AO', ę: 'EH', v: 'V', z: 'Z', c: 'K' };
const PLAIN = { b: 'B', d: 'D', f: 'F', g: 'G', h: 'HH', j: 'JH', k: 'K', l: 'L', m: 'M', n: 'N', p: 'P', q: 'K', r: 'R', s: 'S', t: 'T', v: 'V', w: 'W', x: 'K S', y: 'Y', z: 'Z' };
const pairs = s => Object.fromEntries(s.trim().split(/\s+/).map(x => { const i = x.indexOf('='); return [x.slice(0, i), x.slice(i + 1).replace(/_/g, ' ')]; }));
const LETTERS = {
  ...pairs('а=AA б=B в=V г=G д=D е=Y_EH ё=Y_AO ж=ZH з=Z и=IY й=Y к=K л=L м=M н=N о=AO п=P р=R с=S т=T у=UW ф=F х=HH ц=T_S ч=CH ш=SH щ=SH ъ= ы=IH ь= э=EH ю=Y_UW я=Y_AA і=IY ї=Y_IY є=Y_EH ґ=G'),
  ...pairs('μπ=B ντ=D ου=UW αι=EH ει=IY οι=IY αυ=AA_V ευ=EH_V α=AA β=V γ=G δ=DH ε=EH ζ=Z η=IY θ=TH ι=IY κ=K λ=L μ=M ν=N ξ=K_S ο=AO π=P ρ=R σ=S ς=S τ=T υ=IY φ=F χ=HH ψ=P_S ω=AO'),
  ...pairs('ا=AA أ=AE إ=IH آ=AA ى=AA ب=B_AH پ=P_AH ت=T_AH ث=TH_AH ج=JH_AH چ=CH_AH ح=HH_AH خ=HH_AH د=D_AH ذ=DH_AH ر=R_AH ز=Z_AH ژ=ZH س=S_AH ش=SH_AH ص=S_AH ض=D_AH ط=T_AH ظ=DH_AH ع=AA غ=G_AH ف=F_AH ق=K_AH ك=K_AH ک=K_AH گ=G_AH ل=L_AH م=M_AH ن=N_AH ه=HH ة=AH و=UW ي=IY ی=IY ئ=IY ؤ=UW ء='),
  ...pairs('א=AA ב=V_AH ג=G_AH ד=D_AH ה=HH ו=OW ז=Z_AH ח=HH_AH ט=T_AH י=IY כ=K_AH ך=HH ל=L_AH מ=M_AH ם=M נ=N_AH ן=N ס=S_AH ע=AA פ=P_AH ף=F צ=T_S ץ=T_S ק=K_AH ר=R_AH ש=SH_AH ת=T_AH'),
};
const DEVA = { ...pairs('क=K ख=K ग=G घ=G ङ=NG च=CH छ=CH ज=JH झ=JH ञ=N ट=T ठ=T ड=D ढ=D ण=N त=T थ=T द=D ध=D न=N प=P फ=F ब=B भ=B म=M य=Y र=R ल=L व=V श=SH ष=SH स=S ह=HH ळ=L'), v: pairs('अ=AH आ=AA इ=IH ई=IY उ=UH ऊ=UW ऋ=R_IH ए=EY ऐ=EH ओ=OW औ=AO'), m: pairs('ा=AA ि=IH ी=IY ु=UH ू=UW ृ=R_IH े=EY ै=EH ो=OW ौ=AO ्=') };
const KANA = 'あ:AA い:IY う:UH え:EH お:AO か:K_AA き:K_IY く:K_UH け:K_EH こ:K_AO さ:S_AA し:SH_IY す:S_UH せ:S_EH そ:S_AO た:T_AA ち:CH_IY つ:T_S_UH て:T_EH と:T_AO な:N_AA に:N_IY ぬ:N_UH ね:N_EH の:N_AO は:HH_AA ひ:HH_IY ふ:HH_UH へ:HH_EH ほ:HH_AO ま:M_AA み:M_IY む:M_UH め:M_EH も:M_AO や:Y_AA ゆ:Y_UH よ:Y_AO ら:R_AA り:R_IY る:R_UH れ:R_EH ろ:R_AO わ:W_AA を:AO ん:N が:G_AA ぎ:G_IY ぐ:G_UH げ:G_EH ご:G_AO ざ:Z_AA じ:JH_IY ず:Z_UH ぜ:Z_EH ぞ:Z_AO だ:D_AA ぢ:JH_IY づ:Z_UH で:D_EH ど:D_AO ば:B_AA び:B_IY ぶ:B_UH べ:B_EH ぼ:B_AO ぱ:P_AA ぴ:P_IY ぷ:P_UH ぺ:P_EH ぽ:P_AO ぁ:AA ぃ:IY ぅ:UH ぇ:EH ぉ:AO ゔ:V_UH っ:';
const KANAS = pairs(KANA.replace(/:/g, '='));
const HEAD = 'G G N D D R M B B S S  JH JH CH K T P HH'.split(' '), BODY = 'AA|EH|Y AA|Y EH|AH|EH|Y AH|Y EH|OW|W AA|W EH|W EH|Y OW|UW|W AH|W EH|W IY|Y UW|UH|IY|IY'.split('|'), TAIL = '|G|G|G|N|N|N|D|L|L|M|L|L|L|P|L|M|B|B|T|T|NG|T|T|K|T|P|T'.split('|');
const spell = (w, table) => { const out = []; for (let i = 0; i < w.length;) { const n = [4, 3, 2, 1].find(k => i + k <= w.length && w.slice(i, i + k) in table) ?? 0; if (n) { out.push(...table[w.slice(i, i + n)].split(' ').filter(Boolean)); i += n; } else { if (w[i] !== w[i - 1] && PLAIN[w[i]]) out.push(PLAIN[w[i]]); i++; } } return out; };
const GUESSED = ['L AA', 'SH IH', 'UW', 'EH N', 'D AH', 'JH IY', 'HH AO', 'L AE']; // for characters that spelling can't tell
function foreign(w, lang) {
  if (/[\u3040-\u30ff]/.test(w)) {
    const out = [];
    for (const c of w.replace(/[\u30a1-\u30f6]/g, k => String.fromCharCode(k.charCodeAt(0) - 0x60))) {
      if (c === 'ー') { const v = out.findLast(isVowel); if (v) out.push(v); } else if ('ゃゅょ'.includes(c)) { if (out.at(-1) === 'IY') out.pop(); out.push({ ゃ: 'AA', ゅ: 'UH', ょ: 'AO' }[c]); } else if (c in KANAS) out.push(...KANAS[c].split(' ').filter(Boolean)); else if (/\p{L}/u.test(c)) out.push(...GUESSED[c.codePointAt(0) % 8].split(' '));
    }
    return out;
  }
  if (/[\uac00-\ud7a3]/.test(w)) return [...w].flatMap(c => { const n = c.charCodeAt(0) - 0xac00; return n < 0 || n > 11171 ? [] : [HEAD[Math.floor(n / 588)], ...BODY[Math.floor(n / 28) % 21].split(' '), TAIL[n % 28]].filter(Boolean); });
  if (/[\u0900-\u097f]/.test(w)) {
    const out = [], c = [...w]; c.forEach((x, i) => { if (DEVA.v[x]) out.push(...DEVA.v[x].split(' ')); else if (x in DEVA.m) out.push(...DEVA.m[x].split(' ').filter(Boolean)); else if (x === 'ं' || x === 'ँ') out.push('N'); else if (DEVA[x]) { out.push(DEVA[x]); if (i < c.length - 1 && !(c[i + 1] in DEVA.m)) out.push('AH'); } }); return out;
  }
  if (/\p{Script=Latin}/u.test(w)) { const t = LATIN[lang] ?? OTHER; w = lang === 'fr' && w.length > 2 ? w.replace(/(?:e|es|ent|[sxtdpz])$/, '') || w : w; return spell(t.é || !/[áéíóúàèìòùâêîôû]/.test(w) ? w : w.replace(/[áàâ]/g, 'a').replace(/[éèê]/g, 'e').replace(/[íìî]/g, 'i').replace(/[óòô]/g, 'o').replace(/[úùû]/g, 'u'), t); }
  const plain = w.normalize('NFD').replace(/[\u0300-\u036f\u064b-\u0652\u05b0-\u05c7]/g, '').normalize('NFC'), out = spell(plain, LETTERS);
  return out.length ? out : [...w].filter(c => /\p{L}/u.test(c)).flatMap(c => GUESSED[c.codePointAt(0) % 8].split(' '));
}
// Which spelling rules fit, when nobody has said. English unless the letters say otherwise.
const guessLanguage = t => /[ñ¿¡]/.test(t) ? 'es' : /[ßäöü]/.test(t) ? 'de' : /[ãõ]/.test(t) ? 'pt' : /[çêœ]|\b(?:je|est|les|une)\b/.test(t) ? 'fr' : /[^\u0000-\u024f\s\p{P}\p{S}]/u.test(t) ? 'other' : 'en';

// ---- sounds and their times ----
// Usual length of each sound in milliseconds, measured from recorded speech.
const MS = { AA: 73, AE: 72, AH: 51, AO: 73, AW: 97, AY: 108, EH: 50, ER: 82, EY: 104, IH: 45, IY: 95, OW: 82, OY: 120, UH: 50, UW: 62, UE: 70, B: 55, CH: 115, D: 58, DH: 55, F: 97, G: 85, HH: 80, JH: 115, K: 85, L: 78, M: 68, N: 62, NG: 100, P: 75, R: 69, S: 96, SH: 125, T: 64, TH: 65, V: 65, W: 70, Y: 68, Z: 95, ZH: 100 };
const FACTOR = { stressed: 1.39, weak: 0.77, final: 1.95, start: 1.2 };
const COMMA = 290, STOP = 440, EASE = 60; // EASE: the breath before the first sound of a line

// [{ sound, at, ms, stressed, weak, final }] at a normal pace. A null sound is a pause.
export function track(text, language = null) {
  text = text.toLowerCase().replace(/[’‘]/g, "'").normalize('NFC');
  const lang = (language ?? guessLanguage(text)).slice(0, 2), out = []; let from = 0;
  const pause = ms => {
    // The last syllable before a pause is drawn out.
    for (let i = out.length - 1; i >= from; i--) { out[i].final = true; if (isVowel(out[i].sound)) break; }
    if (out.length > from) out.push({ sound: null, ms }); from = out.length;
  };
  for (const [part] of (lang === 'en' ? spellOut(text) : text).matchAll(/[\p{L}\p{M}ー]+(?:'[\p{L}\p{M}]+)*'?|[.!?…。！？؟।]+|[,;:—–、，،；：]+|\d/gu)) {
    if (/^[^\p{L}\d]/u.test(part)) { pause(/[.!?…。！？؟।]/.test(part) ? STOP : COMMA); continue; }
    const w = part.replace(/'$/, ''), latin = /^[a-z'\u00c0-\u024f]+$/.test(w);
    const list = /\d/.test(w) ? guess(DIGIT[w]) : lang === 'en' && latin ? english(w.normalize('NFD').replace(/[\u0300-\u036f]/g, '')) : foreign(w, lang), weak = lang === 'en' && WEAK.has(w);
    list.forEach((p, i) => out.push({ sound: p.replace('1', ''), stressed: p.endsWith('1') && !weak, weak, start: i === 0, word: w }));
  }
  pause(0); while (out.length && !out.at(-1).sound) out.pop();
  let at = EASE;
  for (const s of out) {
    if (s.sound) s.ms = MS[s.sound] * (s.stressed ? FACTOR.stressed : 1) * (s.weak ? FACTOR.weak : 1) * (s.final ? FACTOR.final : 1) * (s.start ? FACTOR.start : 1);
    s.at = at; at += s.ms;
  }
  return Object.assign(out, { total: at });
}
// The same, from a voice that says when it makes each sound: [{ sound, at, ms }], with null for silence.
export const timed = list => Object.assign(list.map(s => ({ stressed: true, ...s })), { total: list.length ? list.at(-1).at + list.at(-1).ms : 0 });

// How loud each kind of sound is (0 to 1), and how much of it is hiss.
const HEARD = p => p === null ? [0, 0.2] : isVowel(p) ? [1, 0.05] : 'S Z SH ZH CH JH'.split(' ').includes(p) ? [0.6, 0.85] : 'F TH V DH HH'.split(' ').includes(p) ? [0.45, 0.4] : 'B D G P T K'.split(' ').includes(p) ? [0.4, 0.25] : [0.8, 0.05];
// For a voice that hands over its audio but not its timing: finds where each sound of `t` falls in it. `samples` are -1 to 1.
export function fitToSound(t, samples, rate) {
  const STEP = 10, hop = Math.floor(rate * STEP / 1000), n = Math.floor(samples.length / hop); if (!t.length || n < 5) return t;
  const loud = new Float32Array(n), hiss = new Float32Array(n);
  for (let f = 0; f < n; f++) { let e = 1e-9, h = 1e-9; for (let i = Math.max(1, f * hop - hop / 2 | 0); i < Math.min(samples.length, (f + 1.5) * hop); i++) { e += samples[i] ** 2; h += (samples[i] - samples[i - 1]) ** 2; } loud[f] = Math.log10(e); hiss[f] = Math.min(1, h / e * (rate / 24000) ** 2 / 0.8); }
  const sorted = [...loud].sort((a, b) => a - b), floor = sorted[Math.floor(n * 0.03)], high = sorted[Math.floor(n * 0.93)], low = Math.max(floor, high - 4.5);
  for (let f = 0; f < n; f++) loud[f] = Math.min(1, Math.max(0, (loud[f] - low) / (high - low || 1)));
  // A pause may come after any word, so each gets the chance of one.
  const S = [{ sound: null, ms: 60, may: true }]; t.forEach((s, i) => { if (s.sound && s.start && i && t[i - 1].sound) S.push({ sound: null, ms: 0, may: true }); S.push(s); }); S.push({ sound: null, ms: 60, may: true });
  const total = S.reduce((a, s) => a + s.ms, 0), scale = Math.min(1.6, Math.max(0.6, n * STEP / total));
  let best = new Float64Array(n + 1).fill(Infinity); best[0] = 0; const back = [];
  for (const s of S) {
    const [L, H] = HEARD(s.sound), sum = new Float64Array(n + 1), next = new Float64Array(n + 1).fill(Infinity), from = new Int16Array(n + 1), want = s.ms * scale / STEP;
    for (let f = 0; f < n; f++) sum[f + 1] = sum[f] + 4 * (loud[f] - L) ** 2 + 2.5 * (hiss[f] - H) ** 2 * (loud[f] > 0.15 ? 1 : 0.1);
    const longest = s.sound ? Math.min(60, Math.ceil(want * 3.2) + 2) : 150;
    for (let f = 0; f <= n; f++) for (let d = s.sound ? 2 : 0; d <= Math.min(f, longest); d++) {
      const cost = best[f - d] + sum[f] - sum[f - d] + (s.sound ? 2.2 * Math.log(d / want) ** 2 : d && !s.ms ? 1.5 : 0);
      if (cost < next[f]) { next[f] = cost; from[f] = d; }
    }
    best = next; back.push(from);
  }
  if (best[n] === Infinity) return t;
  const out = []; let f = n; for (let i = S.length - 1; i >= 0; i--) { const d = back[i][f]; f -= d; if (d) out.unshift({ ...S[i], at: f * STEP, ms: d * STEP }); }
  while (out[0] && !out[0].sound) out.shift(); while (out.length && !out.at(-1).sound) out.pop();
  return Object.assign(out, { total: out.length ? out.at(-1).at + out.at(-1).ms : 0, fitted: true });
}

// ---- how the mouth moves ----
// Where a mouth goes for each sound, in millimetres on a relaxed talking face:
// jaw: chin drop. gap: between the lips. wide: corners out (+) or in (-). out: lips pushed forward. tongue: 0 to 1 towards the teeth.
// Then how firmly the sound insists on its own jaw, gap and roundness. Loose sounds take the shape of their neighbours.
const row = (jaw, gap, wide, out, tongue, j, g, r, teeth = 0) => ({ jaw, gap, wide, out, tongue, teeth, j, g, r });
const POSE = {
  AA: row(9.5, 12.5, 0, 0, 0, 1, 1, 0.8), AE: row(8.5, 11.5, 2, 0, 0, 1, 1, 0.8, 0.2), AH: row(5.5, 8, 0, 0, 0, 0.7, 0.8, 0.5), AO: row(8, 10, -3, 4, 0, 1, 1, 1), EH: row(6.5, 9, 1.2, 0, 0, 0.9, 0.9, 0.7, 0.15),
  ER: row(3.5, 6, -1.5, 3, 0.1, 0.7, 0.8, 0.9), IH: row(3.8, 7, 1.2, 0, 0.1, 0.7, 0.8, 0.6, 0.2), IY: row(2.5, 6, 3, 0, 0.1, 0.8, 0.9, 0.9, 0.35), UH: row(3.5, 5.5, -2.5, 3.5, 0, 0.7, 0.9, 0.9), UW: row(2.5, 3.2, -6, 6.5, 0, 0.8, 1, 1.2), UE: row(2.5, 3.2, -5, 6.5, 0.1, 0.8, 1, 1.2),
  M: row(1.5, 0, 0, 0, 0, 0.5, 1, 0.12), B: row(1.5, 0, 0, 0, 0, 0.5, 1, 0.12), P: row(1.5, 0, 0, 0, 0, 0.5, 1, 0.12), F: row(1.8, 5, 0.5, 0, 0, 0.8, 1, 0.4), V: row(1.8, 5, 0.5, 0, 0, 0.8, 1, 0.4),
  TH: row(2.5, 6, 0.5, 0, 1, 0.8, 0.8, 0.25), DH: row(2.5, 6, 0.3, 0, 0.9, 0.7, 0.7, 0.2), T: row(2, 5, 0.6, 0, 0.3, 0.8, 0.55, 0.15), D: row(2.2, 5, 0.6, 0, 0.3, 0.8, 0.55, 0.15), N: row(2.6, 5.5, 0.4, 0, 0.35, 0.6, 0.5, 0.12), L: row(3.6, 6.5, 0.3, 0, 0.6, 0.6, 0.6, 0.15),
  S: row(0.9, 4.2, 2, 0, 0.15, 1.2, 0.9, 0.35, 0.3), Z: row(0.9, 4.2, 1.8, 0, 0.15, 1.2, 0.9, 0.35, 0.3), SH: row(1.3, 6.5, -3, 5.5, 0, 1.1, 1, 1, 0.5), ZH: row(1.3, 6.5, -3, 5.5, 0, 1.1, 1, 1, 0.5), CH: row(1.3, 6.2, -3, 5, 0, 1.1, 1, 0.95, 0.5), JH: row(1.4, 6.2, -2.8, 4.8, 0, 1.1, 1, 0.95, 0.5),
  K: row(3.5, 6, 0.2, 0, 0, 0.35, 0.35, 0.1), G: row(3.5, 6, 0.2, 0, 0, 0.35, 0.35, 0.1), NG: row(3.5, 6, 0.2, 0, 0, 0.35, 0.35, 0.1), HH: row(4, 7, 0, 0, 0, 0.12, 0.12, 0.06),
  W: row(2, 2.2, -6.5, 7, 0, 0.8, 1.1, 1.3), R: row(2.6, 5, -2, 3.5, 0.1, 0.6, 0.8, 0.8), Y: row(2.4, 5.5, 2.4, 0, 0.1, 0.6, 0.7, 0.6, 0.2),
};
// Vowels that glide from one shape to another, and where in the vowel the change comes.
const GLIDE = { AW: ['AA', 'UW', 0.55], AY: ['AA', 'IY', 0.6], EY: ['EH', 'IY', 0.45], OW: ['AO', 'UW', 0.45], OY: ['AO', 'IY', 0.5] };
const REST = row(0.6, 0.6, 0, 0, 0, 0.9, 0.9, 0.5);
const NEAR = 320, ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
const vary = n => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; }; // -1 to 1, always the same for the same sound
const bell = (d, before, after) => Math.exp(-((d / (d < 0 ? before : after)) ** 2));

// The mouth `ms` into the track. Each sound pulls the mouth towards its own shape, more the closer it is, and neighbours share.
// Lips round well before the sound that needs them. For m, b and p they always meet, and for f and v the lip always reaches the teeth.
export function mouthAt(t, ms) {
  const sum = { jaw: 0, gap: 0, wide: 0, out: 0, tongue: 0, teeth: 0 }, by = { j: 0, g: 0, r: 0 }; let press = 0, tuck = 0;
  const pull = (pose, from, len, size) => {
    const mid = from + len / 2, reach = len * 0.28, d = ms - mid, off = Math.sign(d) * Math.max(0, Math.abs(d) - reach);
    const j = pose.j * bell(off, 75, 85), g = pose.g * bell(off, 62, 68), r = pose.r * bell(off, 125, 85);
    by.j += j; by.g += g; by.r += r; sum.jaw += j * pose.jaw * size; sum.gap += g * pose.gap * size; sum.teeth += g * pose.teeth; sum.tongue += pose.tongue * bell(off, 45, 45) ** 1.5; sum.wide += r * pose.wide; sum.out += r * pose.out;
  };
  let lo = 0, hi = t.length; while (lo < hi) { const m = (lo + hi) >> 1; if (t[m].at + t[m].ms < ms - NEAR) lo = m + 1; else hi = m; }
  for (let i = lo; i < t.length && t[i].at < ms + NEAR; i++) {
    const s = t[i];
    if (!s.sound) { pull(REST, s.at + 60, Math.max(20, s.ms - 100), 1); continue; }
    const size = (s.stressed ? 1.08 : s.weak ? 0.72 : 0.88) * (1 + 0.09 * vary(i + s.at)), g = GLIDE[s.sound];
    if (g) { pull(POSE[g[0]], s.at, s.ms * g[2], size); pull(POSE[g[1]], s.at + s.ms * g[2], s.ms * (1 - g[2]), 1); } else if (POSE[s.sound]) pull(POSE[s.sound], s.at, s.ms, 'MBPFVSZ'.includes(s.sound) ? 1 : size);
    if ('MBP'.includes(s.sound)) { const held = s.at + s.ms * 0.88; press = Math.max(press, ms < s.at ? ease(1 - (s.at - ms) / 60) : ms < held ? 1 : ease(1 - (ms - held) / (s.sound === 'M' ? 60 : 42))); }
    if ('FV'.includes(s.sound)) tuck = Math.max(tuck, ms < s.at + s.ms * 0.2 ? ease(1 - (s.at + s.ms * 0.2 - ms) / 70) : ms < s.at + s.ms * 0.8 ? 1 : ease(1 - (ms - s.at - s.ms * 0.8) / 65));
  }
  // Before the first sound and after the last she is at rest.
  const end = t.total ?? 0; for (const [edge, side] of [[t[0]?.at ?? 0, -1], [end, 1]]) { const past = side * (ms - edge); if (past > -120) pull(REST, side < 0 ? edge - 400 : edge + 40, 360, 1); }
  const out = { jaw: sum.jaw / (by.j || 1), gap: sum.gap / (by.g || 1), teeth: sum.teeth / (by.g || 1), wide: sum.wide / (by.r || 1), out: sum.out / (by.r || 1), tongue: Math.min(1, sum.tongue), press, tuck };
  out.gap *= 1 - press; out.jaw *= 1 - 0.35 * press; out.tongue *= 1 - press;
  return out;
}

// Keeps the mouth moving while she "speaks" text with no sound, one word at a time as it is written.
export class Reader {
  constructor() { this.clear(); }
  clear() { this.t = Object.assign([], { total: 0 }); this.ms = 0; this.part = ''; this.idle = 0; }
  get busy() { return this.part !== '' || this.ms < this.t.total; }
  add(text) { this.part += text; this.idle = 0; const i = this.part.search(/\s\S*$/); if (i >= 0) { this.take(this.part.slice(0, i)); this.part = this.part.slice(i + 1); } }
  take(text) {
    if (!text.trim() || this.t.total - this.ms > 40000) return;
    if (this.ms >= this.t.total) this.clear();
    const more = track(text), from = this.t.total, lead = from ? EASE : 0; for (const s of more) this.t.push({ ...s, at: s.at + from - lead }); this.t.total = from + more.total - lead;
    const stop = /[.!?…]["')]*$/.test(text.trim()) ? STOP : /[,;:—–]$/.test(text.trim()) ? COMMA : 0; if (stop) { this.t.push({ sound: null, at: this.t.total, ms: stop }); this.t.total += stop; }
  }
  step(dt) {
    if (this.part && (this.idle += dt) > 0.25) { const p = this.part; this.part = ''; this.take(p); }
    if (this.ms >= this.t.total) return null;
    this.ms += dt * 1000 * 1.1; return mouthAt(this.t, this.ms);
  }
}
