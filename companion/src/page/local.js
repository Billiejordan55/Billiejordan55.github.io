// Stands in for what claude.ai gives the browser page, so that the chat and memory code in web/mind.js runs here unchanged:
// sample (asking Claude), db (the documents, kept on this PC) and user (there is only one).
export function localClaude(desk, { docs, hasKey }) {
  const store = new Map(docs), subs = new Set(), copy = v => structuredClone(v);
  const snap = p => ({ id: p.split('/').pop(), exists: store.has(p), data: () => copy(store.get(p)), metadata: { fromCache: false } });
  const changed = p => { for (const s of [...subs]) if (s.path === p || p.startsWith(`${s.path}/`)) s.send(); };
  const watch = (path, read) => f => { const s = { path, send: () => queueMicrotask(() => subs.has(s) && f(read())) }; subs.add(s); s.send(); return () => subs.delete(s); };
  const take = (p, v) => { if (v === null) store.delete(p); else store.set(p, copy(v)); changed(p); };
  desk.onDoc(take); // changed in the other window
  const save = async (p, v) => { try { await desk.put(p, v); } catch { throw { code: 'unavailable' }; } take(p, v); };
  const doc = p => ({ get: async () => snap(p), onSnapshot: watch(p, () => snap(p)), set: v => save(p, copy(v)), delete: () => save(p, null) });
  const list = (p, key, dir, max = Infinity) => {
    const read = () => {
      const d = [...store.keys()].filter(k => k.startsWith(`${p}/`) && !k.slice(p.length + 1).includes('/')).map(snap);
      if (key) d.sort((a, b) => (a.data()[key] - b.data()[key]) * (dir === 'desc' ? -1 : 1)); return { docs: d.slice(0, max), metadata: { fromCache: false } };
    };
    return { doc: id => doc(`${p}/${id}`), orderBy: (k, d) => list(p, k, d, max), limit: n => list(p, key, dir, n), get: async () => read(), onSnapshot: watch(p, read) };
  };

  let last = 0; const waiting = new Map(); desk.onDelta((id, delta) => waiting.get(id)?.(delta));
  const ask = async (input, quick, onText) => {
    const id = ++last; let got = 0; if (onText) waiting.set(id, d => { got += d.length; onText(d); });
    try {
      const r = await desk.sample(id, input, quick); if (r.code) throw r;
      if (onText && got < r.text.length) onText(r.text.slice(got)); // the whole reply can overtake its last pieces, which are then ignored
      return r.text;
    } finally { waiting.delete(id); }
  };
  const sample = async (input, { onText } = {}) => { let text = ''; return { text: await ask(input, false, onText && (delta => { text += delta; onText({ delta, text }); })), truncated: false }; };
  sample.json = async (input, { modelTier } = {}) => {
    const text = await ask(input, modelTier === 'quick'), from = text.indexOf('{'), to = text.lastIndexOf('}');
    try { return JSON.parse(text.slice(from, to + 1)); } catch { throw { code: 'not_json' }; }
  };
  const caps = { sample, db: { collection: p => list(p), doc }, user: { id: async () => 'me' } };
  return { use: async n => n === 'sample' && !hasKey() ? null : caps[n] ?? null };
}

export function explain(e) {
  switch (e?.code) {
    case 'no_key': case 'sampling_disabled': return 'I need a Claude API key before I can talk. You can add one in Settings.';
    case 'bad_key': return 'That API key was not accepted. Check it in Settings.';
    case 'no_model': return 'This API key can’t use the chosen model. Try the other one in Settings.';
    case 'too_many': return 'Too many messages for this API key right now. Wait a minute, then send it again.';
    case 'offline': return 'Claude can’t be reached. Check the internet connection, then send it again.';
    case 'no_credit': return 'The API account is out of credit. Add some at platform.claude.com, then send it again.';
    case 'refused': return 'I can’t answer that one. Try putting it another way.';
    default: return 'No reply came back. Try sending it again.';
  }
}
