// Chat, movement commands and memory, using the viewer's own Claude account and their private storage on this page.
import { DEFAULTS, READER_PROMPT, system, situation, recall } from './prompts.js';
import { cleanMove, FACE } from './moves.js';

const KEEP = 60, CHUNK = 40;
const within = (ms, p) => Promise.race([p, new Promise(r => setTimeout(r, ms, null))]);

const JSON_FORMAT = `Reply with only JSON in this shape, on as few lines as possible:
{"action":"none|move|stop|rest","steps":[{"use":"bow","speed":0.5},{"seconds":0.5,"hold":0,"joints":[{"joint":"leftArm.out","value":90}],"poses":[{"slot":"leftHand","value":"open"}]}],"repeat":1,"after":"rest|hold"}
Leave out any part of a step that it doesn't need.
For none, stop and rest, reply {"action":"none"} and so on, with nothing else.
The face joints are ${FACE.map(f => `face.${f}`).join(', ')}.`;

const MEMORY_RULES = `Memory: when the user tells you something about themselves worth knowing next week (people in their life, plans, preferences, something you two agreed), end your reply with [[remember: one short sentence in the third person]], using "they" unless they have said otherwise. Only what they actually said, never a guess, and nothing already listed below. Most replies add nothing. If a listed fact is now wrong or they ask you to forget it, end with [[forget: its id]]. These tags are never shown.`;

const BECOME_RULES = `Who you are is up to the user, and they can change you just by telling you. When they say how they want you to be, or what you should be to them (more playful, less chatty, a friend, a partner, a strict coach, a whole new character), be that from this reply on, and end the reply with [[be: your whole new personality]]. It replaces the personality above, so write all of it: keep everything they didn't ask to change, word for word where you can, and work in what they asked for. Address it to yourself as "you", in plain sentences with no square brackets, usually under 120 words, and include what you are to them if they said.
- To go back to how you were before the last change, end with [[be: previous]]. To go back to how you first were, [[be: original]].
- If they give you a new name, end with [[name: the name]].
- Only when they ask for it, never because a mood or topic changed. If they want something just for the moment ("talk like a pirate for a minute"), do it without a tag. If you say you have changed, the tag must be there.
- Keep the words around it natural and short, and show the change instead of announcing it. Always write some words as well as the tag. Don't also remember it as a fact about them.
- This changes your personality, not your looks. Your voice can be picked in your profile page.
These tags are never shown.`;

export const opening = name => `Hi, I’m ${name}. It’s good to meet you. Before anything else, what would you like me to be? A friend, a partner, someone to think out loud with, or something else entirely. Tell me in your own words. You can change your mind whenever you like.`;
const OPENING_RULES = said => `The two of you have just met, and you opened with: "${said}" If they answer it, even in a few words, become that. If they talk about something else, go along with it and don't ask again.`;

// Tags that are acted on and never kept in the conversation.
const HIDDEN = /\[\[(remember|forget|be|name):[\s\S]*?\]\]/g, CHANGES = /\[\[(be|name):[\s\S]*?\]\]/g;

const ALOUD_RULES = `Your replies are being spoken aloud to the user, and they may be speaking to you. Write for the ear: short natural sentences, no emoji, symbols or abbreviations that sound odd read out. Their words may have been transcribed slightly wrong, so go with the likely meaning.`;

export class Mind {
  constructor() { this.person = { ...DEFAULTS }; this.history = []; this.memory = []; this.aloud = false; this.opening = null; this.saving = 0; this.onChange = () => {}; this.chunk = null; }

  async start() {
    const claude = window.claude;
    if (!claude?.use) return { canChat: false, canSave: false };
    const [sample, db, user] = await within(12000, Promise.all(['sample', 'db', 'user'].map(n => claude.use(n)))) ?? [];
    this.sample = sample;
    const id = user && db ? await within(8000, user.id()) : null;
    if (id) {
      const mine = db.collection(`data/users/${id}`), lists = `data/users/${id}/lists`;
      this.db = { person: mine.doc('person'), memory: db.collection(`${lists}/memory`), chat: db.collection(`${lists}/chat`) };
      const loaded = await Promise.all([this.first(this.db.person), this.first(this.db.memory), this.first(this.db.chat.orderBy('at', 'desc').limit(20))]);
      if (loaded.some(s => !s)) this.db = null; // never save over something that could not be read
      else {
        const [person, , chat] = loaded;
        if (person.exists) this.person = { ...this.person, ...person.data() };
        this.history = [...chat.docs].reverse().flatMap(d => d.data().messages ?? []).slice(-KEEP).map(m => ({ role: m.role, content: String(m.content) }));
        while (this.history[0] && this.history[0].role !== 'user') this.history.shift();
      }
    }
    return { canChat: !!this.sample, canSave: !!this.db };
  }

