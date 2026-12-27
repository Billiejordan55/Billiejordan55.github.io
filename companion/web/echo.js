// On a call the microphone stays open while she talks, so it can pick her up from the speakers.
// This keeps what the viewer said and drops what is only her own words coming back.
const words = t => t.toLowerCase().normalize('NFKC').replace(/[’']/g, '').match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
const HOLD = /^(?:(?:hey|ok|okay|no|sorry|oh)\s+)?(?:stop|wait|hang on|hold on|one sec|pause|shut up|enough)\b/i;

// The viewer's part of what was heard while she was saying `hers`, or '' when it is only her, or too little to be sure.
export function withoutEcho(heard, hers) {
  const mine = words(heard); if (!mine.length) return '';
  const said = words(hers), known = new Set(said), pairs = new Set(said.slice(1).map((w, i) => `${said[i]} ${w}`));
  // A word is hers when it comes with a neighbour of hers. Alone, it is hers if she used it at all.
  const echo = mine.map((w, i) => mine.length === 1 ? known.has(w) : pairs.has(`${mine[i - 1]} ${w}`) || pairs.has(`${w} ${mine[i + 1]}`));
  const from = echo.indexOf(false); if (from < 0) return '';
  const fresh = echo.filter(e => !e).length, novel = mine.filter((w, i) => !echo[i] && !known.has(w)).length, rest = heard.trim().split(/\s+/).slice(from).join(' ');
  if (HOLD.test(rest)) return rest;
  // Recognition mishears a word of hers now and then, so one or two odd ones among many are not an interruption.
  return fresh >= 2 && (novel >= 2 || fresh >= 4) && fresh / (mine.length - from) >= 0.5 ? rest : '';
}
