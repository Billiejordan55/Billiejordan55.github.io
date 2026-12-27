import { Mind } from '../../web/mind.js';
import { localClaude } from './local.js';
import { VOICES } from './sound.js';

const $ = id => document.getElementById(id), desk = window.desk, option = (value, textContent) => Object.assign(document.createElement('option'), { value, textContent });
const MODEL_NAMES = { 'claude-opus-5-6': 'Claude Opus 5.6 (best conversation)', 'claude-sonnet-5-6': 'Claude Sonnet 5.6 (costs less)' };
let mind, shown = {};
function showKey(has) { $('key-state').textContent = has ? 'A key is saved on this PC, encrypted.' : 'She needs a key to talk. It is kept on this PC, encrypted, and sent only to Anthropic.'; $('drop-key').hidden = !has; }
function showHer() {
  for (const k of ['name', 'personality']) if ($(k).value === (shown[k] ?? '')) $(k).value = shown[k] = mind.person[k]; // never over something being typed
  $('memories').replaceChildren(...(mind.memory.length ? [...mind.memory].reverse().map(m => {
    const li = document.createElement('li'), b = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Forget', onclick: async () => { await mind.forget(m.id); desk.erased(); } });
    b.setAttribute('aria-label', `Forget: ${m.text}`); li.append(Object.assign(document.createElement('span'), { textContent: m.text }), b); return li;
  }) : [Object.assign(document.createElement('li'), { className: 'none', textContent: 'Nothing yet.' })]));
}
function showSettings(s) { $('model').value = s.model; $('voice').value = s.voice; for (const k of ['speaks', 'onTop']) $(k).checked = !!s[k]; }

$('key-form').onsubmit = async e => {
  e.preventDefault(); const k = $('key').value.trim(); if (!k) return; const r = await desk.key(k); $('key').value = ''; showKey(r.hasKey);
  if (!r.kept) $('key-state').textContent = 'This PC couldn’t encrypt the key, so it is kept only until the app closes.';
};
$('drop-key').onclick = async () => showKey((await desk.key('')).hasKey);
$('get-key').onclick = () => desk.openKeys();
$('model').onchange = () => desk.set({ model: $('model').value }); $('voice').onchange = () => desk.set({ voice: $('voice').value });
for (const k of ['speaks', 'onTop']) $(k).onchange = () => desk.set({ [k]: $(k).checked });
$('her').onsubmit = async e => { e.preventDefault(); const ok = await mind.savePerson({ name: $('name').value, personality: $('personality').value }); for (const k of ['name', 'personality']) $(k).value = shown[k] = mind.person[k]; $('her-state').textContent = ok ? 'Saved.' : 'This couldn’t be saved.'; };
$('clear').onclick = async () => {
  const b = $('clear'); if (b.textContent.startsWith('Erase')) { b.textContent = 'Click again to erase everything'; setTimeout(() => { b.textContent = 'Erase chats and memories'; }, 6000); return; }
  $('clear-state').textContent = await mind.clear() ? 'Erased.' : 'Not everything could be erased. Try again.'; b.textContent = 'Erase chats and memories'; desk.erased();
};
(async () => {
  const st = await desk.state(); window.claude = localClaude(desk, { docs: st.docs, hasKey: () => false }); mind = new Mind(); mind.onChange = showHer;
  $('model').append(...st.models.map(m => option(m, MODEL_NAMES[m] ?? m))); $('voice').append(...Object.entries(VOICES).map(([v, n]) => option(v, n))); $('voice').disabled = !st.canSpeak;
  showKey(st.hasKey); showSettings(st.settings); desk.onSettings((s, has) => { showSettings(s); if (has !== undefined) showKey(has); }); await mind.start(); showHer();
})();
