const { contextBridge, ipcRenderer } = require('electron');

const versionFlag = '--correchu-version=';
contextBridge.exposeInMainWorld('shell', Object.freeze({
  platform: process.platform,
  version: process.argv.find(arg => arg.startsWith(versionFlag))?.slice(versionFlag.length),
  keepAwake: on => ipcRenderer.invoke('shell:keepAwake', on),
  player: on => ipcRenderer.invoke('shell:player', on), // lets YouTube's player reach the network, or shuts it again
  cameraStatus: () => ipcRenderer.invoke('shell:cameraStatus'),
  askCamera: () => ipcRenderer.invoke('shell:askCamera'),
  openPrivacySettings: kind => ipcRenderer.invoke('shell:openPrivacySettings', kind),
  checkForUpdate: () => ipcRenderer.invoke('shell:checkForUpdate'),
  updateState: () => ipcRenderer.invoke('shell:updateState'),
  openLicences: () => ipcRenderer.invoke('shell:openLicences'),
  setLang: lang => ipcRenderer.invoke('shell:setLang', lang),
  saveCard: bytes => ipcRenderer.invoke('shell:saveCard', bytes),
  ...(process.platform === 'darwin' ? { shareCard: bytes => ipcRenderer.invoke('shell:shareCard', bytes) } : {}), // only macOS has the menu
  onCovered: fn => { ipcRenderer.on('shell:covered', (_event, covered) => fn(covered === true)); },
}));
