// Who answers. `think` yields the reply in pieces. The real one will call a paid AI with a key kept in the server's secrets.
// Until Jordan sets that up, this is a script that costs nothing and says so.
import { Refused } from './store.js';

const LINES = ['I heard you. My real voice isn’t connected here yet, so this line is scripted.', 'Still a scripted line, but your message is saved to your account.', 'I’m a stand-in for now. Try “wave”, or tell me “remember that I like jazz”.'];

function script({ messages, json }) {
  const last = messages.at(-1).content, said = last.split('\n').at(-1);
  if (json) return last.includes('"recap"') ? JSON.stringify({ recap: 'You talked for a while with the scripted stand-in.', words: [], facts: [], ahead: [], settled: [], opening: 'Welcome back. This greeting is scripted for now.' }) : '{"action":"none"}';
  const fact = /remember that (?:i|I)\b\s+(.{2,200}?)[.!]?$/i.exec(said);
  if (fact) return `I’ll remember that. [[remember: They said: I ${fact[1]}.]]`;
  return LINES[messages.length % LINES.length];
}

export async function* think(env, ask) {
  if (env.BRAIN !== 'script') throw new Refused(503, 'sampling_disabled');
  for (const piece of script(ask).match(/[\s\S]{1,12}/g)) yield piece;
}
