const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('inkgit', {
  invoke: (method, args) => ipcRenderer.invoke('inkgit', method, args),
  platform: process.platform,
});
