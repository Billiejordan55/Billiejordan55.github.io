// Runs before Mira's own page. Her page asks claude.ai for storage, a user and an AI through window.claude; this answers the
// same questions from this server, for the person who is signed in. So her page is the same file in both places.
(() => {
  const me = JSON.parse(document.querySelector('meta[name=mira-user]')?.content ?? 'null');
  const fail = (code, message = code) => Object.assign(new Error(message), { code });
  async function call(path, { method = 'GET', body, signal } = {}) {
    let res; try { res = await fetch(path, { method, signal, credentials: 'same-origin', ...(body !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }); }
    catch (e) { throw e.name === 'AbortError' ? e : fail('unavailable'); }
    if (!res.ok) throw fail((await res.json().catch(() => ({}))).code ?? 'unavailable');
    return res;
  }

  // ---- saved data ----
  const root = `data/users/${me?.id}`, watching = new Set(), LOOK_EVERY = 10000;
  let rev = null, looking = null;
  function inside(path) {
    if (path === root) return ''; if (path.startsWith(`${root}/`)) return path.slice(root.length + 1);
    throw fail('permission_denied', `Only ${root}/ can be used here`);
  }
  const shot = (id, data) => ({ id, exists: data !== undefined, data: () => data === undefined ? undefined : structuredClone(data), metadata: { fromCache: false } });
  function watch(path, get) {
    return (next, error) => {
      const w = { path, last: null, asked: 0, async look() { const n = ++w.asked; try { const s = await get(); if (n !== w.asked || !watching.has(w)) return; const now = JSON.stringify(s.docs ? s.docs.map(d => [d.id, d.data()]) : [s.exists, s.data()]); if (now !== w.last) { w.last = now; next(s); } } catch (e) { if (n === w.asked && watching.has(w) && w.last === null) { watching.delete(w); error?.(e); } } } };
      watching.add(w); w.look(); return () => watching.delete(w);
    };
  }
  // After a change here, only what it touches is looked at again. If the count jumped, another device wrote something too.
  function wrote(path, now) {
    const alone = rev !== null && now === rev + 1; if (now > (rev ?? 0)) rev = now;
    for (const w of watching) if (!alone || w.path === path || path.startsWith(w.path && `${w.path}/`)) w.look();
  }
  // Asks whether anything changed elsewhere, such as on the person's phone.
  function lookAround() {
    if (!watching.size || document.hidden) return; // nothing to keep in step
    looking ??= call('/api/data/rev').then(r => r.json()).then(r => { const moved = rev !== null && r.rev > rev; rev = Math.max(rev ?? 0, r.rev); if (moved) for (const w of watching) w.look(); })
      .catch(() => {}).finally(() => { looking = null; });
  }
  function doc(full) {
    const path = inside(full), id = path.split('/').at(-1), at = `/api/data?doc=${encodeURIComponent(path)}`;
    const get = async () => shot(id, (await (await call(at)).json())?.data);
    const set = async data => wrote(path, (await (await call(at, { method: 'PUT', body: data })).json()).rev);
    return {
      id, path: full, get, set, onSnapshot: watch(path, get),
      update: async part => { const s = await get(); if (!s.exists) throw fail('not_found'); await set({ ...s.data(), ...part }); },
      delete: async () => wrote(path, (await (await call(at, { method: 'DELETE' })).json()).rev),
      collection: name => collection(`${full}/${name}`),
    };
  }
  function collection(full, { by = null, dir = 'asc', max = Infinity } = {}) {
    const path = inside(full), order = by && by !== 'at' ? by : null; // the server sorts by time, anything else is sorted here
    const get = async () => {
      const docs = [];
      for (let from = 0; from !== null;) {
        const q = new URLSearchParams({ list: path, from }); if (by === 'at') { q.set('by', by); q.set('dir', dir); } if (!order && max < Infinity) q.set('limit', max - docs.length);
        const page = await (await call(`/api/data?${q}`)).json(); docs.push(...page.docs); from = docs.length >= max && !order ? null : page.next;
      }
      if (order) docs.sort((a, b) => (a.data[order] > b.data[order] ? 1 : a.data[order] < b.data[order] ? -1 : 0) * (dir === 'desc' ? -1 : 1));
      const all = docs.slice(0, max).map(d => shot(d.id, d.data)); return { docs: all, size: all.length, empty: !all.length, metadata: { fromCache: false } };
    };
    return {
      path: full, get, onSnapshot: watch(path, get), doc: id => doc(`${full}/${id}`), add: async data => { const d = doc(`${full}/${crypto.randomUUID()}`); await d.set(data); return d; },
      orderBy: (k, d = 'asc') => collection(full, { by: k, dir: d, max }), limit: n => collection(full, { by, dir, max: n }),
    };
  }

  // ---- the AI ----
  async function sample(input, { onText, signal, modelTier, effort, json = false } = {}) {
    const res = await call('/api/ask', { method: 'POST', signal, body: { input, json, tier: modelTier, effort } }), reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let text = '', rest = '', ended = false;
    for (;;) {
      const { done, value } = await reader.read().catch(e => { throw e.name === 'AbortError' ? e : Object.assign(fail('unavailable'), { text }); }); if (done) break;
      const lines = (rest + value).split('\n'); rest = lines.pop();
      for (const l of lines) { const p = JSON.parse(l); if (p.error) throw Object.assign(fail(p.error), { text }); if (p.done) ended = true; if (p.delta) { text += p.delta; onText?.({ text, delta: p.delta }); } }
    }
    if (!ended) throw Object.assign(fail('unavailable'), { text });
    return { text, truncated: false };
  }
  sample.json = async (input, opts) => { const { text } = await sample(input, { ...opts, onText: undefined, json: true }); try { return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch { throw fail('bad_json'); } };
  sample.limits = async () => ({ images: false, webSearch: false });

  const downloads = { async save({ filename, data }) { const a = document.createElement('a'), blob = data instanceof Blob ? data : new Blob([data]); a.href = URL.createObjectURL(blob); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); } };
  const given = me ? { db: { doc, collection }, user: { id: async () => me.id, isOwner: async () => false, canEdit: async () => false }, sample, downloads } : {};
  window.claude = { use: async name => given[name] ?? null }; // her voice (tts) isn't here yet, so the page hides it

  if (me) {
    setInterval(lookAround, LOOK_EVERY); addEventListener('focus', lookAround);
    document.addEventListener('visibilitychange', lookAround); lookAround();
  } else try { localStorage.removeItem('entered'); } catch { /* then the page starts where it likes, with nothing saved */ }

  // ---- the parts of her page that are about the account ----
  const away = to => { location.href = to; };
  if (!me) document.addEventListener('click', e => { const b = e.target.closest?.('[data-enter]'); if (!b) return; e.preventDefault(); e.stopImmediatePropagation(); away(b.classList.contains('primary') ? '/account/#sign-up' : '/account/#sign-in'); }, true);
  async function signOut() { try { await call('/api/auth/sign-out', { method: 'POST', body: {} }); try { localStorage.removeItem('entered'); } catch { /* nothing to forget */ } away('/'); } catch { away('/account/'); } }
  document.addEventListener('DOMContentLoaded', () => {
    const welcome = document.getElementById('welcome'), ways = welcome?.querySelector('.ways'), leave = document.getElementById('leave');
    welcome?.querySelector('.sample')?.remove(); welcome?.querySelector('.or')?.remove();
    if (me) ways?.remove();
    else {
      const first = welcome?.querySelector('.primary'); if (first) first.textContent = 'Create your account';
      ways?.replaceChildren(Object.assign(document.createElement('button'), { textContent: 'Sign in' })); if (ways) { ways.style.gridTemplateColumns = '1fr'; ways.firstChild.dataset.enter = ''; }
    }
    if (me && leave) {
      const row = leave.parentElement, about = row.previousElementSibling, button = (textContent, onclick) => Object.assign(document.createElement('button'), { type: 'button', textContent, onclick });
      if (about?.tagName === 'P') about.textContent = `You’re signed in as ${me.email}. Your chats, memories and coins are saved to your account, and follow you to any device you sign in on.`;
      row.querySelector('claude-share')?.remove(); row.prepend(button('Manage account', () => away('/account/')), button('Sign out', signOut));
    }
  });
})();
