// One person's saved documents. The person always comes from their session, never from the request, so there is no way to
// ask for someone else's. A path is like `person` or `lists/chat/c17`: the part before the last slash is the list it is in.
import { keyFor, seal, open } from './seal.js';

const PART = /^[A-Za-z0-9_.~-]{1,120}$/, MOST_BYTES = 512 * 1024, PAGE = 200;
export class Refused extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
function parts(path, odd) {
  const p = String(path ?? '').split('/');
  if (p.length > 7 || !p.every(x => PART.test(x)) || p.length % 2 !== odd) throw new Refused(400, 'bad_path'); return p;
}
const listOf = path => path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';

export class Store {
  constructor(env, userId) { this.db = env.DB; this.user = userId; this.key = keyFor(env, userId); }
  async read(row) { return { id: row.path.slice(row.path.lastIndexOf('/') + 1), data: JSON.parse(await open(await this.key, `${this.user}/${row.path}`, row.body)) }; }

  async get(path) {
    parts(path, 1);
    const row = await this.db.prepare('SELECT path, body FROM doc WHERE user_id = ? AND path = ?').bind(this.user, path).first();
    return row ? this.read(row) : null;
  }
  // A page of a list. `next` is where the following page starts, or null.
  async list(path, { by, dir, limit, from = 0 } = {}) {
    if (path) parts(path, 0);
    if (by && by !== 'at') throw new Refused(400, 'bad_order');
    from = Math.max(0, Math.floor(from) || 0); limit = Math.max(1, Math.floor(limit) || Infinity);
    const take = Math.min(limit, PAGE), order = by ? `at ${dir === 'desc' ? 'DESC' : 'ASC'}, path` : 'path';
    const { results } = await this.db.prepare(`SELECT path, body FROM doc WHERE user_id = ? AND list = ?${by ? ' AND at IS NOT NULL' : ''} ORDER BY ${order} LIMIT ? OFFSET ?`).bind(this.user, path, take + 1, from).all();
    return { docs: await Promise.all(results.slice(0, take).map(r => this.read(r))), next: results.length > take && take < limit ? from + take : null };
  }
  async set(path, data) {
    parts(path, 1);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Refused(400, 'bad_document');
    const text = JSON.stringify(data); if (text.length > MOST_BYTES) throw new Refused(413, 'too_large');
    const body = await seal(await this.key, `${this.user}/${path}`, text), at = Number.isFinite(data.at) ? data.at : null, old = 'SELECT size FROM doc WHERE user_id = ?1 AND path = ?3';
    try {
      // The limits are checks on the shelf table, so going over one undoes the whole batch.
      const [shelf] = await this.db.batch([
        this.db.prepare(`INSERT INTO shelf (user_id, rev, bytes, docs) VALUES (?1, 1, ?2, 1) ON CONFLICT (user_id) DO UPDATE SET rev = rev + 1, bytes = bytes + ?2 - COALESCE((${old}), 0), docs = docs + (NOT EXISTS (${old})) RETURNING rev`).bind(this.user, body.length, path),
        this.db.prepare('INSERT INTO doc (user_id, path, list, at, size, body) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, path) DO UPDATE SET at = excluded.at, size = excluded.size, body = excluded.body').bind(this.user, path, listOf(path), at, body.length, body),
      ]);
      return { rev: shelf.results[0].rev };
    } catch (e) { if (/CHECK constraint/i.test(e.message)) throw new Refused(413, 'resource_exhausted'); throw e; }
  }
  async delete(path) {
    parts(path, 1); const old = 'SELECT size FROM doc WHERE user_id = ?1 AND path = ?2';
    const [shelf] = await this.db.batch([
      this.db.prepare(`UPDATE shelf SET rev = rev + 1, bytes = bytes - COALESCE((${old}), 0), docs = docs - (EXISTS (${old})) WHERE user_id = ?1 RETURNING rev`).bind(this.user, path),
      this.db.prepare('DELETE FROM doc WHERE user_id = ? AND path = ?').bind(this.user, path),
    ]);
    return { rev: shelf.results[0]?.rev ?? 0 };
  }
  // Goes up with every change, so another device can tell in one small request whether to look again.
  async rev() { return { rev: (await this.db.prepare('SELECT rev FROM shelf WHERE user_id = ?').bind(this.user).first())?.rev ?? 0 }; }
}
