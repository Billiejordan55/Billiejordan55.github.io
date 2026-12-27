// The settings screen and the reset window. What the settings are is in settings.js, and what they do is in wiring.js.
import { SECTIONS, OPTIONS, ALL } from './settings.js';
import { PARTS, EVERYTHING, KEEP_DAYS, Vault } from './vault.js';

const el = (tag, props = {}, ...kids) => { const { data, attr, ...rest } = props, e = Object.assign(document.createElement(tag), rest); Object.assign(e.dataset, data); for (const k in attr) e.setAttribute(k, attr[k]); e.append(...kids.flat().filter(k => k != null)); return e; };
const button = (text, onclick, className = '', more) => el('button', { type: 'button', textContent: text, onclick, className, ...more });
const when = t => new Date(t).toLocaleString(undefined, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
const list = a => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`;

export class Options {
  // app: { settings, keys, vault(), name(), saver(), listen(), tutorial(), details(), leave() }
  constructor(root, app) {
    Object.assign(this, { root, app }); this.section = 'graphics'; this.rows = new Map(); this.catching = null;
    this.find = el('input', { type: 'search', id: 'find-setting', placeholder: 'Find a setting', attr: { 'aria-label': 'Find a setting', autocomplete: 'off' }, oninput: () => this.draw() });
    this.tabs = el('div', { className: 'set-tabs', attr: { role: 'group', 'aria-label': 'Settings sections' } }, Object.entries(SECTIONS).map(([id, name]) => button(name, () => this.show(id), '', { data: { section: id } })));
    this.body = el('div', { className: 'set-body' });
    root.append(el('header', {}, el('h1', { id: 'options-title', textContent: 'Settings' }), this.find), el('div', { className: 'set-main' }, this.tabs, this.body));
    app.settings.watch(null, id => { if (id && !/^gfx\./.test(id) && this.rows.has(id)) this.rows.get(id)(); else for (const r of this.rows.values()) r(); });
    app.keys.onChange = () => { if (this.section === 'keys' || this.find.value) this.draw(); };
    this.draw();
  }
  show(id) { this.find.value = ''; this.section = id; this.draw(); this.body.scrollTop = 0; this.root.scrollTop = 0; this.tabs.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); if (id === 'data') this.look(); }

  draw() {
    const words = this.find.value.trim().toLowerCase().split(/\s+/).filter(Boolean); this.rows.clear();
    for (const b of this.tabs.children) { if (b.dataset.section === this.section && !words.length) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }
    if (!words.length) { this.body.replaceChildren(el('h2', { textContent: SECTIONS[this.section] }), ...this.content(this.section)); return; }
    const hit = o => { const t = `${o.label} ${o.help ?? ''} ${SECTIONS[o.section]} ${o.type === 'choice' ? Object.values(o.choices).join(' ') : ''}`.toLowerCase(); return words.every(w => t.includes(w)); };
    const found = Object.values(ALL).filter(o => this.app.settings.works(o.id) && hit(o)), keys = [...this.app.keys.list.values()].filter(k => words.every(w => `${k.label} ${k.group} keyboard shortcut`.toLowerCase().includes(w)));
    const places = Object.entries({ data: 'privacy data backup restore reset erase delete start over undo download', about: 'help about tutorial credits version shortcuts' }).filter(([, t]) => words.every(w => t.includes(w)));
    this.body.replaceChildren(el('h2', { textContent: found.length || keys.length || places.length ? 'Found' : 'Nothing found' }), ...found.map(o => this.row(o)), ...keys.map(k => this.keyRow(k)), ...places.map(([id]) => button(`Open ${SECTIONS[id]}`, () => this.show(id))));
  }
  content(section) {
    const { settings } = this.app, out = []; let detail = false;
    if (section === 'keys') return this.keyboard();
    if (section === 'about') return this.about();
    for (const o of OPTIONS[section] ?? []) {
      if (!settings.works(o.id)) continue;
      if (o.part === 'gfx' && !detail) { detail = true; out.push(el('h3', { textContent: 'Detail' })); }
      out.push(this.row(ALL[o.id]));
    }
    if (section === 'voice' && !settings.offers.has('voice')) out.unshift(el('p', { className: 'hint', textContent: 'Her voice works in Chrome and Edge on a computer, signed in to Claude. It isn’t available in this window.' }));
    if (section === 'data') return [...this.data(), ...out.slice(0, 1), ...this.dataMore()];
    if (section === 'camera') out.push(el('p', { className: 'hint', textContent: 'Drag to look around, scroll or pinch to zoom, right-drag to slide the view.' }));
    out.push(button('Put these back as they came', () => { settings.restore(section); this.draw(); }, 'set-restore'));
    return out;
  }

  // ---- one setting ----
  row(o) {
    const { settings } = this.app, id = `opt-${o.id.replace('.', '-')}`, help = o.help ? el('small', { id: `${id}-help`, textContent: o.help }) : null, attr = { ...(help && { 'aria-describedby': help.id }) };
    let input, shown = null, sync;
    if (o.type === 'switch') {
      input = el('button', { type: 'button', id, className: 'switch', attr: { role: 'switch', 'aria-labelledby': `${id}-label`, ...attr }, onclick: () => settings.set(o.id, !settings.get(o.id)) });
      sync = () => input.setAttribute('aria-checked', !!settings.get(o.id));
    } else if (o.type === 'range') {
      input = el('input', { type: 'range', id, min: o.min, max: o.max, step: o.step, attr, oninput: () => settings.set(o.id, +input.value) }); shown = el('output', { attr: { for: id } });
      sync = () => { const v = settings.get(o.id); input.value = v; shown.textContent = o.show?.(v) ?? v; input.setAttribute('aria-valuetext', shown.textContent); };
    } else {
      input = el('select', { id, attr, onchange: () => settings.set(o.id, input.value) });
      sync = () => { const v = String(settings.get(o.id)); if (input.options.length !== Object.keys(o.choices).length) input.replaceChildren(...Object.entries(o.choices).map(([value, textContent]) => el('option', { value, textContent }))); input.value = v; };
    }
    sync(); this.rows.set(o.id, sync);
    const label = el('label', { id: `${id}-label`, htmlFor: id, textContent: o.label });
    return el('div', { className: `set-row ${o.type}-row` }, el('div', {}, label, help), el('div', { className: 'set-control' }, shown, input, o.button ? button(o.button, () => this.app.listen()) : null));
  }

  // ---- keyboard ----
  keyboard() {
    const { keys } = this.app, groups = new Map(); for (const k of keys.list.values()) { if (!groups.has(k.group)) groups.set(k.group, []); groups.get(k.group).push(k); }
    this.told = el('p', { className: 'hint', attr: { role: 'status' }, textContent: 'Choose a key to change it. Shortcuts rest while you’re typing.' });
    const fixed = [['Look around, slide with Shift', '← → ↑ ↓'], ['Zoom', '+ and -'], ['Write a message', 'Enter'], ['Back, or out of the message box', 'Esc']];
    return [this.told, ...[...groups].flatMap(([name, all]) => [el('h3', { textContent: name }), ...all.map(k => this.keyRow(k))]), el('h3', { textContent: 'Always the same' }),
      ...fixed.map(([label, key]) => el('div', { className: 'set-row' }, el('div', { textContent: label }), el('div', { className: 'set-control' }, el('kbd', { textContent: key })))),
      button('Put all keys back as they came', () => { keys.reset(); this.draw(); }, 'set-restore', { disabled: !keys.moved })];
  }
  keyRow(k) {
    const { keys } = this.app, name = keys.name(keys.key(k.id)), b = button(name, () => this.catch(k, b), 'key', { data: { key: k.id }, attr: { 'aria-label': `${k.label}: ${name}. Change` } });
    return el('div', { className: 'set-row' }, el('div', { textContent: k.label }), el('div', { className: 'set-control' }, b));
  }
  catch(k, b) {
    this.catching?.(); const { keys } = this.app; b.textContent = 'Press a key'; b.classList.add('waiting');
    const say = t => { if (this.told) this.told.textContent = t; };
    const stop = () => { removeEventListener('keydown', hear, true); b.removeEventListener('blur', stop); this.catching = null; b.classList.remove('waiting'); b.textContent = keys.name(keys.key(k.id)); };
    const hear = e => {
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.code === 'Escape') { stop(); say('Nothing changed.'); return; }
      const clear = e.code === 'Backspace' || e.code === 'Delete', r = keys.change(k.id, clear ? '' : e.code);
      if (!r.ok) { say('That key can’t be used. Try another, or press Esc.'); return; }
      stop(); this.draw(); say(clear ? `${k.label} has no key now.` : `${k.label} is now ${keys.name(e.code)}.${r.took ? ` ${r.took.label} has no key any more.` : ''}`); this.body.querySelector(`[data-key="${k.id}"]`)?.focus();
    };
    this.catching = stop; addEventListener('keydown', hear, true); b.addEventListener('blur', stop); say('Press the new key, Backspace for none, or Esc to leave it.');
  }

  // ---- help and about ----
  about() {
    const { app } = this, credits = el('pre', { className: 'credits', textContent: 'Loading…' }), done = el('p', { className: 'hint', attr: { role: 'status' } });
    const more = el('details', { ontoggle: () => { if (more.open && credits.textContent === 'Loading…') fetch('CREDITS.txt').then(r => r.ok ? r.text() : Promise.reject()).then(t => { credits.textContent = t; }, () => { credits.textContent = 'The credits couldn’t be loaded.'; }); } }, el('summary', { textContent: 'Credits and licences' }), credits);
    return [
      el('div', { className: 'set-row' }, el('div', {}, 'Tutorial', el('small', { textContent: 'A short tour of the main things. It takes about a minute.' })), el('div', { className: 'set-control' }, button('Show me', () => app.tutorial()))),
      el('div', { className: 'set-row' }, el('div', {}, 'Keyboard shortcuts', el('small', { textContent: 'See them all, and change any of them.' })), el('div', { className: 'set-control' }, button('Open', () => this.show('keys')))),
      el('div', { className: 'set-row' }, el('div', {}, 'If something isn’t working', el('small', { textContent: 'Copies your browser, graphics card, frame rate and graphics settings, to paste into a report. No chats or names.' })), el('div', { className: 'set-control' }, button('Copy details', async () => { const text = app.details(); try { await navigator.clipboard.writeText(text); done.textContent = 'Copied.'; } catch { done.textContent = text; } }))), done,
      el('h3', { textContent: 'About' }),
      el('p', { textContent: `${app.name()} is an AI companion, not a person. Her replies are written by Claude and can be wrong.` }),
      el('p', { className: 'hint', textContent: 'This is a preview, and it changes often. Coins are play money and nothing here can be bought with real money.' }),
      el('p', {}, el('a', { href: 'https://github.com/Billiejordan55/Billiejordan55.github.io', target: '_blank', rel: 'noopener', textContent: 'Source code on GitHub' })), more];
  }

  // ---- privacy and data ----
  data() {
    this.kept = el('dl', { className: 'kept' }); this.undoBar = el('div', { className: 'undo-bar', hidden: true }); this.dataSays = el('p', { className: 'hint', attr: { role: 'status' } });
    const has = !!this.app.vault();
    return [this.undoBar, el('p', { textContent: has ? 'Your chats and everything below are saved privately under your Claude sign-in on this page. Other people who open the page can’t see them. To write replies, your messages and what she remembers are sent to Claude.' : 'Nothing is being saved for you here, because the page can’t reach your private storage. Only this browser’s own settings are kept.' }), has ? this.kept : null].filter(Boolean);
  }
  dataMore() {
    const has = !!this.app.vault(), file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => { const f = file.files[0]; file.value = ''; if (f) this.openBackup(f); } });
    if (!has) return [];
    return [
      el('h3', { textContent: 'Backup' }),
      el('div', { className: 'set-row' }, el('div', {}, 'Save a backup file', el('small', { textContent: 'Everything saved for you, in one file. It holds your chats in plain text, so keep it somewhere private.' })), el('div', { className: 'set-control' }, button('Save backup', e => this.save(e.target, t => { this.dataSays.textContent = t; })))),
      el('div', { className: 'set-row' }, el('div', {}, 'Restore from a backup', el('small', { textContent: 'Replaces what is here with what is in the file. Only use files you saved yourself.' })), el('div', { className: 'set-control' }, button('Choose file', () => file.click()), file)), this.dataSays,
      el('h3', { textContent: 'Start over' }),
      el('div', { className: 'set-row' }, el('div', {}, 'Reset part of it', el('small', { textContent: 'Choose what to erase, such as only chats or only play money.' })), el('div', { className: 'set-control' }, button('Choose', () => this.reset(false), '', { id: 'reset-part' }))),
      el('div', { className: 'set-row' }, el('div', {}, 'Reset everything', el('small', { textContent: `Back to your very first visit. You’ll confirm twice, and can undo it for ${KEEP_DAYS} days.` })), el('div', { className: 'set-control' }, button('Reset everything', () => this.reset(true), 'danger', { id: 'reset-all' }))),
    ];
  }
  // Fills in what is stored, and whether anything can be undone.
  async look() {
    const v = this.app.vault(); if (!v) return; const { kept, undoBar } = this;
    kept.replaceChildren(el('dt', { textContent: 'Looking…' }), el('dd'));
    try { const n = v.count(await v.collect()); kept.replaceChildren(...EVERYTHING.filter(p => p !== 'other' || n.other !== 'Nothing saved').flatMap(p => [el('dt', { textContent: PARTS[p].label }), el('dd', { textContent: n[p] })])); }
    catch { kept.replaceChildren(el('dt', { textContent: 'What is saved couldn’t be read just now.' }), el('dd')); }
    this.offerUndo(undoBar);
  }
  async offerUndo(bar) {
    const v = this.app.vault(), head = await v?.undoable().catch(() => null); if (!head) { bar.hidden = true; return null; }
    const says = el('p', { attr: { role: 'status' } }), what = head.why === 'restore' ? `You restored a backup on ${when(head.at)}.` : `You reset ${head.parts.length === EVERYTHING.length ? 'everything' : list(head.parts.map(p => PARTS[p]?.label.toLowerCase()))} on ${when(head.at)}.`;
    const lose = head.parts.some(p => ['her', 'play', 'settings'].includes(p)) ? ' Coins, purchases, settings and her personality go back to what they were then. New chats and memories stay.' : ' Anything new since then stays.';
    const act = button('Undo it', async () => { act.disabled = gone.disabled = true; says.textContent = 'Putting it all back…'; const r = await v.undo(head); if (r.ok) { says.textContent = 'Everything is back. Reloading…'; this.app.leave(says); } else { act.disabled = gone.disabled = false; says.textContent = 'That didn’t work, and your copy is still safe. Try again in a moment.'; } }, 'primary');
    const gone = button('Delete the copy now', async () => { if (gone.dataset.sure) { gone.disabled = act.disabled = true; try { await v.discard(head.batch); this.offerUndo(bar); } catch { gone.disabled = act.disabled = false; says.textContent = 'It couldn’t be deleted. Try again in a moment.'; } return; } gone.dataset.sure = '1'; gone.textContent = 'Delete for good?'; });
    bar.replaceChildren(el('p', {}, el('b', { textContent: what }), ` You can undo it until ${when(head.until)}.${head.why === 'restore' ? ' What was here before the restore comes back.' : lose}`), el('div', { className: 'row' }, act, gone), says); bar.hidden = false; return head;
  }

  // Saves a backup file. Resolves to whether the file was handed over.
  async save(b, say) {
    const saver = await this.app.saver(); b.disabled = true; say('Collecting…');
    try {
      const f = await this.app.vault().backup(), text = JSON.stringify(f), filename = `${this.app.name().replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase() || 'companion'}-backup-${f.at.slice(0, 10)}.json`;
      if (!saver) { await navigator.clipboard.writeText(text); say('This window can’t save files, so the backup was copied instead. Paste it into a text file ending in .json.'); return true; }
      await saver.save({ filename, data: text }); say('Backup saved.'); return true;
    } catch (e) { say(e?.code === 'declined' ? 'No backup was saved.' : 'The backup couldn’t be saved. Nothing has changed.'); return false; } finally { b.disabled = false; }
  }

  // ---- the reset window ----
  window(title) {
    const d = el('dialog', { className: 'reset', attr: { 'aria-labelledby': 'reset-title' } }), inner = el('div'); d.append(el('h2', { id: 'reset-title', textContent: title }), inner); document.body.append(d);
    d.addEventListener('close', () => { clearInterval(d.timer); d.remove(); }); d.addEventListener('cancel', e => { if (d.working) e.preventDefault(); }); d.showModal();
    d.step = (title, ...kids) => { clearInterval(d.timer); d.querySelector('h2').textContent = title; inner.replaceChildren(...kids.filter(Boolean)); (inner.querySelector('[data-first]') ?? inner.querySelector('button'))?.focus(); d.scrollTop = 0; };
    return d;
  }
  async reset(everything = false) {
    const v = this.app.vault(); if (!v || document.querySelector('dialog.reset')) return;
    const d = this.window(everything ? 'Reset everything?' : 'What do you want to erase?'); d.step(everything ? 'Reset everything?' : 'What do you want to erase?', el('p', { textContent: 'Looking at what is saved…' }), button('Cancel', () => d.close()));
    let n; try { n = v.count(await v.collect()); } catch { d.step('Not right now', el('p', { textContent: 'What is saved for you couldn’t be read, so nothing can be erased safely. Try again in a moment.' }), button('Close', () => d.close())); return; }
    if (!d.open) return;
    const shown = EVERYTHING.filter(p => p !== 'other' || n.other !== 'Nothing saved'), chosen = new Set(everything ? EVERYTHING : []), says = el('p', { className: 'hint', attr: { role: 'status' } });
    const parts = () => EVERYTHING.filter(p => chosen.has(p)), all = () => shown.every(p => chosen.has(p));
    const choose = () => {
      const next = button('Continue', type, 'danger', { disabled: !chosen.size });
      const boxes = shown.map(p => el('label', { className: 'pick-part' }, el('input', { type: 'checkbox', checked: chosen.has(p), onchange: e => { if (e.target.checked) chosen.add(p); else { chosen.delete(p); chosen.delete('other'); if (shown.includes('other') && p !== 'other' && boxes.at(-1).firstChild.checked) chosen.add('other'); } if (all()) chosen.add('other'); next.disabled = !chosen.size; } }), el('span', {}, el('b', { textContent: PARTS[p].label }), el('span', { className: 'much', textContent: n[p] }), el('small', { textContent: PARTS[p].about }))));
      d.step(everything ? 'Reset everything?' : 'What do you want to erase?', el('p', { textContent: everything ? 'All of this goes. Untick anything you want to keep.' : 'Tick what should go. The rest stays as it is.' }), el('div', { className: 'parts' }, boxes),
        el('div', { className: 'save-first' }, el('p', { textContent: 'Want a copy to keep? You can restore it later from this screen.' }), button('Save a backup first', e => this.save(e.target, t => { says.textContent = t; })), says),
        el('div', { className: 'row' }, button('Cancel', () => d.close(), '', { data: { first: '1' } }), next));
    };
    const word = () => all() ? 'RESET' : 'ERASE', what = () => all() ? 'everything' : list(parts().filter(p => shown.includes(p)).map(p => PARTS[p].label.toLowerCase()));
    const goes = () => el('ul', { className: 'goes' }, parts().filter(p => shown.includes(p)).map(p => el('li', {}, el('b', { textContent: PARTS[p].label }), `: ${n[p]}`)));
    const stays = () => all() ? null : el('p', { className: 'hint', textContent: `Stays: ${list(shown.filter(p => !chosen.has(p)).map(p => PARTS[p].label.toLowerCase()))}.` });
    const type = () => {
      const next = button('Continue', last, 'danger', { disabled: true }), box = el('input', { id: 'reset-word', attr: { autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' }, data: { first: '1' }, oninput: () => { next.disabled = box.value.trim().toUpperCase() !== word(); }, onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); if (!next.disabled) last(); } } });
      d.step('First check', el('p', { textContent: `This erases ${what()}:` }), goes(), stays(), el('label', { htmlFor: 'reset-word' }, 'To go on, type ', el('b', { textContent: word() })), box, el('div', { className: 'row' }, button('Back', choose), next));
    };
    const last = () => {
      let left = 3; const go = button(`Wait ${left}`, run, 'danger', { disabled: true });
      d.step('Last check', el('p', { textContent: all() ? `This takes ${this.app.name()} back to the day you met. She won’t know you.` : `This erases ${what()}.` }), el('p', { textContent: `A copy is kept for ${KEEP_DAYS} days, so you can undo it in Settings, under Privacy and data. After that it’s gone for good.` }), el('div', { className: 'row' }, button('Keep everything', () => d.close(), '', { data: { first: '1' } }), go));
      d.timer = setInterval(() => { if (--left > 0) { go.textContent = `Wait ${left}`; return; } clearInterval(d.timer); go.disabled = false; go.textContent = all() ? 'Reset everything' : 'Erase now'; }, 1000);
    };
    const run = async () => {
      const picked = all() ? EVERYTHING : parts(); d.working = true; d.step('Erasing…', el('p', { textContent: 'Making the copy first. Keep this page open.', attr: { role: 'status' } }));
      this.finish(d, await v.erase(picked), 'Done');
    };
    choose();
  }
  finish(d, r, title) {
    d.working = false;
    if (r.ok) { d.working = true; const says = el('p', { textContent: 'Reloading…', attr: { role: 'status' } }); d.step(title, says); this.app.leave(says); return; }
    const text = { untouched: 'It stopped before anything was changed. Everything is as it was. Try again in a moment.', 'put back': 'It stopped part way, so everything was put back as it was. Try again in a moment.', 'part way': 'The connection was lost part way. Your copy is safe: reload the page, then choose Undo in Settings, under Privacy and data.' }[r.state];
    d.step('That didn’t work', el('p', { textContent: text }), button(r.state === 'part way' ? 'Reload' : 'Close', () => { if (r.state === 'part way') this.app.leave(); else d.close(); }, 'primary'));
  }
  async openBackup(file) {
    const v = this.app.vault(), say = t => { this.dataSays.textContent = t; }; let f, n;
    try { if (file.size > 60e6) throw 0; f = Vault.read(await file.text()); } catch { say('That isn’t a backup file from this page, so nothing was changed.'); return; }
    n = v.count(f.docs); const d = this.window('Restore this backup?');
    const go = button('Restore it', async () => { d.working = true; d.step('Restoring…', el('p', { textContent: 'Keeping a copy of what is here now. Keep this page open.', attr: { role: 'status' } })); this.finish(d, await v.restore(f), 'Restored'); }, 'danger', { disabled: true });
    const sure = el('input', { type: 'checkbox', onchange: () => { go.disabled = !sure.checked; } });
    d.step('Restore this backup?', el('p', { textContent: `Saved on ${when(f.at)}. It holds:` }), el('ul', { className: 'goes' }, EVERYTHING.filter(p => p !== 'other' || n.other !== 'Nothing saved').filter(p => p !== 'settings').map(p => el('li', {}, el('b', { textContent: PARTS[p].label }), `: ${n[p]}`))),
      el('label', { className: 'pick-part' }, sure, el('span', { textContent: `Replace everything saved here now with this. You can undo it for ${KEEP_DAYS} days.` })), el('div', { className: 'row' }, button('Cancel', () => d.close(), '', { data: { first: '1' } }), go));
  }
}
