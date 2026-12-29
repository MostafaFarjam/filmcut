// Desktop shell for FilmCut: window, native menu, "Open with", background-safe export, taskbar progress.
const {
  app, BrowserWindow, Menu, dialog, ipcMain, net, powerSaveBlocker, protocol, screen, session, shell,
} = require('electron');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const DIST = path.join(__dirname, '..', 'dist');
const SITE = 'https://filmcut.mostafa8farjam.workers.dev/';
const REPO = 'https://github.com/MostafaFarjam/filmcut';

const MIME = {
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', mkv: 'video/x-matroska', webm: 'video/webm', ogv: 'video/ogg',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', flac: 'audio/flac', opus: 'audio/ogg',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp',
};
const extOf = (p) => path.extname(p).slice(1).toLowerCase();
const isMedia = (p) => Object.prototype.hasOwnProperty.call(MIME, extOf(p));

// Keep rendering and timers alive when the window is covered or minimised, so a long export is not paused.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

// Secure, standard origins instead of file://, so modules, IndexedDB, the microphone and MediaRecorder behave like on the web.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
  { scheme: 'localfile', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
]);

let win = null;
let rendererReady = false;
let pending = [];
let lang = 'en';
let blocker = null;
const approved = new Set(); // absolute paths the user chose; the only files the page may read

const L = {
  en: {
    file: '&File', importMedia: 'Import media…', exportVideo: 'Export video…', newProject: 'New project', quit: 'Quit',
    edit: '&Edit', undo: 'Undo', redo: 'Redo', view: '&View', theme: 'Switch light / dark', fullscreen: 'Toggle full screen',
    help: '&Help', shortcuts: 'Keyboard shortcuts', website: 'Open website', github: 'Project on GitHub', about: 'About FilmCut',
    mediaFiles: 'Video, audio and images', aboutDetail: 'A simple video editor. Your files never leave your computer.\nMIT licensed.',
  },
  fa: {
    file: '&پرونده', importMedia: 'افزودن رسانه…', exportVideo: 'خروجی گرفتن از ویدیو…', newProject: 'پروژهٔ جدید', quit: 'خروج',
    edit: '&ویرایش', undo: 'بازگردانی', redo: 'انجام دوباره', view: '&نما', theme: 'تغییر تم روشن / تاریک', fullscreen: 'تمام‌صفحه',
    help: '&راهنما', shortcuts: 'میان‌برهای صفحه‌کلید', website: 'باز کردن وب‌سایت', github: 'پروژه در گیت‌هاب', about: 'دربارهٔ فیلم‌کات',
    mediaFiles: 'ویدیو، صدا و عکس', aboutDetail: 'یک ویرایشگر ویدیوی ساده. فایل‌های شما هرگز از کامپیوترتان خارج نمی‌شوند.\nمجوز MIT.',
  },
};

const send = (channel, payload) => { if (win && !win.isDestroyed()) win.webContents.send(channel, payload); };
const fromOurPage = (e) => { try { return e.senderFrame.url.startsWith('app://'); } catch { return false; } };

function deliver(paths) {
  const ok = paths.map((p) => path.resolve(p)).filter((p) => isMedia(p) && fs.existsSync(p));
  if (!ok.length) return;
  ok.forEach((p) => approved.add(p));
  if (win && rendererReady) send('open-files', ok); else pending.push(...ok);
}

const mediaArgs = (argv) => argv.filter((a) => a && !a.startsWith('-') && isMedia(a) && fs.existsSync(a));

async function importDialog() {
  const r = await dialog.showOpenDialog(win, {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: L[lang].mediaFiles, extensions: Object.keys(MIME) }],
  });
  if (!r.canceled) deliver(r.filePaths);
}

