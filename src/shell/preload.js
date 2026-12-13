'use strict';
// The renderer gets three things from the shell and nothing else: a way to say
// "the cursor is over the cat", and two subscriptions for look changes and
// work-area changes. No node, no ipcRenderer, no filesystem.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('petShell', {
  setInteractive: (value) => ipcRenderer.send('pet:set-interactive', !!value),
  onCursor: (cb) => ipcRenderer.on('pet:cursor', (_event, pos) => cb(pos)),
  onLook: (cb) => ipcRenderer.on('pet:set-look', (_event, lookId) => cb(lookId)),
  onBounds: (cb) => ipcRenderer.on('pet:bounds', () => cb()),
});
