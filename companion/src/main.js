// The Windows app: a see-through window that she stands in, an icon by the clock, and everything the page can't do for itself.
import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeImage, net, protocol, safeStorage, screen, session, shell, Tray, utilityProcess } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Claude, MODELS } from './claude.js';
import { Store } from './store.js';
import { fit, inside, tidy, START } from './place.js';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'build', 'web');
const models = app.isPackaged ? path.join(process.resourcesPath, 'models') : path.join(here, '..', 'models');
const NEWEST = 'https://billiejordan55.github.io/companion/web/', LOOK = ['character.json', 'motions.json'], HOTKEY = 'Alt+Shift+M';
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (process.env.COMPANION_DATA) app.setPath('userData', process.env.COMPANION_DATA);
if (!app.requestSingleInstanceLock()) app.quit();

let win = null, panel = null, tray = null, store, claude, settings, dragging = null, solid = false, timer = null, box = null, speech = null, resting = null;
const data = (...p) => path.join(app.getPath('userData'), ...p), tell = (c, ...a) => { for (const w of [win, panel]) if (w && !w.isDestroyed()) w.webContents.send(c, ...a); };

// ---- the key: encrypted by Windows for this user, never written any other way ----
function loadKey() { try { return safeStorage.decryptString(fs.readFileSync(data('key.bin'))); } catch { return process.env.ANTHROPIC_API_KEY || ''; } }
function saveKey(key) {
  claude.setKey(key);
  if (!key) { fs.rmSync(data('key.bin'), { force: true }); return true; }
  if (!safeStorage.isEncryptionAvailable()) return false; // it then lasts until the app closes
  fs.writeFileSync(data('key.bin'), safeStorage.encryptString(key)); return true;
}

// ---- where she stands ----
const area = () => screen.getDisplayMatching(box).workArea;
function put(b) { // always sets the size too: on a scaled screen, moving alone makes a window creep larger
  box = tidy(b); win.setBounds(box); win.webContents.send('side', sideOf());
}
const sideOf = () => { const a = area(); return box.x + box.width / 2 > a.x + a.width / 2 ? 'left' : 'right'; }; // which side of her her words go
let keeping = null; const keep = () => { clearTimeout(keeping); keeping = setTimeout(() => change({ box }), 500); };
function resize(by) { put(fit(box, box.height * by, area())); keep(); }
function change(s) { settings = { ...settings, ...s }; store.write('settings.json', settings); }
function show() { win.show(); win.moveTop(); watch(); }
function hide() { win.hide(); clearInterval(timer); timer = null; stopSpeech(); }

// The window lets every click through, except while the pointer is on her. Only the pointer's position is read, never what is under it.
function watch() {
  clearInterval(timer); let was = null;
  timer = setInterval(() => {
    const p = screen.getCursorScreenPoint();
    if (dragging) { put(inside({ ...box, x: dragging.x + p.x - dragging.px, y: dragging.y + p.y - dragging.py }, screen.getDisplayNearestPoint(p).workArea)); return; }
    const over = p.x >= box.x && p.y >= box.y && p.x < box.x + box.width && p.y < box.y + box.height, at = over ? { x: p.x - box.x, y: p.y - box.y } : null;
    if (at || was) win.webContents.send('pointer', at); was = at;
  }, dragging ? 8 : 33);
}
function through(yes) { solid = !yes; win.setIgnoreMouseEvents(yes); }

// ---- menus ----
const act = (...a) => { if (!win.isVisible()) show(); win.webContents.send('act', ...a); };
const choose = (key, value) => () => { change({ [key]: value }); apply(); };
function template() {
  const pick = (key, list) => list.map(([label, value]) => ({ label, type: 'radio', checked: settings[key] === value, click: choose(key, value) }));
  const tick = (label, key) => ({ label, type: 'checkbox', checked: !!settings[key], click: choose(key, !settings[key]) });
  return [
    { label: 'Talk to her', click: () => { show(); win.focus(); act('open'); } },
    win.isVisible() ? { label: 'Hide', accelerator: HOTKEY, registerAccelerator: false, click: hide } : { label: 'Show', accelerator: HOTKEY, registerAccelerator: false, click: show },
    { type: 'separator' },
    { label: 'Ask her to', submenu: [['Wave', 'wave'], ['Dance', 'dance'], ['Sit', 'sit'], ['Stand', 'REST'], ['Stretch', 'stretch'], ['Look around', 'look_around'], ['Spin', 'spin'], ['Bow', 'bow']].map(([label, m]) => ({ label, click: () => act('perform', m) })) },
    { label: 'Size', submenu: [['Small', 0.4], ['Medium', 0.6], ['Large', 0.85], ['Full height', 1]].map(([label, k]) => ({ label, click: () => { put(fit(box, area().height * k, area())); keep(); } })) },
    { label: 'Show', submenu: pick('view', [['All of her', 'whole'], ['Waist up', 'half']]) },
    { label: 'Hologram effect', submenu: pick('effect', [['None', 'none'], ['Subtle', 'subtle'], ['Strong', 'strong']]) },
    { type: 'separator' },
    tick('Speak aloud', 'speaks'), tick('Stay on top of other windows', 'onTop'),
    { label: 'Start with Windows', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: i => app.setLoginItemSettings({ openAtLogin: i.checked }) },
    { type: 'separator' },
    ...(ownLook ? [] : [{ label: 'Get her newest look', enabled: !updating, click: newestLook }]), ...(fs.existsSync(data('look')) ? [{ label: 'Go back to her original look', click: oldLook }] : []),
    { label: 'Settings and memories…', click: openPanel },
    { label: 'Close', click: () => app.quit() },
  ];
}
function apply() { win.setAlwaysOnTop(!!settings.onTop, 'floating'); tell('settings', settings); }

