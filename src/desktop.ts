import { importAndPlace } from './media';
import { newProject } from './actions';
import { useStore } from './store';

interface DesktopApi {
  isDesktop: true;
  onMenu(cb: (cmd: string) => void): void;
  onOpenFiles(cb: (paths: string[]) => void): void;
  ready(): void;
  setLanguage(lang: string): void;
  setProgress(p: number): void;
  setBusy(busy: boolean): void;
  transcode(data: ArrayBuffer, name: string): Promise<{ ok: boolean; canceled?: boolean; path?: string; error?: string }>;
  fileUrl(path: string): string;
}

declare global {
  interface Window { filmcutDesktop?: DesktopApi }
}

/** Present only inside the Windows app; undefined in a normal browser. */
export const desktop: DesktopApi | undefined = typeof window !== 'undefined' ? window.filmcutDesktop : undefined;
export const isDesktop = !!desktop;

const MIME: Record<string, string> = {
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', mkv: 'video/x-matroska', webm: 'video/webm', ogv: 'video/ogg',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', flac: 'audio/flac', opus: 'audio/ogg',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp',
};

async function fileFromPath(p: string): Promise<File> {
  const res = await fetch(desktop!.fileUrl(p));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  const name = p.split(/[\\/]/).pop() ?? 'media';
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return new File([blob], name, { type: MIME[ext] ?? blob.type });
}

let started = false;

/** Wire the page to the desktop shell. Safe to call in a browser (does nothing). */
export function initDesktop() {
  if (!desktop || started) return;
  started = true;

  desktop.onOpenFiles(async (paths) => {
    const s = useStore.getState();
    const files: File[] = [];
    for (const p of paths) {
      try { files.push(await fileFromPath(p)); } catch { s.toast(s.tr('importFailed', { name: p.split(/[\\/]/).pop() ?? p }), 'error'); }
    }
    if (files.length) await importAndPlace(files);
  });

  desktop.onMenu((cmd) => {
    const s = useStore.getState();
    if (cmd === 'export') { if (s.project.clips.length) s.setExportOpen(true); else s.toast(s.tr('exportNothing')); }
    else if (cmd === 'new') void newProject();
    else if (cmd === 'undo') s.undo();
    else if (cmd === 'redo') s.redo();
    else if (cmd === 'shortcuts') s.setHelpOpen(true);
    else if (cmd === 'theme') s.setTheme(s.theme === 'dark' ? 'light' : 'dark');
  });

  desktop.setLanguage(useStore.getState().lang);
  useStore.subscribe((s, prev) => { if (s.lang !== prev.lang) desktop.setLanguage(s.lang); });
  // Tell the shell we are ready only after the saved project has been restored; otherwise a file opened at
  // launch could be imported first and then wiped by the restore.
  const go = () => desktop.ready();
  if (useStore.getState().loaded) go();
  else {
    const unsub = useStore.subscribe((s) => { if (s.loaded) { unsub(); go(); } });
  }
}
