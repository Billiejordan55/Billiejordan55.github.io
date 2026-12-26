import { app, BrowserWindow, ipcMain, net, protocol, safeStorage, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Brain, explain } from './brain.js';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'build', 'web');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (process.env.COMPANION_DATA) app.setPath('userData', process.env.COMPANION_DATA);
if (!app.requestSingleInstanceLock()) app.quit();

let win, brain;
const keyFile = () => path.join(app.getPath('userData'), 'key.bin');
function loadKey() {
  try { return safeStorage.decryptString(fs.readFileSync(keyFile())); } catch { return process.env.ANTHROPIC_API_KEY || ''; }
}
function saveKey(key) {
  if (safeStorage.isEncryptionAvailable()) { fs.writeFileSync(keyFile(), safeStorage.encryptString(key)); return true; }
  return false; // never written to disk unencrypted; it then lasts until the app closes
}
const state = () => ({ settings: brain.settings, memory: brain.memory, history: brain.history.slice(-40), hasKey: !!brain.client });

app.whenReady().then(() => {
  protocol.handle('app', req => {
    const file = path.join(web, path.normalize(decodeURIComponent(new URL(req.url).pathname)));
    return file.startsWith(web + path.sep) ? net.fetch(pathToFileURL(file).toString()) : new Response('', { status: 404 });
  });
  brain = new Brain(path.join(app.getPath('userData'), 'companion'), { clientOptions: process.env.COMPANION_API ? { baseURL: process.env.COMPANION_API } : {} });
  brain.setKey(loadKey());

  ipcMain.handle('state', state);
  ipcMain.handle('settings', (_, s) => {
    brain.saveSettings(s); let kept = true;
    if (typeof s.key === 'string' && s.key.trim()) { kept = saveKey(s.key.trim()); brain.setKey(s.key.trim()); }
    return { ...state(), kept };
  });
  ipcMain.handle('forget', (_, id) => { brain.forget(id); return state(); });
  ipcMain.handle('clear', () => { brain.clear(); return state(); });
  ipcMain.handle('open-keys', () => shell.openExternal('https://platform.claude.com/settings/keys'));
  ipcMain.handle('command', async (_, text, now) => { try { return await brain.readCommand(String(text).slice(0, 4000), String(now ?? '').slice(0, 2000)); } catch (e) { console.error('command', e.message); return null; } });
  ipcMain.handle('chat', async (ev, text) => {
    try {
      const full = await brain.reply(String(text).slice(0, 8000), d => ev.sender.send('chat-text', d));
      brain.remember().then(changed => { if (changed && !ev.sender.isDestroyed()) ev.sender.send('memory', brain.memory); }).catch(e => console.error('memory', e.message));
      return { ok: true, full };
    } catch (e) { console.error('chat', e.message); return { ok: false, error: explain(e) }; }
  });

  win = new BrowserWindow({ width: 1280, height: 800, minWidth: 760, minHeight: 520, backgroundColor: '#14161b', autoHideMenuBar: true, title: 'Companion',
    webPreferences: { preload: path.join(here, 'preload.cjs'), contextIsolation: true, nodeIntegration: false } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.loadURL('app://companion/index.html');
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
