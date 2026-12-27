// The server for the standalone version: sign-in, each person's saved data, and access to the AI.
import { makeAuth } from './auth.js';
import { Store, Refused } from './store.js';
import { think } from './brain.js';
import { outbox } from './mail.js';
import { within } from './tally.js';

const DAY = 86400;
const HEADERS = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Strict-Transport-Security': 'max-age=31536000' };
const ACCOUNT_POLICY = "default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
const json = (value, status = 200, headers = {}) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
const dress = (res, extra = {}) => { const out = new Response(res.body, res); for (const [k, v] of Object.entries({ ...HEADERS, ...extra })) out.headers.set(k, v); return out; };
const local = env => /^http:\/\/localhost(:|$)/.test(env.SITE_URL);

async function body(request, most) {
  if (!/^application\/json\b/.test(request.headers.get('Content-Type') ?? '')) throw new Refused(415, 'json_only');
  if (Number(request.headers.get('Content-Length')) > most) throw new Refused(413, 'too_large');
  const text = await request.text(); if (text.length > most) throw new Refused(413, 'too_large');
  try { return JSON.parse(text); } catch { throw new Refused(400, 'bad_json'); }
}

// Someone who gave a birth date under 18 can't simply try another one straight away in the same browser.
async function signUp(request, auth, env) {
  // Countries are opened one at a time, because the rules on companion apps and age checks differ. Unset means anywhere.
  if (env.COUNTRIES && !env.COUNTRIES.split(',').includes(request.cf?.country)) return json({ code: 'NOT_IN_COUNTRY' }, 400);
  if (/(?:^|;\s*)mira_age=no(?:;|$)/.test(request.headers.get('Cookie') ?? '')) return json({ code: 'ADULTS_ONLY' }, 400);
  const res = await auth.handler(request); if (res.ok) return res;
  const { code } = await res.clone().json().catch(() => ({})); if (code !== 'ADULTS_ONLY') return res;
  const out = new Response(res.body, res); out.headers.append('Set-Cookie', `mira_age=no; Path=/api/auth; Max-Age=${DAY}; HttpOnly; SameSite=Lax${local(env) ? '' : '; Secure'}`); return out;
}

async function data(request, url, store) {
  const q = url.searchParams, path = q.get('doc');
  if (url.pathname === '/api/data/rev') return json(await store.rev());
  if (request.method === 'GET') return json(path !== null ? await store.get(path) : await store.list(q.get('list') ?? '', { by: q.get('by'), dir: q.get('dir'), limit: Number(q.get('limit')), from: Number(q.get('from')) }));
  if (request.method === 'PUT') return json(await store.set(path, await body(request, 2 ** 20)));
  if (request.method === 'DELETE') return json(await store.delete(path));
  throw new Refused(405, 'bad_method');
}

