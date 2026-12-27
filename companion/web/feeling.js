// The look that comes over her as she takes in what someone is writing or saying: quick, private to the page, and only a guess from the words.
// Her own reply then sets her face properly, with a [[face_…]] tag.
const any = (...w) => new RegExp(`(?<![\\p{L}])(?:${w.join('|')})(?![\\p{L}])`, 'iu');
// [her look, how strongly it shows, what brings it on]. The first match wins, so what matters most to be right about comes first.
const SIGNS = [
  ['hurt', 0.7, any('i hate you', 'shut up', 'you(\'re| are) (useless|stupid|dumb|annoying|ugly|the worst)', 'fuck (you|off)', 'go away')],
  ['concerned', 0.95, any('died', 'passed away', 'funeral', 'cancer', 'suicid\\w*', 'kill myself', 'hurt myself', 'grief', 'grieving', 'broke up', 'dumped me', 'divorce', 'miscarriage', 'in (the )?hospital', 'lost my (job|mum|mom|dad|dog|cat|friend|brother|sister|\\w+)', 'i want to die')],
  ['concerned', 0.8, any('sad', 'crying', 'cried', 'lonely', 'alone', 'depress\\w*', 'miserable', 'heartbroken', 'anxi\\w*', 'panic\\w*', 'scared', 'afraid', 'worried', 'stress\\w*', 'overwhelmed', 'exhausted', 'burn(t|ed) out', 'struggling', 'hopeless', 'hurts?', 'awful', 'terrible', 'rough (day|week|time)', 'bad (day|week|news)', 'can\'?t (cope|sleep)', 'sick', 'failed')],
  ['concerned', 0.8, /[😢😭😞😔😟😣😥😰🥺💔☹]|(^|\s):'?\(/u],
  ['touched', 0.8, any('thank you( so much)?', 'thanks', 'you(\'re| are) (so |really |very )?(kind|sweet|lovely|amazing|the best|great|beautiful|pretty|gorgeous|wonderful|adorable|cute)', 'i (love|adore|missed|miss|appreciate) (you|u|talking to you)', 'means a lot', 'love you', 'proud of you')],
  ['touched', 0.7, /[❤💕💖💗💓💞🥰😍😘🤗🫶💜💙💚🧡💛]/u],
  ['delighted', 0.8, any('i (got|landed) (the|a|my) (job|promotion|offer|place|house|part)', 'i (won|passed|did it|got in|made it)', 'we won', 'engaged', 'getting married', 'pregnant', 'good news', 'guess what', 'so (happy|excited)', 'can\'?t wait', 'best day', 'amazing news', 'yay+', 'woo+hoo+', 'yes{3,}')],
  ['delighted', 0.7, /[🎉🥳🤩🎊🙌]/u],
  ['laugh', 0.6, any('(ha){2,}h?', '(he){2,}', 'lo+l', 'lmf?ao+', 'rofl', 'funny', 'hilarious', 'joke')], ['laugh', 0.6, /[😂🤣😹]/u],
  ['playful', 0.7, any('bet you', 'dare you', 'tease', 'kidding', 'jk', 'cheeky')], ['playful', 0.6, /[😜😏😉😝🤪]|(^|\s);-?\)/u],
  ['concerned', 0.55, any('angry', 'furious', 'pissed( off)?', 'annoyed', 'annoying', 'frustrat\\w*', 'hate', 'unfair', 'sick of', 'fed up', 'so rude', 'ugh+')], ['concerned', 0.55, /[😠😡🤬]/u],
  ['amazed', 0.6, any('no way', 'oh my god', 'omg', 'wow+', 'unbelievable', 'insane', 'holy (shit|crap|cow)', 'you won\'?t believe')], ['amazed', 0.6, /[😮😲🤯😱]/u],
  ['skeptical', 0.5, any('(are you|you\'re) lying', 'prove it', 'the earth is flat', 'trust me')],
  ['warm', 0.8, any('tired', 'sleepy', 'good ?night', 'bedtime', 'hi+', 'hey+', 'hello', 'good (morning|evening|afternoon)', 'i\'?m (back|home)', 'cosy', 'relax\\w*')],
  ['smile', 0.6, any('happy', 'glad', 'great', 'good day', 'nice', 'love', 'fun', 'cool', 'awesome', 'excited', 'enjoy\\w*', 'favou?rite')], ['smile', 0.6, /[😀😃😄😁😊🙂☺😎👍]|(^|\s):-?[)D]/u],
  ['thinking', 0.4, any('what do you think', 'should i', 'explain', 'why (do|does|is|are|did)', 'how (do|does|can|would)', 'meaning of', 'philosoph\\w*')],
];
const NOT = /(?:\bnot|n[’']?t|\bnever|\bno longer|\bwithout)\s+(?:\w+\s+){0,2}$/i, GOOD = new Set(['delighted', 'smile', 'laugh']);

// What her face does with a piece of writing: { look, strength }, or null when there is nothing in it to go on.
export function feeling(text) {
  const t = String(text ?? '').replace(/’/g, "'").slice(-400); if (t.trim().length < 2) return null;
  for (const [look, strength, sign] of SIGNS) {
    const m = sign.exec(t); if (!m) continue;
    const no = NOT.test(t.slice(0, m.index)); if (no && look !== 'concerned') { if (GOOD.has(look)) return { look: 'concerned', strength: 0.6 }; continue; }
    if (no) return { look: 'warm', strength: 0.6 };
    const loud = /!{2,}/.test(t) || (t.length > 8 && t === t.toUpperCase() && /[A-Z]{4}/.test(t));
    return { look, strength: Math.min(1, strength * (loud ? 1.2 : 1)) };
  }
  return /\?\s*$/.test(t) ? { look: 'curious', strength: 0.6 } : null;
}
