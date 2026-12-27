const { contextBridge, ipcRenderer: r } = require('electron');
const on = c => f => { r.on(c, (_, ...a) => f(...a)); };
contextBridge.exposeInMainWorld('desk', {
  state: () => r.invoke('state'), set: s => r.invoke('set', s), key: k => r.invoke('key', k), openKeys: () => r.invoke('open-keys'), openSettings: () => r.invoke('open-settings'),
  put: (doc, value) => r.invoke('put', doc, value), erased: () => r.invoke('erased'),
  sample: (id, input, quick) => r.invoke('sample', id, input, quick),
  solid: yes => r.send('solid', yes), drag: from => r.send('drag', from), size: by => r.send('size', by), walk: dx => r.send('walk', dx), menu: () => r.send('menu'), focus: () => r.send('focus'),
  speech: m => r.send('speech', m), badLook: () => r.invoke('bad-look'),
  onDelta: on('delta'), onDoc: on('doc'), onSettings: on('settings'), onPointer: on('pointer'), onSide: on('side'), onAct: on('act'), onSpeech: on('speech'),
});