function buildMenu() {
  const t = L[lang];
  const cmd = (c) => () => send('menu', c);
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: t.file, submenu: [
      { label: t.importMedia, accelerator: 'CmdOrCtrl+O', click: () => void importDialog() },
      { label: t.exportVideo, accelerator: 'CmdOrCtrl+E', click: cmd('export') },
      { label: t.newProject, accelerator: 'CmdOrCtrl+N', click: cmd('new') },
      { type: 'separator' },
      { label: t.quit, role: 'quit' },
    ] },
    // Undo/redo are handled by the editor's own shortcuts (so text boxes keep their native undo).
    { label: t.edit, submenu: [
      { label: t.undo, click: cmd('undo') }, { label: t.redo, click: cmd('redo') }, { type: 'separator' },
      { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' },
    ] },
    { label: t.view, submenu: [
      { label: t.theme, click: cmd('theme') }, { type: 'separator' },
      { label: t.fullscreen, role: 'togglefullscreen' },
      { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' },
    ] },
    { label: t.help, submenu: [
      { label: t.shortcuts, click: cmd('shortcuts') }, { type: 'separator' },
      { label: t.website, click: () => void shell.openExternal(SITE) },
      { label: t.github, click: () => void shell.openExternal(REPO) },
      { type: 'separator' },
      { label: t.about, click: () => void dialog.showMessageBox(win, { type: 'info', title: 'FilmCut', message: `FilmCut ${app.getVersion()}`, detail: t.aboutDetail }) },
    ] },
  ]));
}

// ---- convert the recorded export to H.264/AAC with the bundled FFmpeg (plays on phones, social media, any player) ----
function ffmpegPath() {
  if (process.env.FILMCUT_FFMPEG) return process.env.FILMCUT_FFMPEG;
  try {
    let p = require('ffmpeg-static');
    if (p && p.includes('app.asar')) p = p.replace('app.asar', 'app.asar.unpacked');
    return p;
  } catch { return null; }
}

async function transcode(req) {
  const bin = ffmpegPath();
  if (!bin || !fs.existsSync(bin)) return { ok: false, error: 'FFmpeg was not found in this install.' };
  const tmp = fs.mkdtempSync(path.join(app.getPath('temp'), 'filmcut-'));
  const input = path.join(tmp, 'input.bin');
  const output = path.join(tmp, 'output.mp4');
  try {
    fs.writeFileSync(input, Buffer.from(req.data));
    await new Promise((resolve, reject) => {
      const p = spawn(bin, ['-y', '-v', 'error', '-i', input, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18',
        '-vf', 'scale=out_range=tv,format=yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', output], { windowsHide: true });
      let err = '';
      p.stderr.on('data', (d) => { err += d; });
      p.on('error', reject);
      p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err.slice(-400) || `ffmpeg exited with ${code}`))));
    });
    const safe = String(req.name || 'video').replace(/[\\/:*?"<>|]/g, '_').slice(0, 120) + '.mp4';
    let target;
    if (process.env.FILMCUT_TEST_SAVE_DIR) target = path.join(process.env.FILMCUT_TEST_SAVE_DIR, safe); // automated tests only
    else {
      const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('videos'), safe), filters: [{ name: 'MP4 video', extensions: ['mp4'] }] });
      if (r.canceled || !r.filePath) return { ok: true, canceled: true };
      target = r.filePath;
    }
    fs.copyFileSync(output, target);
    if (!process.env.FILMCUT_TEST_SAVE_DIR) shell.showItemInFolder(target);
    return { ok: true, path: target };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ---- remember window size and position ----
const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');
function loadState() {
  const fallback = { width: 1440, height: 900 };
  try {
    const s = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    if (!Number.isFinite(s.width) || !Number.isFinite(s.height)) return fallback;
    const visible = Number.isFinite(s.x) && Number.isFinite(s.y) &&
      screen.getAllDisplays().some((d) => s.x >= d.bounds.x - 50 && s.y >= d.bounds.y - 50 && s.x < d.bounds.x + d.bounds.width - 100 && s.y < d.bounds.y + d.bounds.height - 100);
    return { width: Math.max(900, s.width), height: Math.max(600, s.height), ...(visible ? { x: s.x, y: s.y } : {}), maximized: !!s.maximized };
  } catch { return fallback; }
}
function saveState() {
  if (!win || win.isDestroyed()) return;
  try {
    const b = win.getNormalBounds();
    fs.writeFileSync(stateFile(), JSON.stringify({ ...b, maximized: win.isMaximized() }));
  } catch { /* not important */ }
}

