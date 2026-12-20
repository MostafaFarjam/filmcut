import { loadFonts, saveFont } from './storage';
import { useStore } from './store';

async function register(name: string, data: ArrayBuffer) {
  const face = new FontFace(name, data);
  await face.load();
  document.fonts.add(face);
}

/** Add a user font (TTF/OTF/WOFF/WOFF2). The family name comes from the file name. */
export async function importFont(file: File): Promise<string | null> {
  const name = file.name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Custom font';
  try {
    await register(name, await file.arrayBuffer());
    saveFont(name, file).catch(() => undefined);
    useStore.getState().addFont(name);
    return name;
  } catch {
    const s = useStore.getState();
    s.toast(s.tr('importFailed', { name: file.name }), 'error');
    return null;
  }
}

export async function restoreFonts() {
  try {
    for (const f of await loadFonts()) {
      await register(f.name, await f.blob.arrayBuffer());
      useStore.getState().addFont(f.name);
    }
  } catch { /* fonts are optional */ }
}
