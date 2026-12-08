const { app, BrowserWindow, shell, Menu, ipcMain, dialog, clipboard, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

// نسخة واحدة فقط من البرنامج
if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let win;
let closing = false, installing = false;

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

  // عند الإغلاق: نطلب من الواجهة أخذ نسخة احتياطية أولًا (مهلة 6 ثوانٍ كحد أقصى)
  win.on('close', (e) => {
    if (closing || installing) return;
    closing = true; e.preventDefault();
    try { win.webContents.send('before-close'); } catch { win.destroy(); return; }
    setTimeout(() => { if (win && !win.isDestroyed()) win.destroy(); }, 6000);
  });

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
ipcMain.handle('copy-image', (_e, dataUrl) => {
  try {
    if (typeof dataUrl !== 'string' || !/^data:image\/(jpeg|png);base64,/.test(dataUrl) || dataUrl.length > 30e6) return { ok: false };
    const img = nativeImage.createFromDataURL(dataUrl); if (img.isEmpty()) return { ok: false };
    clipboard.writeImage(img); return { ok: true };
  } catch { return { ok: false }; }
});
ipcMain.handle('save-images', async (_e, files) => {
  try {
    if (!Array.isArray(files) || !files.length || files.length > 40) return { ok: false };
    const r = await dialog.showOpenDialog(win, { title: 'اختر فولدر لحفظ الصور', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return { ok: false };
    for (const f of files) {
      const m = /^data:image\/jpeg;base64,(.+)$/.exec(String(f.dataUrl || '')); if (!m) continue;
      const name = String(f.name || 'photo.jpg').replace(/[\\/:*?"<>|\r\n]+/g, '-').slice(0, 100);
      fs.writeFileSync(path.join(r.filePaths[0], name), Buffer.from(m[1], 'base64'));
    }
    return { ok: true, folder: r.filePaths[0] };
  } catch { return { ok: false }; }
});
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

// ---------- النسخ الاحتياطي التلقائي ----------
const cfgPath = () => path.join(app.getPath('userData'), 'config.json');
const readCfg = () => { try { return JSON.parse(fs.readFileSync(cfgPath(), 'utf8')); } catch { return {}; } };
const writeCfg = (c) => { try { fs.writeFileSync(cfgPath(), JSON.stringify(c)); } catch { /* ignore */ } };
const fallbackDir = () => path.join(app.getPath('userData'), 'backups');
ipcMain.handle('backup-info', () => ({ folder: readCfg().backupFolder || '', fallback: fallbackDir() }));
ipcMain.handle('backup-choose', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'اختر فولدر النسخ الاحتياطي (فلاشة أو درايف)', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return { ok: false };
  const c = readCfg(); c.backupFolder = r.filePaths[0]; writeCfg(c); return { ok: true, folder: c.backupFolder };
});
function pruneBackups(dir, prefix, keep) {
  try { const list = fs.readdirSync(dir).filter((f) => f.startsWith(prefix) && f.endsWith('.json')).sort().reverse(); for (const f of list.slice(keep)) fs.rmSync(path.join(dir, f), { force: true }); } catch { /* ignore */ }
}
ipcMain.handle('backup-write', (_e, opts) => {
  const { name, content } = opts || {};
  if (typeof name !== 'string' || !/^[\w.-]+\.json$/.test(name) || typeof content !== 'string' || content.length > 400e6) return { ok: false };
  const cfg = readCfg(); const tryWrite = (dir) => { fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, name); fs.writeFileSync(f, content, 'utf8'); pruneBackups(dir, 'nursery-backup-', 30); pruneBackups(dir, 'nursery-pre-update-', 10); pruneBackups(dir, 'nursery-pre-migration-', 10); return f; };
  let warn = '';
  if (cfg.backupFolder) { try { return { ok: true, external: true, path: tryWrite(cfg.backupFolder) }; } catch { warn = 'تعذر الحفظ في الفولدر المختار (الفلاشة غير موصّلة؟) — تم الحفظ داخل الجهاز.'; } }
  try { return { ok: true, external: false, path: tryWrite(fallbackDir()), warn }; } catch { return { ok: false }; }
});
ipcMain.handle('close-ready', () => { if (win && !win.isDestroyed()) win.destroy(); });

// ---------- التحديث (من GitHub Releases) ----------
// يعمل في النسخة المثبّتة فقط. عند وجود إصدار جديد تظهر للعميل نافذة «يوجد تحديث متاح» (تحديث الآن / ليس الآن).
// أي فشل (لا إنترنت مثلًا) لا يؤثر على البرنامج.
let autoUpdater = null;
let manualCheck = false;
let downloading = false;
const dismissedVersions = new Set();
const sendUpdate = (msg) => { try { if (win && !win.isDestroyed()) win.webContents.send('update', msg); } catch { /* ignore */ } };

function setupAutoUpdate() {
  if (!app.isPackaged) return;
  try { ({ autoUpdater } = require('electron-updater')); } catch { return; }
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.on('update-available', (info) => {
    if (manualCheck || !dismissedVersions.has(info.version)) sendUpdate({ type: 'available', version: info.version });
  });
  autoUpdater.on('download-progress', (p) => sendUpdate({ type: 'progress', percent: Math.round(p.percent || 0) }));
  autoUpdater.on('update-downloaded', (info) => { downloading = false; sendUpdate({ type: 'ready', version: info.version }); });
  autoUpdater.on('error', (e) => {
    const r = explainUpdateError(e);
    if (downloading) { downloading = false; sendUpdate({ type: 'error', message: r.message }); }
  });
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 15000);
  setInterval(check, 6 * 60 * 60 * 1000);
}

ipcMain.handle('update-download', async () => {
  if (!autoUpdater || downloading) return { ok: false };
  downloading = true;
  try { await autoUpdater.downloadUpdate(); return { ok: true }; }
  catch (e) { downloading = false; return explainUpdateError(e); }
});
ipcMain.handle('update-install', () => { installing = true; if (autoUpdater) autoUpdater.quitAndInstall(true, true); });
ipcMain.handle('update-dismiss', (_e, v) => { if (v) dismissedVersions.add(String(v)); });

/* ---- الترخيص: رقم الجهاز + حفظ حالة التجربة/الكود في مكانين ---- */
const crypto = require('crypto');
const licFiles = () => [path.join(app.getPath('userData'), 'license.json'), path.join(app.getPath('appData'), 'NurseryLic', 'state.json')];
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const mergeLicMain = (a, b) => {
  if (!a || !b) return a || b || {};
  const o = { ...b, ...a }; o.trialStart = [a.trialStart, b.trialStart].filter(Boolean).sort()[0] || ''; o.lastSeen = [a.lastSeen, b.lastSeen].filter(Boolean).sort().pop() || '';
  o.used = [...new Set([...(a.used || []), ...(b.used || [])])]; o.license = a.license || b.license || ''; o.xEnd = [a.xEnd, b.xEnd].filter(Boolean).sort().pop() || '';
  o.wa = [a.wa, b.wa].filter(Boolean).sort((x, y) => (y.m || '').localeCompare(x.m || '') || (y.n || 0) - (x.n || 0))[0] || { m: '', n: 0 }; return o;
};
ipcMain.handle('lic-get', () => licFiles().map(readJson).reduce((acc, x) => mergeLicMain(acc, x), null) || {});
ipcMain.handle('lic-put', (_e, st) => { for (const f of licFiles()) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(st)); } catch { /* ignore */ } } return true; });
const deviceId = () => {
  const saved = readJson(path.join(app.getPath('userData'), 'device.json')) || readJson(path.join(app.getPath('appData'), 'NurseryLic', 'device.json'));
  if (saved && saved.id) return saved.id;
  const macs = Object.values(os.networkInterfaces()).flat().filter((i) => i && !i.internal && i.mac && i.mac !== '00:00:00:00:00:00').map((i) => i.mac).sort();
  const raw = [os.platform(), os.arch(), (os.cpus()[0] || {}).model || '', os.hostname(), macs[0] || '', os.userInfo().username].join('|');
  const hex = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16).toUpperCase(); const id = hex.match(/.{4}/g).join('-');
  for (const f of [path.join(app.getPath('userData'), 'device.json'), path.join(app.getPath('appData'), 'NurseryLic', 'device.json')]) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify({ id })); } catch { /* ignore */ } }
  return id;
};
ipcMain.handle('device-info', () => ({ id: deviceId(), host: os.hostname(), os: `${os.type()} ${os.release()} ${os.arch()}` }));

