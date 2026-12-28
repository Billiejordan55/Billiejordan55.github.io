// Runs the whole site on this machine, with an empty database of its own, and a small client that keeps cookies.
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('..', import.meta.url)), wrangler = join(cwd, 'node_modules/wrangler/bin/wrangler.js');
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' };
export const PASSWORD = 'correct horse battery', ADULT = '1990-05-17';

export async function startSite({ port, vars = {} }) {
  execFileSync(process.execPath, ['build.mjs'], { cwd, env });
  const store = mkdtempSync(join(tmpdir(), 'mira-')), url = `http://localhost:${port}`, secret = () => randomBytes(32).toString('base64');
  const sql = command => JSON.parse(execFileSync(process.execPath, [wrangler, 'd1', 'execute', 'DB', '--local', '--json', '--persist-to', store, '--command', command], { cwd, env, stdio: ['ignore', 'pipe', 'ignore'] }))[0].results;
  execFileSync(process.execPath, [wrangler, 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', store], { cwd, env, stdio: 'ignore' });
  const all = { SITE_URL: url, AUTH_SECRET: secret(), DATA_KEY: secret(), MAIL: 'outbox', BRAIN: 'script', COUNTRIES: '', ...vars };
  const child = spawn(process.execPath, [wrangler, 'dev', '--port', port, '--inspector-port', port + 1000, '--persist-to', store, '--test-scheduled', ...Object.entries(all).flatMap(([k, v]) => ['--var', `${k}:${v}`])], { cwd, env, detached: true });
  let log = ''; child.stdout.on('data', d => { log += d; }); child.stderr.on('data', d => { log += d; });
  for (let i = 0; ; i++) { if (await fetch(`${url}/api/data`).then(r => r.status === 401, () => false)) break; if (i > 120) throw new Error(`The site did not start.\n${log}`); await new Promise(r => setTimeout(r, 500)); }
  const mails = async to => (await (await fetch(`${url}/dev/outbox`)).json()).filter(m => m.to === to);
  return { url, sql, mails, log: () => log, stop() { try { process.kill(-child.pid); } catch { /* already gone */ } rmSync(store, { recursive: true, force: true }); } };
}

let visitors = 0;
export function visitor(site, ip = `203.0.113.${++visitors}`) {
  const jar = new Map();
  const v = {
    jar,
    async call(method, path, body, headers = {}) {
      const res = await fetch(site.url + path, { method, redirect: 'manual', headers: { Origin: site.url, 'CF-Connecting-IP': ip, Cookie: [...jar].map(c => c.join('=')).join('; '), ...(body !== undefined && { 'Content-Type': 'application/json' }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
      for (const c of res.headers.getSetCookie()) { const [pair, ...rest] = c.split('; '), i = pair.indexOf('='); if (rest.some(r => /^max-age=0$/i.test(r))) jar.delete(pair.slice(0, i)); else jar.set(pair.slice(0, i), pair.slice(i + 1)); }
      const text = await res.text(); let data = text; try { data = JSON.parse(text); } catch { /* not JSON */ }
      return { status: res.status, data, headers: res.headers };
    },
    get: path => v.call('GET', path), post: (path, body = {}) => v.call('POST', path, body), put: (path, body) => v.call('PUT', path, body), del: path => v.call('DELETE', path),
    signUp: (email, more = {}) => v.post('/api/auth/sign-up/email', { name: 'Sam', email, password: PASSWORD, birthDate: ADULT, callbackURL: '/account/?confirmed=1', ...more }),
    signIn: (email, password = PASSWORD) => v.post('/api/auth/sign-in/email', { email, password }),
    follow: link => v.get(link.slice(site.url.length)),
    async join(email) { await v.signUp(email); await v.follow((await site.mails(email)).at(-1).link); const r = await v.signIn(email); if (r.status !== 200) throw new Error(`could not sign in: ${JSON.stringify(r.data)}`); return v; },
  };
  return v;
}