function createWindow() {
  const st = loadState();
  win = new BrowserWindow({
    width: st.width, height: st.height, x: st.x, y: st.y, minWidth: 900, minHeight: 600,
    backgroundColor: '#efefef', title: 'FilmCut', icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false,
      spellcheck: false, backgroundThrottling: false,
    },
  });
  if (st.maximized) win.maximize();
  win.loadURL('app://filmcut/index.html');
  win.webContents.on('did-start-loading', () => { rendererReady = false; });
  win.on('close', saveState);
  win.on('closed', () => { win = null; });

  // Links never navigate inside the editor; they open in the user's browser.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) void shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('app://')) { e.preventDefault(); if (/^https?:/.test(url)) void shell.openExternal(url); }
  });
  // The editor warns before unloading while playing; never let that block closing the window.
  win.webContents.on('will-prevent-unload', (e) => e.preventDefault());
}

function main() {
  if (!app.requestSingleInstanceLock()) { app.quit(); return; }

  // A second launch ("Open with FilmCut" while it is already running) hands its files to this window.
  app.on('second-instance', (_e, argv) => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
    deliver(mediaArgs(argv.slice(1)));
  });
  pending = mediaArgs(process.argv.slice(1)).map((p) => path.resolve(p));
  pending.forEach((p) => approved.add(p));

  ipcMain.on('renderer-ready', (e) => {
    if (!fromOurPage(e)) return;
    rendererReady = true;
    if (pending.length) { send('open-files', pending); pending = []; }
  });
  ipcMain.on('set-language', (e, l) => { if (fromOurPage(e)) { lang = l === 'fa' ? 'fa' : 'en'; buildMenu(); } });
  ipcMain.on('progress', (e, p) => {
    if (fromOurPage(e) && win) win.setProgressBar(Number.isFinite(p) && p >= 0 && p <= 1 ? p : -1);
  });
  ipcMain.on('busy', (e, busy) => {
    if (!fromOurPage(e)) return;
    if (busy && blocker === null) blocker = powerSaveBlocker.start('prevent-display-sleep');
    else if (!busy && blocker !== null) { powerSaveBlocker.stop(blocker); blocker = null; }
  });

  ipcMain.handle('transcode', (e, req) => (fromOurPage(e) ? transcode(req) : { ok: false, error: 'forbidden' }));

  app.whenReady().then(() => {
    protocol.handle('app', (request) => {
      const pathname = decodeURIComponent(new URL(request.url).pathname);
      const file = path.normalize(path.join(DIST, pathname === '/' ? 'index.html' : pathname));
      if (!file.startsWith(DIST)) return new Response('Forbidden', { status: 403 });
      return net.fetch(pathToFileURL(file).toString());
    });
    protocol.handle('localfile', async (request) => {
      const p = new URL(request.url).searchParams.get('p');
      if (!p || !approved.has(path.resolve(p))) return new Response('Forbidden', { status: 403 });
      const res = await net.fetch(pathToFileURL(p).toString());
      const headers = new Headers(res.headers);
      headers.set('access-control-allow-origin', '*');
      if (MIME[extOf(p)]) headers.set('content-type', MIME[extOf(p)]);
      return new Response(res.body, { status: res.status, headers });
    });

    // Only the microphone (voice-over) and fullscreen are ever needed.
    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
      callback(permission === 'media' || permission === 'fullscreen');
    });
    // After an export is saved, show it in Explorer.
    session.defaultSession.on('will-download', (_e, item) => {
      item.once('done', (_ev, state) => { if (state === 'completed') shell.showItemInFolder(item.getSavePath()); });
    });

    buildMenu();
    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });

  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}

main();
