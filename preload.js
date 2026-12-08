const { contextBridge, ipcRenderer } = require('electron');

// جسر آمن بين الصفحة وبرنامج ويندوز: حفظ التقارير كملف PDF
contextBridge.exposeInMainWorld('nurseryDesktop', {
  isDesktop: true,
  copyImage: (d) => ipcRenderer.invoke('copy-image', d),
  saveImages: (f) => ipcRenderer.invoke('save-images', f),
  savePdf: (opts) => ipcRenderer.invoke('save-pdf', opts),
  getInfo: () => ipcRenderer.invoke('app-info'),
  deviceInfo: () => ipcRenderer.invoke('device-info'),
  licGet: () => ipcRenderer.invoke('lic-get'),
  licPut: (st) => ipcRenderer.invoke('lic-put', st),
  checkUpdate: () => ipcRenderer.invoke('check-update'),
  downloadUpdate: () => ipcRenderer.invoke('update-download'),
  installUpdate: () => ipcRenderer.invoke('update-install'),
  dismissUpdate: (v) => ipcRenderer.invoke('update-dismiss', v),
  backupInfo: () => ipcRenderer.invoke('backup-info'),
  backupChoose: () => ipcRenderer.invoke('backup-choose'),
  backupWrite: (o) => ipcRenderer.invoke('backup-write', o),
  closeReady: () => ipcRenderer.invoke('close-ready'),
  onBeforeClose: (cb) => { ipcRenderer.on('before-close', () => cb()); },
  onUpdate: (cb) => { ipcRenderer.on('update', (_e, msg) => cb(msg)); }
});
