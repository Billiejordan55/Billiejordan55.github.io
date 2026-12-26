const { contextBridge, ipcRenderer: r } = require('electron');
contextBridge.exposeInMainWorld('companion', {
  state: () => r.invoke('state'), settings: s => r.invoke('settings', s), forget: id => r.invoke('forget', id), clear: () => r.invoke('clear'),
  openKeys: () => r.invoke('open-keys'), command: t => r.invoke('command', t), chat: t => r.invoke('chat', t),
  onText: f => r.on('chat-text', (_, d) => f(d)), onMemory: f => r.on('memory', (_, m) => f(m)),
});