// One question to the AI, answered as a line of JSON for each piece. The daily limit caps what any one account can cost.
async function ask(request, env, user) {
  if (request.method !== 'POST') throw new Refused(405, 'bad_method');
  const { input, json: wantsJson = false, tier = 'default', effort = 'low' } = await body(request, 2 ** 20) ?? {};
  const messages = typeof input === 'string' ? [{ role: 'user', content: input }] : input;
  if (!Array.isArray(messages) || !messages.length || messages.length > 200 || messages.at(-1)?.role !== 'user' || !messages.every(m => ['user', 'assistant'].includes(m?.role) && typeof m.content === 'string')) throw new Refused(400, 'bad_input');
  if (messages.reduce((n, m) => n + m.content.length, 0) > 200000) throw new Refused(413, 'prompt_too_large');
  if (!await within(env.DB, `ask:${user.id}`, Number(env.ASKS_PER_DAY ?? 400), DAY)) throw new Refused(429, 'rate_limited');
  const pieces = think(env, { messages: messages.map(({ role, content }) => ({ role, content })), json: wantsJson === true, tier, effort, signal: request.signal });
  const first = await pieces.next(), line = v => new TextEncoder().encode(`${JSON.stringify(v)}\n`); // a refusal still gets its own status
  return new Response(new ReadableStream({
    start(c) { if (!first.done) c.enqueue(line({ delta: first.value })); },
    async pull(c) {
      try { const p = await pieces.next(); if (p.done) { c.enqueue(line({ done: true })); c.close(); } else c.enqueue(line({ delta: p.value })); }
      catch (e) { console.error('ask', e.name); c.enqueue(line({ error: e.code ?? 'unavailable' })); c.close(); }
    },
    cancel() { return pieces.return(); },
  }), { headers: { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' } });
}

// Her page, exactly as it is everywhere else, plus one script that connects it to this server.
async function page(request, env, user) {
  const res = await env.ASSETS.fetch(new Request(new URL('/', request.url), { headers: { Accept: 'text/html' } }));
  const who = JSON.stringify(user ? { id: user.id, email: user.email } : null).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const named = new HTMLRewriter().on('head', { element(e) { e.prepend(`<meta name="mira-user" content="${who}"><script src="/bridge.js"></script>`, { html: true }); } }).transform(res);
  const plain = new Response(named.body, named); plain.headers.delete('ETag'); // it differs for each person
  return dress(plain, { 'Cache-Control': 'no-store', 'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'" });
}

async function route(request, env, ctx) {
  const url = new URL(request.url), at = url.pathname;
  if (at === '/dev/outbox' && env.MAIL === 'outbox' && local(env)) return json(outbox);
  const auth = makeAuth(env, p => ctx.waitUntil(p));
  if (at === '/api/auth/sign-up/email' && request.method === 'POST') return signUp(request, auth, env);
  if (at.startsWith('/api/auth/')) return auth.handler(request);
  if (at.startsWith('/account')) return dress(await env.ASSETS.fetch(request), { 'Content-Security-Policy': ACCOUNT_POLICY });

  const session = await auth.api.getSession({ headers: request.headers }), user = session?.user, allowed = user?.emailVerified && user.adultAt ? user : null;
  if (at === '/' || at === '/index.html') return page(request, env, allowed);
  if (!at.startsWith('/api/')) return new Response('Not found', { status: 404 });
  if (request.method !== 'GET' && request.headers.get('Origin') !== env.SITE_URL) throw new Refused(403, 'wrong_origin');
  if (!user) throw new Refused(401, 'session_expired');
  if (!allowed) throw new Refused(403, 'not_allowed');
  if (at === '/api/data' || at === '/api/data/rev') return data(request, url, new Store(env, user.id));
  if (at === '/api/ask') return ask(request, env, user);
  throw new Refused(404, 'not_found');
}

export default {
  async fetch(request, env, ctx) {
    try {
      if (!env.SITE_URL || !env.AUTH_SECRET || !env.DATA_KEY) throw new Error('SITE_URL, AUTH_SECRET and DATA_KEY must be set');
      if (!local(env) && env.MAIL === 'outbox') throw new Error('MAIL=outbox is only for your own machine');
      return dress(await route(request, env, ctx), {});
    } catch (e) {
      if (e instanceof Refused) return dress(json({ code: e.code }, e.status));
      console.error(e.name, e.message); // never the request, which may hold a private chat
      return dress(json({ code: 'unavailable' }, 500));
    }
  },
  // Nightly: sign-ups nobody confirmed within a week, and counters and links that have run out.
  async scheduled(_event, env) {
    const now = Date.now(), iso = t => new Date(t).toISOString();
    await env.DB.batch([
      env.DB.prepare('DELETE FROM user WHERE emailVerified = 0 AND createdAt < ?').bind(iso(now - 7 * DAY * 1000)),
      env.DB.prepare('DELETE FROM session WHERE expiresAt < ?').bind(iso(now)),
      env.DB.prepare('DELETE FROM verification WHERE expiresAt < ?').bind(iso(now)),
      env.DB.prepare('DELETE FROM rateLimit WHERE lastRequest < ?').bind(now - DAY * 1000),
      env.DB.prepare('DELETE FROM tally WHERE slot < ?').bind(Math.floor(now / 1000) - 2 * DAY),
    ]);
  },
};
