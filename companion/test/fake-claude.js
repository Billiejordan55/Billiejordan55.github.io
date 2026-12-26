// A stand-in for window.claude: a small in-memory store and scripted replies. Works in Node and in a page.
export function fakeClaude({ docs = {}, replies = [], failWrites = false, notes = [] } = {}) {
  const store = new Map(Object.entries(docs)), subs = new Set(), prompts = [], me = 'data/users/u1';
  const state = { store, prompts, replies, failWrites, writes: [], asked: [] };
  const snap = p => ({ id: p.split('/').pop(), exists: store.has(p), data: () => structuredClone(store.get(p)), metadata: { fromCache: false } });
  const changed = p => { for (const s of [...subs]) if (s.path === p || p.startsWith(`${s.path}/`)) s.send(); };
  const watch = (path, read) => f => { const s = { path, send: () => queueMicrotask(() => subs.has(s) && f(read())) }; subs.add(s); s.send(); return () => subs.delete(s); };
  state.put = (p, v) => { store.set(p, v); changed(p); };
  const doc = p => ({
    get: async () => snap(p), onSnapshot: watch(p, () => snap(p)), delete: async () => { store.delete(p); changed(p); },
    set: async v => { if (state.failWrites) throw { code: 'unavailable' }; state.writes.push(p); state.put(p, structuredClone(v)); },
  });
  const list = (p, key, dir, max = Infinity) => {
    const read = () => { let d = [...store.keys()].filter(k => k.startsWith(`${p}/`) && !k.slice(p.length + 1).includes('/')).map(snap); if (key) d.sort((a, b) => (a.data()[key] - b.data()[key]) * (dir === 'desc' ? -1 : 1)); return { docs: d.slice(0, max), metadata: { fromCache: false } }; };
    return { doc: id => doc(`${p}/${id}`), orderBy: (k, d) => list(p, k, d, max), limit: n => list(p, key, dir, n), get: async () => read(), onSnapshot: watch(p, read) };
  };
  const sample = async (input, { onText } = {}) => {
    prompts.push(input); const text = replies.shift() ?? 'Okay.';
    for (const delta of text.match(/[\s\S]{1,7}/g)) { onText?.({ delta, text }); await null; }
    return { text, truncated: false };
  };
  sample.json = async text => { if (!text.includes('"recap"')) return { action: 'none' }; state.asked.push(text); await null; return notes.shift() ?? {}; };
  const caps = { sample, db: { collection: p => list(p), doc }, user: { id: async () => 'u1' } };
  return { claude: { use: async n => caps[n] ?? null }, state, me };
}
