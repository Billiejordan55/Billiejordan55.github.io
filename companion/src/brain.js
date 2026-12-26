import fs from 'node:fs';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { JOINTS, SLOTS, ALL_VALUES, MOVE_NAMES, cleanMove } from './moves.js';
import { DEFAULTS as PERSON, READER_PROMPT, system, situation, recall } from './prompts.js';

export const DEFAULTS = { ...PERSON, chatModel: 'claude-opus-5-6' };
const FAST = 'claude-haiku-5-5';
const HISTORY = 60, TRIM = 20; // send up to 60 messages, dropping 20 at a time so the cached start stays the same between trims

const MoveSchema = z.object({
  action: z.enum(['none', 'move', 'stop', 'rest']),
  steps: z.array(z.object({
    use: z.enum(MOVE_NAMES).optional(), speed: z.number().optional(), seconds: z.number(), hold: z.number(),
    joints: z.array(z.object({ joint: z.enum(Object.keys(JOINTS)), value: z.number() })),
    poses: z.array(z.object({ slot: z.enum(SLOTS), value: z.enum(ALL_VALUES) })),
  })),
  repeat: z.number(), after: z.enum(['rest', 'hold']),
});
const MemorySchema = z.object({ add: z.array(z.string()), remove: z.array(z.string()) });

export class Brain {
  constructor(dir, { clientOptions = {} } = {}) {
    this.dir = dir; this.clientOptions = clientOptions; fs.mkdirSync(dir, { recursive: true });
    this.settings = { ...DEFAULTS, ...this.read('settings.json', {}) };
    this.history = this.read('history.json', []); this.memory = this.read('memory.json', []);
    this.start = Math.max(0, this.history.length - HISTORY);
  }
  read(f, d) {
    const p = path.join(this.dir, f);
    if (!fs.existsSync(p)) return d;
    try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { fs.renameSync(p, `${p}.damaged-${Date.now()}`); return d; }
  }
  write(f, v) { const p = path.join(this.dir, f); fs.writeFileSync(`${p}.tmp`, JSON.stringify(v, null, 1)); fs.renameSync(`${p}.tmp`, p); }
  setKey(key) { this.client = key ? new Anthropic({ apiKey: key, ...this.clientOptions }) : null; }
  saveSettings(s) { for (const k of ['name', 'personality', 'chatModel']) if (typeof s[k] === 'string' && s[k].trim()) this.settings[k] = s[k].trim(); this.write('settings.json', this.settings); }
  forget(id) { this.memory = this.memory.filter(m => m.id !== id); this.write('memory.json', this.memory); }
  clear() { this.history = []; this.memory = []; this.start = 0; this.write('history.json', []); this.write('memory.json', []); }

  // Plain English to a movement. Separate from the chat so the body doesn't wait for the reply.
  async readCommand(text, now) {
    const recent = this.history.slice(-4).map(m => `${m.role === 'user' ? 'User' : 'Her'}: ${m.content}`).join('\n');
    const r = await this.client.messages.parse({
      model: FAST, max_tokens: 8000, output_config: { effort: 'low', format: zodOutputFormat(MoveSchema) },
      system: [{ type: 'text', text: READER_PROMPT, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: `${recent ? `Earlier:\n${recent}\n\n` : ''}${situation(now, this.lastMove)}Latest message from the user:\n${text}` }],
    });
    const m = r.stop_reason === 'end_turn' ? r.parsed_output : null;
    if (!m || m.action === 'none') return null;
    if (m.action !== 'move') return { action: m.action };
    const move = cleanMove(m); if (move) this.lastMove = recall({ move, raw: m }); return move && { action: 'move', move };
  }

