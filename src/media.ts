import { uid } from './ops';
import type { MediaItem, MediaKind } from './types';
import { saveMedia } from './storage';
import { useStore } from './store';

let decodeCtx: AudioContext | null = null;

export const kindOf = (f: File): MediaKind | null => {
  if (f.type.startsWith('video/')) return 'video';
  if (f.type.startsWith('audio/')) return 'audio';
  if (f.type.startsWith('image/')) return 'image';
  const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
  if (['mp4', 'mov', 'm4v', 'webm', 'mkv', 'ogv'].includes(ext)) return 'video';
  if (['mp3', 'wav', 'm4a', 'aac', 'ogg', 'oga', 'flac', 'opus'].includes(ext)) return 'audio';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp'].includes(ext)) return 'image';
  return null;
};

function waitFor(el: HTMLMediaElement | HTMLImageElement, ok: string, timeoutMs = 15000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
    el.addEventListener(ok, () => { clearTimeout(timer); resolve(); }, { once: true });
    el.addEventListener('error', () => { clearTimeout(timer); reject(new Error('decode')); }, { once: true });
  });
}

function drawThumb(src: CanvasImageSource, sw: number, sh: number): string {
  const h = 108;
  const w = Math.max(1, Math.round((sw / sh) * h));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d')!.drawImage(src, 0, 0, w, h);
  return c.toDataURL('image/jpeg', 0.7);
}

async function computePeaks(blob: Blob, buckets = 400): Promise<number[] | undefined> {
  if (blob.size > 150 * 1024 * 1024) return undefined;
  try {
    decodeCtx ??= new AudioContext();
    const buf = await decodeCtx.decodeAudioData(await blob.arrayBuffer());
    const data = buf.getChannelData(0);
    const step = Math.max(1, Math.floor(data.length / buckets));
    const peaks: number[] = [];
    for (let i = 0; i < buckets; i++) {
      let max = 0;
      const from = i * step;
      const to = Math.min(data.length, from + step);
      for (let j = from; j < to; j += 8) max = Math.max(max, Math.abs(data[j]));
      peaks.push(Math.round(max * 100) / 100);
    }
    return peaks;
  } catch {
    return undefined;
  }
}

export async function readMedia(file: File): Promise<MediaItem> {
  const kind = kindOf(file);
  if (!kind) throw new Error('unsupported');
  const url = URL.createObjectURL(file);
  const base = { id: uid(), name: file.name.replace(/\.[^.]+$/, ''), kind, size: file.size, url, blob: file as Blob };
  try {
    if (kind === 'image') {
      const img = new Image();
      img.src = url;
      await waitFor(img, 'load');
      return { ...base, duration: 5, width: img.naturalWidth, height: img.naturalHeight, thumb: drawThumb(img, img.naturalWidth, img.naturalHeight) };
    }
    if (kind === 'audio') {
      const a = document.createElement('audio');
      a.preload = 'metadata';
      a.src = url;
      await waitFor(a, 'loadedmetadata');
      if (!Number.isFinite(a.duration)) {
        // Recorded WebM audio reports Infinity until the end is reached once.
        a.currentTime = 1e101;
        await new Promise<void>((r) => a.addEventListener('timeupdate', () => r(), { once: true }));
        a.currentTime = 0;
      }
      return { ...base, duration: a.duration, width: 0, height: 0, peaks: await computePeaks(file) };
    }
    const v = document.createElement('video');
    v.preload = 'auto';
    v.muted = true;
    v.src = url;
    await waitFor(v, 'loadeddata');
    const duration = v.duration;
    v.currentTime = Math.min(1, duration * 0.1);
    await waitFor(v, 'seeked');
    const thumb = drawThumb(v, v.videoWidth, v.videoHeight);
    const peaks = await computePeaks(file);
    return { ...base, duration, width: v.videoWidth, height: v.videoHeight, thumb, peaks };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

/** Import files into the project. Returns the new items in order. */
export async function importFiles(files: File[]): Promise<MediaItem[]> {
  const s = useStore.getState();
  const out: MediaItem[] = [];
  for (const f of files) {
    if (!kindOf(f)) { s.toast(s.tr('importFailed', { name: f.name }), 'error'); continue; }
    try {
      s.toast(s.tr('importing', { name: f.name }));
      const m = await readMedia(f);
      useStore.getState().addMedia([m]);
      saveMedia(m).catch(() => undefined);
      out.push(m);
    } catch {
      s.toast(s.tr('importFailed', { name: f.name }), 'error');
    }
  }
  return out;
}

export async function importAndPlace(files: File[], start?: number, trackId?: string) {
  const items = await importFiles(files);
  let t = start;
  for (const m of items) {
    const id = useStore.getState().placeMedia(m.id, { start: t, trackId });
    const c = useStore.getState().project.clips.find((x) => x.id === id);
    if (c && t !== undefined) t = c.start + c.duration;
  }
}
