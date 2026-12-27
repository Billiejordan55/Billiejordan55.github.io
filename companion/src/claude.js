// Asks Claude with the user's own API key. The page behaves as it does on claude.ai: it calls sample(), which local.js passes on to here.
import Anthropic from '@anthropic-ai/sdk';
import { READER_PROMPT } from './prompts.js';

export const MODELS = ['claude-opus-5-6', 'claude-sonnet-5-6'];
const FAST = 'claude-haiku-5-5';
export const PLACE = `Where you are: you stand on the user's Windows desktop as a small hologram, beside their windows, and not in a room. There is no furniture, except a seat of light that appears when you sit. You can't see their screen, windows or files, and you never claim to. The user can drag you about, resize you and hide you. Some things you may be told about belong to the browser version and aren't here: the apartment and its rooms, things to do or play together, blackjack, music, the shop, changing clothes, places to visit and Ruby the dog. Don't offer them or use their tags here, and if they come up, say they are in the browser version. Settings here has your voice, the API key, the memories and a way to erase everything; there is no tutorial or list of shortcuts.`;

export class Claude {
  constructor(options = {}) { this.options = options; this.client = null; this.model = MODELS[0]; }
  setKey(key) { this.client = key ? new Anthropic({ apiKey: key, ...this.options }) : null; }

  // input: a prompt, or a list of messages. Gives { text }, or { code } when it failed.
  async sample(input, { quick = false, onText, signal } = {}) {
    if (!this.client) return { code: 'no_key' };
    let text = '';
    try {
      const messages = typeof input === 'string' ? [{ role: 'user', content: input }] : input;
      if (quick) {
        // The long instructions for movement never change, so they are kept warm between messages.
        const reader = typeof input === 'string' && input.startsWith(READER_PROMPT);
        const r = await this.client.messages.create({
          model: FAST, max_tokens: 8000, output_config: { effort: 'low' },
          ...(reader && { system: [{ type: 'text', text: READER_PROMPT, cache_control: { type: 'ephemeral' } }] }),
          messages: reader ? [{ role: 'user', content: input.slice(READER_PROMPT.length).trim() }] : messages,
        }, { signal });
        return { text: r.content.filter(b => b.type === 'text').map(b => b.text).join('') };
      }
      const stream = this.client.beta.messages.stream({
        model: this.model, max_tokens: 16000, output_config: { effort: 'low' },
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
        system: PLACE, messages,
      }, { signal });
      stream.on('text', d => { text += d; onText?.(d); });
      const done = await stream.finalMessage();
      if (!text.trim()) return { code: done.stop_reason === 'refusal' ? 'refused' : 'empty' };
      return { text };
    } catch (e) { return { code: codeOf(e), detail: String(e?.message ?? '').slice(0, 200) }; }
  }
}

export function codeOf(e) {
  if (e instanceof Anthropic.AuthenticationError) return 'bad_key';
  if (e instanceof Anthropic.PermissionDeniedError || e instanceof Anthropic.NotFoundError) return 'no_model';
  if (e instanceof Anthropic.RateLimitError) return 'too_many';
  if (e instanceof Anthropic.APIConnectionError) return 'offline';
  if (e instanceof Anthropic.APIError && /credit balance/i.test(e.message)) return 'no_credit';
  return 'failed';
}