  async reply(text, onText) {
    this.history.push({ role: 'user', content: text });
    if (this.history.length - this.start > HISTORY) this.start += TRIM;
    while (this.history[this.start] && this.history[this.start].role !== 'user') this.start++;
    const today = new Date().toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const known = this.memory.length ? this.memory.map(m => `- ${m.text} (${m.when})`).join('\n') : '- Nothing yet. You have only just met.';
    let full = '';
    try {
      const stream = this.client.beta.messages.stream({
        model: this.settings.chatModel, max_tokens: 16000, output_config: { effort: 'low' },
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
        cache_control: { type: 'ephemeral' },
        system: [{ type: 'text', text: system(this.settings), cache_control: { type: 'ephemeral' } },
          { type: 'text', text: `Today is ${today}.\n\nWhat you remember about the user:\n${known}` }],
        messages: this.history.slice(this.start),
      });
      stream.on('text', d => { full += d; onText(d); });
      const done = await stream.finalMessage();
      if (done.stop_reason === 'refusal') { const m = full.trim() ? '' : "I'd rather not get into that one. Something else?"; full += m; if (m) onText(m); }
      if (!full.trim()) throw new Error('empty reply');
    } catch (e) {
      this.history.pop(); throw e; // so a failed message can simply be sent again
    }
    this.history.push({ role: 'assistant', content: full.trim() });
    this.write('history.json', this.history);
    return full;
  }

  // After each exchange, keep anything worth knowing next week.
  async remember() {
    const last = this.history.slice(-2); if (last.length < 2) return false;
    const r = await this.client.messages.parse({
      model: FAST, max_tokens: 4000, output_config: { effort: 'low', format: zodOutputFormat(MemorySchema) },
      system: `You keep the long-term memory of a companion called ${this.settings.name}. From the latest exchange, add short standalone facts the user stated about themselves, people and things in their life, plans, preferences, or something the two of them agreed. Write each in the third person ("Their sister is called Priya."), using "they" unless the user has said otherwise. Only record what the user actually said; never guess, and never record what ${this.settings.name} made up. Skip small talk, movement commands and anything already known. Most exchanges add nothing. In remove, list the ids of facts that are now wrong or that the user asked to forget.`,
      messages: [{ role: 'user', content: `Known facts:\n${this.memory.map(m => `[${m.id}] ${m.text}`).join('\n') || '(none)'}\n\nLatest exchange:\nUser: ${last[0].content}\n${this.settings.name}: ${last[1].content}` }],
    });
    const m = r.stop_reason === 'end_turn' ? r.parsed_output : null;
    if (!m || (!m.add.length && !m.remove.length)) return false;
    const when = new Date().toLocaleDateString('en-CA');
    this.memory = this.memory.filter(x => !m.remove.includes(x.id));
    let n = Math.max(0, ...this.memory.map(x => +x.id.slice(1) || 0));
    for (const t of m.add.slice(0, 8)) if (t.trim()) this.memory.push({ id: `m${++n}`, text: t.trim().slice(0, 300), when });
    this.memory = this.memory.slice(-300);
    this.write('memory.json', this.memory); return true;
  }
}

export function explain(e) {
  if (e instanceof Anthropic.AuthenticationError) return 'That API key was not accepted. Check it in Settings.';
  if (e instanceof Anthropic.PermissionDeniedError) return 'This API key is not allowed to use the chosen model. Try another model in Settings.';
  if (e instanceof Anthropic.NotFoundError) return 'The chosen model is not available to this API key. Try another model in Settings.';
  if (e instanceof Anthropic.RateLimitError) return 'Too many messages for this API key right now. Wait a minute and try again.';
  if (e instanceof Anthropic.APIConnectionError) return "Can't reach the AI service. Check the internet connection and try again.";
  if (e instanceof Anthropic.APIError) return /credit balance/i.test(e.message) ? 'The API account is out of credit. Add some at platform.claude.com, then try again.' : `The AI service returned an error (${e.status ?? 'unknown'}). ${String(e.message).slice(0, 200)}`;
  return 'Something went wrong and there was no reply. Try sending it again.';
}
