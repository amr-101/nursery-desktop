const { app, BrowserWindow, shell, Menu, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

// نسخة واحدة فقط من البرنامج
if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let win;

function createWindow() {
  win = new BrowserWindow({
    width: 1366,
    height: 820,
    minWidth: 1000,
    minHeight: 640,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#f6f7fb',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: false,
      spellcheck: false
    }
  });

  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => { win.maximize(); win.show(); });

  // أي رابط خارجي (واتساب مثلًا) يتفتح في المتصفح وليس داخل البرنامج
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) { e.preventDefault(); if (/^https?:\/\//i.test(url)) shell.openExternal(url); }
  });
}

const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// حفظ تقرير كملف PDF حقيقي (عربي سليم + ترقيم صفحات)
ipcMain.handle('save-pdf', async (_e, opts) => {
  const { html, fileName, landscape, footerText } = opts || {};
  if (typeof html !== 'string' || !html || html.length > 40e6) throw new Error('تعذر إنشاء ملف PDF');
  const safe = String(fileName || 'report').replace(/[\\/:*?"<>|\r\n]+/g, '-').trim().slice(0, 120) || 'report';
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'حفظ التقرير كملف PDF',
    defaultPath: path.join(app.getPath('documents'), `${safe}.pdf`),
    filters: [{ name: 'PDF', extensions: ['pdf'] }]
  });
  if (canceled || !filePath) return { ok: false, canceled: true };

  const tmp = path.join(os.tmpdir(), `nm-report-${Date.now()}-${Math.random().toString(36).slice(2)}.html`);
  fs.writeFileSync(tmp, html, 'utf8');
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false, devTools: false } });
  try {
    await w.loadFile(tmp);
    const footer = `<div style="width:100%;box-sizing:border-box;padding:0 12mm;font-size:8px;color:#6b7280;font-family:Tahoma,Arial,sans-serif;display:flex;justify-content:space-between;direction:rtl">
      <span>${escHtml(String(footerText || '').slice(0, 160))}</span>
      <span>صفحة <span class="pageNumber"></span> من <span class="totalPages"></span></span></div>`;
    const data = await w.webContents.printToPDF({
      pageSize: 'A4',
      landscape: !!landscape,
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: footer,
      margins: { top: 0.45, bottom: 0.7, left: 0.4, right: 0.4 }
    });
    fs.writeFileSync(filePath, data);
  } finally {
    w.destroy();
    fs.rm(tmp, { force: true }, () => {});
  }
  shell.openPath(filePath);
  return { ok: true, filePath };
});

app.on('second-instance', () => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
