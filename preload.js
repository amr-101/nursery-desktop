const { contextBridge, ipcRenderer } = require('electron');

// جسر آمن بين الصفحة وبرنامج ويندوز: حفظ التقارير كملف PDF
contextBridge.exposeInMainWorld('nurseryDesktop', {
  isDesktop: true,
  savePdf: (opts) => ipcRenderer.invoke('save-pdf', opts),
  getInfo: () => ipcRenderer.invoke('app-info'),
  checkUpdate: () => ipcRenderer.invoke('check-update')
});
