const { contextBridge, ipcRenderer } = require('electron');

const versionFlag = '--juchu-version=';
contextBridge.exposeInMainWorld('shell', Object.freeze({
  platform: process.platform,
  version: process.argv.find(arg => arg.startsWith(versionFlag))?.slice(versionFlag.length),
  keepAwake: on => ipcRenderer.invoke('shell:keepAwake', on),
  cameraStatus: () => ipcRenderer.invoke('shell:cameraStatus'),
  askCamera: () => ipcRenderer.invoke('shell:askCamera'),
  openPrivacySettings: kind => ipcRenderer.invoke('shell:openPrivacySettings', kind),
  checkForUpdate: () => ipcRenderer.invoke('shell:checkForUpdate'),
  updateState: () => ipcRenderer.invoke('shell:updateState'),
  openLicences: () => ipcRenderer.invoke('shell:openLicences'),
  setLang: lang => ipcRenderer.invoke('shell:setLang', lang),
  onCovered: fn => { ipcRenderer.on('shell:covered', (_event, covered) => fn(covered === true)); },
}));