// ---- her look ----
// The page serves her model and movements from the app, or from the newer copy in the data folder when there is one.
// look.json holds a number that goes up with each new look, so an older one on the page never replaces a newer one here.
const lookIn = dir => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'look.json'), 'utf8')).version || 0; } catch { return 0; } };
// A build with a look of its own says so there. The public page has nothing newer for it, so it never asks.
const ownLook = (() => { try { return !!JSON.parse(fs.readFileSync(path.join(web, 'look.json'), 'utf8')).own; } catch { return false; } })();
let updating = false;
async function newestLook() {
  updating = true; act('note', 'Fetching her newest look…');
  try {
    const about = await net.fetch(`${NEWEST}look.json`), there = about.ok ? (await about.json()).version : about.status === 404 ? 0 : NaN; if (!(there >= 0)) throw new Error('look.json');
    if (there <= Math.max(lookIn(web), lookIn(data('look')))) { act('note', 'This is already my newest look.'); updating = false; return; }
    const got = await Promise.all(LOOK.map(async f => { const r = await net.fetch(NEWEST + f); if (!r.ok) throw new Error(`${f}: ${r.status}`); const t = await r.text(); JSON.parse(t); return [f, t]; }));
    fs.rmSync(data('look.new'), { recursive: true, force: true }); fs.mkdirSync(data('look.new')); for (const [f, t] of got) fs.writeFileSync(data('look.new', f), t);
    fs.writeFileSync(data('look.new', 'look.json'), JSON.stringify({ version: there }));
    fs.rmSync(data('look'), { recursive: true, force: true }); fs.renameSync(data('look.new'), data('look')); win.reload();
  } catch (e) { console.error('look', e.message); act('note', 'Her newest look couldn’t be fetched. Check the internet connection and try again.'); }
  updating = false;
}
function oldLook() { fs.rmSync(data('look'), { recursive: true, force: true }); win.reload(); }

// ---- voice and hearing ----
function startSpeech() {
  clearTimeout(resting); resting = setTimeout(stopSpeech, 5 * 60000); // unused for five minutes: give the memory back
  if (speech) return speech;
  const p = speech = utilityProcess.fork(path.join(here, 'speech.js'), [models], { serviceName: 'Mira speech' });
  p.on('message', m => { if (p === speech && !win.isDestroyed()) win.webContents.send('speech', m); });
  p.on('exit', () => { if (p === speech) { speech = null; if (!win.isDestroyed()) win.webContents.send('speech', { kind: 'gone' }); } });
  return p;
}
function stopSpeech() { clearTimeout(resting); speech?.kill(); }

function openPanel() {
  if (panel) { panel.show(); panel.focus(); return; }
  panel = new BrowserWindow({ width: 560, height: 720, minWidth: 420, minHeight: 420, backgroundColor: '#14161b', autoHideMenuBar: true, title: 'Settings', icon: path.join(here, 'page', 'icon.png'), webPreferences: prefs });
  lock(panel); panel.loadURL('app://mira/settings.html'); panel.on('closed', () => { panel = null; });
}
const prefs = { preload: path.join(here, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, autoplayPolicy: 'no-user-gesture-required' };
function lock(w) { w.removeMenu(); w.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); w.webContents.on('will-navigate', e => e.preventDefault()); }
const state = () => ({ settings, hasKey: !!claude.client, models: MODELS, docs: [...store.docs], side: sideOf(), canSpeak: fs.existsSync(path.join(models, 'voice')), canHear: fs.existsSync(path.join(models, 'ears')) });