ipcMain.handle('app-info', () => ({ version: app.getVersion(), packaged: app.isPackaged }));
function explainUpdateError(e) {
  const m = String((e && (e.message || e.code)) || e || '');
  try { fs.appendFileSync(path.join(app.getPath('userData'), 'update.log'), `[${new Date().toISOString()}] ${m.slice(0, 600)}\n`); } catch { /* ignore */ }
  let message = 'تعذر التحقق من التحديثات.';
  if (/ENOENT.*app-update|app-update\.yml/i.test(m)) message = 'هذه النسخة لم تُبنَ بإعدادات التحديث. ابنِها من GitHub Actions بعد آخر تعديل ثم ثبّتها.';
  else if (/404|Cannot find latest|latest\.yml|No published versions|Unable to find latest version/i.test(m)) message = 'لم يُعثر على إصدار منشور على GitHub: إما أنه لم يُنشر Release بعد (Tag مثل v1.0.1)، أو أن الـ repository خاص، أو ملف latest.yml غير موجود في الإصدار.';
  else if (/401|403|rate limit/i.test(m)) message = 'GitHub رفض الطلب: قد يكون الـ repository خاصًا أو تم تجاوز حد الطلبات.';
  else if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ECONNRESET|EAI_AGAIN|ERR_INTERNET|ERR_NAME|ERR_CONNECTION|net::/i.test(m)) message = 'تعذر الوصول إلى GitHub. تأكد من الإنترنت ومن أن جدار الحماية أو الـ VPN لا يمنع github.com.';
  return { ok: false, message, detail: m.replace(/\s+/g, ' ').slice(0, 220) };
}
ipcMain.handle('check-update', async () => {
  if (!autoUpdater) return { ok: false, message: 'التحديث التلقائي يعمل في النسخة المثبّتة على ويندوز فقط.' };
  try {
    manualCheck = true;
    const r = await autoUpdater.checkForUpdates();
    const v = r && r.updateInfo && r.updateInfo.version;
    const available = !!(r && (r.isUpdateAvailable ?? (v && v !== app.getVersion())));
    return available ? { ok: true, available: true, version: v, message: `يوجد إصدار جديد ${v}.` } : { ok: true, available: false, message: 'أنت تستخدم أحدث إصدار.' };
  } catch (e) { return explainUpdateError(e); }
  finally { manualCheck = false; }
});

app.on('second-instance', () => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});

app.whenReady().then(() => { createWindow(); setupAutoUpdate(); });
app.on('window-all-closed', () => app.quit());
