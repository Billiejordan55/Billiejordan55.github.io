// Everything she keeps on this PC: her documents (chats, memories, personality) as one small file each, and the window's settings.
import fs from 'node:fs';
import path from 'node:path';

const GOOD = /^[\w-]+(\/[\w-]+)+$/; // a document path, such as data/users/me/lists/memory/m1
export class Store {
  constructor(dir) {
    this.dir = dir; this.docs = new Map(); fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
    for (const f of fs.readdirSync(path.join(dir, 'docs'))) {
      if (!f.endsWith('.json')) continue;
      const v = this.read(path.join('docs', f)); if (v) this.docs.set(f.slice(0, -5).replaceAll('~', '/'), v);
    }
  }
  // A file that can't be read is set aside, never written over.
  read(f) {
    const p = path.join(this.dir, f); if (!fs.existsSync(p)) return null;
    try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { fs.renameSync(p, `${p}.damaged-${Date.now()}`); return null; }
  }
  write(f, v) { const p = path.join(this.dir, f); fs.writeFileSync(`${p}.tmp`, JSON.stringify(v)); fs.renameSync(`${p}.tmp`, p); }
  // Saves one document, or deletes it when the value is null.
  put(doc, value) {
    if (!GOOD.test(doc) || doc.length > 180) throw new Error('bad document path');
    const f = path.join('docs', `${doc.replaceAll('/', '~')}.json`);
    if (value === null) { fs.rmSync(path.join(this.dir, f), { force: true }); this.docs.delete(doc); } else { this.write(f, value); this.docs.set(doc, value); }
  }
}
