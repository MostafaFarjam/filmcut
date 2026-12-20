import type { MediaItem, MediaMeta, Project } from './types';

const DB_NAME = 'filmcut';
const DB_VERSION = 2;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of ['kv', 'media', 'fonts']) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(store: 'kv' | 'media' | 'fonts', mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => { db.close(); resolve(req.result); };
    t.onerror = () => { db.close(); reject(t.error); };
    t.onabort = () => { db.close(); reject(t.error); };
  });
}

export const saveProject = (p: Project) => tx('kv', 'readwrite', (s) => s.put(p, 'project'));
export const loadProject = () => tx<Project | undefined>('kv', 'readonly', (s) => s.get('project'));

export const saveMedia = (m: MediaItem) => {
  const { url: _url, blob, ...meta } = m;
  return tx('media', 'readwrite', (s) => s.put({ meta, blob }, m.id));
};
export const deleteMedia = (id: string) => tx('media', 'readwrite', (s) => s.delete(id));

export async function loadAllMedia(): Promise<MediaItem[]> {
  const rows = await tx<Array<{ meta: MediaMeta; blob: Blob }>>('media', 'readonly', (s) => s.getAll());
  return rows.map(({ meta, blob }) => ({ ...meta, blob, url: URL.createObjectURL(blob) }));
}

export async function clearAll() {
  await tx('kv', 'readwrite', (s) => s.clear());
  await tx('media', 'readwrite', (s) => s.clear());
}

export const saveFont = (name: string, blob: Blob) => tx('fonts', 'readwrite', (s) => s.put({ name, blob }, name));
export const loadFonts = () => tx<Array<{ name: string; blob: Blob }>>('fonts', 'readonly', (s) => s.getAll());
