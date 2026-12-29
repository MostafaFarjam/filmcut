// Safe bridge between the editor (web page) and the desktop shell. Nothing here exposes Node or the file system:
// the page can only listen for events and send small status messages.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('filmcutDesktop', {
  isDesktop: true,
  onMenu: (cb) => { ipcRenderer.on('menu', (_e, cmd) => cb(String(cmd))); },
  onOpenFiles: (cb) => { ipcRenderer.on('open-files', (_e, paths) => cb(Array.isArray(paths) ? paths.map(String) : [])); },
  ready: () => ipcRenderer.send('renderer-ready'),
  setLanguage: (lang) => ipcRenderer.send('set-language', lang === 'fa' ? 'fa' : 'en'),
  setProgress: (p) => ipcRenderer.send('progress', Number(p)),
  setBusy: (busy) => ipcRenderer.send('busy', !!busy),
  // Converts a recorded export (ArrayBuffer) to H.264/AAC MP4 and asks where to save it.
  transcode: (data, name) => ipcRenderer.invoke('transcode', { data, name }),
  // Only files the user picked (dialog, double-click, "Open with") can be read through this address.
  fileUrl: (p) => 'localfile://f/?p=' + encodeURIComponent(p),
});