app.whenReady().then(() => {
  if (fs.existsSync(data('look')) && (ownLook || lookIn(data('look')) <= lookIn(web))) fs.rmSync(data('look'), { recursive: true, force: true }); // the app has caught up with it
  protocol.handle('app', req => {
    const name = path.normalize(decodeURIComponent(new URL(req.url).pathname)).replace(/^[\\/]+/, ''), newer = data('look', name);
    const file = LOOK.includes(name) && fs.existsSync(newer) ? newer : path.join(web, name);
    return file === newer || file.startsWith(web + path.sep) ? net.fetch(pathToFileURL(file).toString()) : new Response('', { status: 404 });
  });
  session.defaultSession.setSpellCheckerEnabled(false); // it would fetch word lists
  // The only thing a page may ask for is the microphone, for Talk.
  session.defaultSession.setPermissionRequestHandler((_, what, done, d) => done(what === 'media' && !d.mediaTypes?.includes('video')));
  session.defaultSession.setPermissionCheckHandler((_, what) => what === 'media');

  store = new Store(data('companion')); settings = { view: 'whole', effect: 'subtle', speaks: true, onTop: false, voice: '4', model: MODELS[0], ...store.read('settings.json') };
  claude = new Claude(process.env.COMPANION_API ? { baseURL: process.env.COMPANION_API, maxRetries: 0 } : {}); claude.setKey(loadKey()); claude.model = settings.model;
  box = settings.box ?? START(screen.getPrimaryDisplay().workArea); box = inside(tidy(box), area());

  const own = f => (ev, ...a) => { if (!ev.senderFrame?.url.startsWith('app://mira/')) throw new Error('not allowed'); return f(...a, ev.sender); };
  const answer = (c, f) => ipcMain.handle(c, own(f)), hear = (c, f) => ipcMain.on(c, own(f));
  answer('state', state);
  answer('set', s => { const ok = {}; for (const k of ['view', 'effect', 'speaks', 'onTop', 'voice', 'model']) if (s[k] !== undefined) ok[k] = s[k]; if (ok.model && !MODELS.includes(ok.model)) delete ok.model; change(ok); claude.model = settings.model; apply(); return state(); });
  answer('key', k => { const kept = saveKey(String(k).trim()); tell('settings', settings, !!claude.client); return { kept, hasKey: !!claude.client }; });
  answer('open-keys', () => shell.openExternal('https://platform.claude.com/settings/keys')); answer('open-settings', () => openPanel());
  answer('put', (doc, value, from) => { store.put(doc, value); for (const w of [win, panel]) if (w && !w.isDestroyed() && w.webContents !== from) w.webContents.send('doc', doc, value); });
  answer('erased', () => win.reload()); answer('bad-look', () => { const had = fs.existsSync(data('look')); if (had) oldLook(); return had; });
  answer('sample', (id, input, quick, from) => claude.sample(input, { quick, onText: d => { if (!from.isDestroyed()) from.send('delta', id, d); } }));
  hear('solid', yes => { if (yes !== solid) through(!yes); });
  hear('drag', from => { dragging = from ? { x: box.x, y: box.y, px: from.x, py: from.y } : null; if (win.isVisible()) watch(); if (!from) keep(); });
  hear('size', by => { if (by > 0.5 && by < 2) resize(by); });
  hear('walk', dx => { if (Math.abs(dx) < 400) { put(inside({ ...box, x: box.x + dx }, area())); keep(); } });
  hear('menu', () => Menu.buildFromTemplate(template()).popup({ window: win })); hear('focus', () => win.focus());
  hear('speech', m => { if (m.kind === 'stop') stopSpeech(); else if (['say', 'listen', 'hear', 'deaf'].includes(m.kind) && (speech || m.kind !== 'deaf')) startSpeech().postMessage(m); });

  win = new BrowserWindow({ ...box, title: 'Mira', icon: path.join(here, 'page', 'icon.png'), frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, resizable: false, maximizable: false, fullscreenable: false, show: false, webPreferences: prefs });
  lock(win); win.loadURL('app://mira/index.html'); apply();
  // On Linux, a window that starts out ignoring the mouse can't take it back later, so tests leave it on.
  if (process.platform === 'win32') through(true);
  win.once('ready-to-show', show);
  win.on('minimize', () => { clearInterval(timer); timer = null; }); win.on('restore', watch); win.on('closed', () => app.quit());
  for (const e of ['display-removed', 'display-metrics-changed']) screen.on(e, () => put(inside(box, area())));

  tray = new Tray(nativeImage.createFromPath(path.join(here, 'page', 'icon.png')).resize({ width: 32, height: 32 })); tray.setToolTip('Mira');
  tray.on('click', () => { if (win.isVisible()) { win.moveTop(); act('perform', 'wave'); } else show(); }); tray.on('right-click', () => tray.popUpContextMenu(Menu.buildFromTemplate(template())));
  globalShortcut.register(HOTKEY, () => { if (win.isVisible()) hide(); else { show(); win.focus(); act('open'); } });
  if (process.env.COMPANION_TEST) globalThis.test = { win: () => win, box: () => box, put, resize, hide, show, openPanel, template, speechPid: () => speech?.pid, startSpeech, stopSpeech, solid: () => solid };
}).catch(e => { console.error(e); dialog.showErrorBox('Mira couldn’t start', String(e?.message ?? e)); app.quit(); });
app.on('second-instance', () => { if (win) { show(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => { clearInterval(timer); if (keeping && box) change({ box }); globalShortcut.unregisterAll(); speech?.kill(); });
