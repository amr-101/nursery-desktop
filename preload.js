const { contextBridge, ipcRenderer } = require('electron');

// جسر آمن بين الصفحة وبرنامج ويندوز: حفظ التقارير كملف PDF
contextBridge.exposeInMainWorld('nurseryDesktop', {
  isDesktop: true,
  savePdf: (opts) => ipcRenderer.invoke('save-pdf', opts),
  getInfo: () => ipcRenderer.invoke('app-info'),
  checkUpdate: () => ipcRenderer.invoke('check-update'),
  downloadUpdate: () => ipcRenderer.invoke('update-download'),
  installUpdate: () => ipcRenderer.invoke('update-install'),
  dismissUpdate: (v) => ipcRenderer.invoke('update-dismiss', v),
  onUpdate: (cb) => { ipcRenderer.on('update', (_e, msg) => cb(msg)); }
});
