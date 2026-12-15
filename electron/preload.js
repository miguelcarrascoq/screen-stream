const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('espejo', {
  listSources: (kind) => ipcRenderer.invoke('list-sources', kind),
  locale: () => ipcRenderer.invoke('app-locale'),
  setSource: (id) => ipcRenderer.invoke('set-source', id),
  screenAccess: () => ipcRenderer.invoke('screen-access'),
  viewerUrls: () => ipcRenderer.invoke('viewer-urls'),
  setHiddenWhileLive: (hidden) => ipcRenderer.invoke('set-hidden-while-live', hidden),
  hideWindow: () => ipcRenderer.invoke('hide-if-live'),
  platform: process.platform,
  version: () => ipcRenderer.invoke('app-version'),
});