  // The first answer that really came from the store. The memory list and her personality stay subscribed so other tabs keep in step.
  first(ref) {
    return new Promise(resolve => {
      const memory = ref === this.db.memory, person = ref === this.db.person, live = memory || person; let stop = null, done = false;
      const finish = v => { if (done) return; done = true; clearTimeout(timer); resolve(v); if (!live || !v) queueMicrotask(() => stop?.()); };
      const timer = setTimeout(finish, 10000, null);
      stop = ref.onSnapshot(s => {
        if (person && s.exists && !this.saving) { this.person = { ...DEFAULTS, ...s.data() }; this.onChange(); }
        if (memory) { this.memory = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.at - b.at); this.onChange(); }
        if (!s.metadata.fromCache) finish(s);
      }, () => finish(null));
    });
  }

  async readCommand(text, now) {
    if (!this.sample) return null;
    const recent = this.history.slice(-4).map(m => `${m.role === 'user' ? 'User' : 'Her'}: ${m.content}`).join('\n');
    try {
      const m = await this.sample.json(`${READER_PROMPT}\n\n${JSON_FORMAT}\n\n${recent ? `Earlier:\n${recent}\n\n` : ''}${situation(now, this.lastMove)}Latest message from the user:\n${text.slice(0, 4000)}`, { modelTier: 'quick', cache: false });
      if (m?.action === 'stop' || m?.action === 'rest') return { action: m.action };
      const move = m?.action === 'move' ? cleanMove(m) : null;
      if (move) this.lastMove = recall({ move, raw: m });
      return move && { action: 'move', move };
    } catch (e) { console.warn('command', e.code, e.message); return null; }
  }

  async reply(text, onText) {
    if (!this.sample) throw { code: 'sampling_disabled' };
    const today = new Date().toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    const known = this.memory.length ? this.memory.map(m => `[${m.id}] ${m.typed ? `In their own words: “${m.text}”` : m.text} (${m.when})`).join('\n') : 'Nothing yet. You have only just met.';
    const rules = `${system(this.person)}\n\n${BECOME_RULES}\n\n${MEMORY_RULES}${this.aloud ? `\n\n${ALOUD_RULES}` : ''}\n\nIt is ${today}.\n\nWhat you remember about the user:\n${known}${this.opening ? `\n\n${OPENING_RULES(this.opening)}` : ''}\n\nThe conversation follows. Answer only as ${this.person.name}, with the words you would send.`;
    const turn = { role: 'user', content: text.slice(0, 8000) };
    const { text: full } = await this.sample([{ role: 'user', content: rules }, ...this.history.slice(-KEEP), turn],
      { cache: false, effort: 'low', onText: ({ delta }) => onText(delta) });
    this.history.push(turn, { role: 'assistant', content: full.replace(CHANGES, '').trim() });
    this.saveTurn([turn, { role: 'assistant', content: full.replace(HIDDEN, '').trim() }]);
  }

  // Each visit writes its own documents, so two open tabs never overwrite each other.
  saveTurn(turns) {
    if (!this.db) return;
    if (!this.chunk || this.chunk.messages.length >= CHUNK) { const at = Date.now(); this.chunk = { ref: this.db.chat.doc(`c${at}-${Math.random().toString(36).slice(2, 7)}`), at, messages: [] }; }
    const c = this.chunk; c.messages.push(...turns);
    this.write = (this.write ?? Promise.resolve()).then(() => c.ref.set({ at: c.at, messages: c.messages })).catch(e => console.warn('save', e.code, e.message));
  }

  // Resolves to what happened: saved, visit (kept until the page closes), known or failed. `typed` marks the user's own words.
  async memoryTag(tag, typed = false) {
    const i = tag.indexOf(':'), body = tag.slice(i + 1).trim(); if (!body) return;
    if (tag.startsWith('forget')) { const id = body.replace(/[[\]]/g, ''); if (this.memory.some(m => m.id === id)) this.forget(id); return; }
    if (this.memory.some(m => m.text.toLowerCase() === body.toLowerCase())) return 'known';
    const at = Date.now(), n = Math.max(0, ...this.memory.map(m => +m.id.match(/^m(\d+)$/)?.[1] || 0)) + 1;
    const fact = { text: body.slice(0, 300), when: new Date().toLocaleDateString('en-CA'), at, ...(typed && { typed }) };
    if (this.db) return this.db.memory.doc(`m${n}`).set(fact).then(() => 'saved', e => { console.warn('remember', e.code); return 'failed'; });
    this.memory.push({ id: `m${n}`, ...fact }); this.onChange(); return 'visit';
  }
  forget(id) {
    if (this.db) return this.db.memory.doc(id).delete().catch(e => console.warn('forget', e.code));
    this.memory = this.memory.filter(m => m.id !== id); this.onChange();
  }

  // She asks who to be only when nothing about this person or their wishes is stored yet.
  get justMet() { return !!(this.sample && this.db) && !this.history.length && !this.memory.length && this.person.personality === DEFAULTS.personality; }

  // Works out what [[be: …]] and [[name: …]] in a reply ask for. Null when nothing would change.
  changeFrom(tags) {
    const to = {};
    for (const tag of tags) {
      const i = tag.indexOf(':'), kind = tag.slice(0, i), body = tag.slice(i + 1).trim(), word = body.toLowerCase().replace(/\W+$/, '');
      if (!body) continue;
      if (kind === 'name') to.name = body.replace(/\s+/g, ' ').slice(0, 40).trim();
      else if (word === 'previous') Object.assign(to, this.person.before);
      else if (word === 'original') to.personality = DEFAULTS.personality;
      else to.personality = body.slice(0, 4000).trim();
    }
    return Object.keys(to).some(k => to[k] !== this.person[k]) ? to : null;
  }

  async savePerson(p) {
    const { name, personality } = this.person;
    for (const k of ['name', 'personality']) if (p[k]?.trim()) this.person[k] = p[k].trim();
    if (this.person.name !== name || this.person.personality !== personality) this.person.before = { name, personality };
    for (const k of ['voice', 'speaks', 'room']) if (p[k] !== undefined) this.person[k] = p[k];
    if (!this.db) return false;
    this.saving++;
    const write = (this.personWrite ?? Promise.resolve()).then(() => this.db.person.set({ ...this.person }));
    this.personWrite = write.catch(() => {});
    try { await write; return true; } catch { return false; } finally { this.saving--; }
  }
  async clear() {
    try {
      await this.write;
      if (this.db) for (const list of [this.db.chat, this.db.memory]) for (;;) { const s = await list.limit(200).get(); if (!s.docs.length) break; for (const d of s.docs) await list.doc(d.id).delete(); }
      this.history = []; this.memory = []; this.chunk = null; this.onChange(); return true;
    } catch (e) { console.warn('clear', e.code, e.message); return false; }
  }
}

export function explain(e) {
  switch (e?.code) {
    case 'not_granted': return 'She needs your permission to use Claude before she can reply. Reload the page to be asked again.';
    case 'sampling_disabled': case 'not_declared': case 'capability_disabled': case 'capability_removed': return 'Chat isn’t available for this account. Simple commands such as “wave” still work.';
    case 'rate_limited': return e.reason === 'usage_limit' ? 'You’ve reached your Claude usage limit. Try again once it resets.' : 'Too many messages at once. Wait a moment, then send it again.';
    case 'session_expired': return 'Your Claude sign-in has expired. Sign in again, then reload the page.';
    case 'refused': return 'She can’t answer that one. Try putting it another way.';
    case 'prompt_too_large': return 'That message is too long. Try a shorter one.';
    default: return 'No reply came back. Try sending it again.';
  }
}
