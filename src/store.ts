import { create } from 'zustand';
import type { Clip, MediaItem, Project, TextStyle } from './types';
import {
  clipEnd, clamp, defaultLook, defaultProject, defaultText, defaultTransform, findFreeStart,
  hasSourceMedia, mediaLimitEnd, projectDuration, rippleDelete, setClipSpeed, sortedOnTrack,
  splitClip, trackAccepts, trimClipEnd, trimClipStart, uid, MIN_DUR,
} from './ops';
import { detectLang, translate, type Key, type Lang } from './i18n';

export interface Toast { id: string; text: string; kind: 'info' | 'error' }
export type MobileView = 'media' | 'stage' | 'props';
export type LeftTab = 'media' | 'text';
export type Tool = 'speed' | 'volume' | 'filter' | 'adjust' | 'fade' | 'position' | 'text' | 'canvas' | 'stickers' | 'crop' | 'mask' | 'effects' | 'chroma';

interface State {
  project: Project;
  media: Record<string, MediaItem>;
  selectedId: string | null;
  playhead: number;
  playing: boolean;
  zoom: number; // pixels per second
  snapping: boolean;
  past: Project[];
  future: Project[];
  leftTab: LeftTab;
  view: MobileView;
  lang: Lang;
  exportOpen: boolean;
  helpOpen: boolean;
  toasts: Toast[];
  loaded: boolean;
  activeTool: Tool | null;
  recording: boolean;
  theme: 'light' | 'dark';
  setTheme: (t: 'light' | 'dark') => void;
  fonts: string[];
  addFont: (name: string) => void;

  setTool: (t: Tool | null) => void;
  setRecording: (r: boolean) => void;
  setPlayhead: (t: number) => void;
  setPlaying: (p: boolean) => void;
  select: (id: string | null) => void;
  setZoom: (z: number) => void;
  setSnapping: (s: boolean) => void;
  setLeftTab: (t: LeftTab) => void;
  setView: (v: MobileView) => void;
  setLang: (l: Lang) => void;
  setExportOpen: (o: boolean) => void;
  setHelpOpen: (o: boolean) => void;
  tr: (key: Key, vars?: Record<string, string | number>) => string;
  toast: (text: string, kind?: Toast['kind']) => void;
  dismissToast: (id: string) => void;

  /** Replace the project and remember the old one for undo. */
  commit: (fn: (p: Project) => Project) => void;
  /** Replace the project without a history entry (use inside a gesture after checkpoint()). */
  patch: (fn: (p: Project) => Project) => void;
  checkpoint: () => void;
  undo: () => void;
  redo: () => void;

  updateClip: (id: string, fn: (c: Clip) => Clip, history?: boolean) => void;
  addMedia: (items: MediaItem[]) => void;
  removeMedia: (id: string) => void;
  placeMedia: (mediaId: string, opts?: { trackId?: string; start?: number }) => string | null;
  addText: (text?: Partial<TextStyle>, opts?: { start?: number; duration?: number; y?: number }) => string;
  addClips: (clips: Clip[]) => void;
  splitAtPlayhead: () => void;
  deleteSelected: (ripple?: boolean) => void;
  duplicateSelected: () => void;
  trimToPlayhead: (edge: 'start' | 'end') => void;
  setSpeed: (id: string, speed: number) => void;
  resetProject: (p?: Project) => void;
  hydrate: (p: Project | undefined, media: MediaItem[]) => void;
  toggleTrack: (id: string, key: 'muted' | 'hidden' | 'locked') => void;
}

const HISTORY_LIMIT = 100;

export const useStore = create<State>((set, get) => ({
  project: defaultProject(),
  media: {},
  selectedId: null,
  playhead: 0,
  playing: false,
  zoom: 60,
  snapping: true,
  past: [],
  future: [],
  leftTab: 'media',
  view: 'stage',
  lang: detectLang(),
  exportOpen: false,
  helpOpen: false,
  toasts: [],
  loaded: false,
  activeTool: null,
  recording: false,
  theme: (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light') as 'light' | 'dark',
  setTheme: (theme) => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0a0a0a' : '#efefef');
    try { localStorage.setItem('filmcut.theme', theme); } catch { /* ignore */ }
    set({ theme });
  },
  fonts: [],
  addFont: (name) => set((s) => (s.fonts.includes(name) ? s : { fonts: [...s.fonts, name] })),

  setTool: (activeTool) => set({ activeTool }),
  setRecording: (recording) => set({ recording }),
  setPlayhead: (t) => set({ playhead: Math.max(0, t) }),
  setPlaying: (playing) => set({ playing }),
  select: (selectedId) => set((s) => ({ selectedId, activeTool: selectedId === s.selectedId ? s.activeTool : null })),
  setZoom: (z) => set({ zoom: clamp(z, 4, 600) }),
  setSnapping: (snapping) => set({ snapping }),
  setLeftTab: (leftTab) => set({ leftTab }),
  setView: (view) => set({ view }),
  setLang: (lang) => {
    try { localStorage.setItem('filmcut.lang', lang); } catch { /* ignore */ }
    set({ lang });
  },
  setExportOpen: (exportOpen) => set({ exportOpen }),
  setHelpOpen: (helpOpen) => set({ helpOpen }),
  tr: (key, vars) => translate(get().lang, key, vars),
  toast: (text, kind = 'info') => {
    const id = uid();
    set((s) => ({ toasts: [...s.toasts, { id, text, kind }] }));
    setTimeout(() => get().dismissToast(id), kind === 'error' ? 7000 : 3500);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  commit: (fn) => set((s) => ({
    project: fn(s.project),
    past: [...s.past, s.project].slice(-HISTORY_LIMIT),
    future: [],
  })),
  patch: (fn) => set((s) => ({ project: fn(s.project) })),
  checkpoint: () => set((s) => ({ past: [...s.past, s.project].slice(-HISTORY_LIMIT), future: [] })),
  undo: () => set((s) => {
    const prev = s.past[s.past.length - 1];
    if (!prev) return s;
    const selectedId = s.selectedId && prev.clips.some((c) => c.id === s.selectedId) ? s.selectedId : null;
    return { project: prev, past: s.past.slice(0, -1), future: [s.project, ...s.future], selectedId };
  }),
  redo: () => set((s) => {
    const next = s.future[0];
    if (!next) return s;
    const selectedId = s.selectedId && next.clips.some((c) => c.id === s.selectedId) ? s.selectedId : null;
    return { project: next, future: s.future.slice(1), past: [...s.past, s.project], selectedId };
  }),

  updateClip: (id, fn, history = true) => {
    const apply = (p: Project): Project => ({ ...p, clips: p.clips.map((c) => (c.id === id ? fn(c) : c)) });
    if (history) get().commit(apply); else get().patch(apply);
  },

  addMedia: (items) => set((s) => {
    const media = { ...s.media };
    for (const m of items) media[m.id] = m;
    return { media };
  }),

  removeMedia: (id) => {
    get().commit((p) => ({ ...p, clips: p.clips.filter((c) => c.mediaId !== id) }));
    set((s) => {
      const media = { ...s.media };
      const m = media[id];
      if (m) URL.revokeObjectURL(m.url);
      delete media[id];
      const selectedId = s.selectedId && s.project.clips.some((c) => c.id === s.selectedId) ? s.selectedId : null;
      return { media, selectedId };
    });
  },

  placeMedia: (mediaId, opts = {}) => {
    const { media, project, playhead } = get();
    const m = media[mediaId];
    if (!m) return null;
    const kind: Clip['kind'] = m.kind;
    const track =
      project.tracks.find((t) => t.id === opts.trackId && trackAccepts(t, kind) && !t.locked) ??
      (kind === 'audio'
        ? project.tracks.find((t) => t.kind === 'audio' && !t.locked)
        : [...project.tracks].reverse().find((t) => t.kind === 'video' && !t.locked));
    if (!track) return null;
    const duration = m.kind === 'image' ? 5 : Math.max(MIN_DUR, m.duration);
    const wanted = opts.start ?? (project.clips.length === 0 ? 0 : playhead);
    const start = findFreeStart(sortedOnTrack(project.clips, track.id), wanted, duration);
    const clip: Clip = {
      id: uid(), trackId: track.id, kind, mediaId: m.id, name: m.name,
      start, duration, inPoint: 0, speed: 1, volume: 1, muted: false, fadeIn: 0, fadeOut: 0,
      transform: defaultTransform(), look: defaultLook(),
    };
    const first = project.clips.length === 0 && m.kind !== 'audio' && m.width > 0;
    get().commit((p) => {
      const next = { ...p, clips: [...p.clips, clip] };
      if (first) {
        // Match the frame shape to the first clip so nothing is letterboxed by surprise.
        const portrait = m.height > m.width * 1.1;
        const square = Math.abs(m.width - m.height) < m.width * 0.1;
        next.width = square ? 1080 : portrait ? 1080 : 1920;
        next.height = square ? 1080 : portrait ? 1920 : 1080;
      }
      return next;
    });
    set({ selectedId: clip.id });
    return clip.id;
  },

  addText: (text = {}, opts = {}) => {
    const { project, playhead } = get();
    const track = project.tracks.find((t) => t.kind === 'text' && !t.locked) ?? project.tracks[0];
    const duration = opts.duration ?? 4;
    const start = findFreeStart(sortedOnTrack(project.clips, track.id), opts.start ?? playhead, duration);
    const style: TextStyle = { ...defaultText(), ...text };
    const clip: Clip = {
      id: uid(), trackId: track.id, kind: 'text', name: style.content.split('\n')[0].slice(0, 24) || 'Text',
      start, duration, inPoint: 0, speed: 1, volume: 1, muted: false, fadeIn: 0.3, fadeOut: 0.3,
      transform: { ...defaultTransform(), y: opts.y ?? 0 }, look: defaultLook(), text: style,
    };
    get().commit((p) => ({ ...p, clips: [...p.clips, clip] }));
    set({ selectedId: clip.id });
    return clip.id;
  },

  addClips: (clips) => get().commit((p) => ({ ...p, clips: [...p.clips, ...clips] })),

  splitAtPlayhead: () => {
    const { project, selectedId, playhead } = get();
    const locked = new Set(project.tracks.filter((t) => t.locked).map((t) => t.id));
    const under = project.clips.filter((c) => !locked.has(c.trackId) && playhead > c.start && playhead < clipEnd(c));
    const targets = selectedId && under.some((c) => c.id === selectedId)
      ? under.filter((c) => c.id === selectedId)
      : under;
    let did = false;
    const parts = new Map<string, [Clip, Clip]>();
    for (const c of targets) {
      const r = splitClip(c, playhead);
      if (r) { parts.set(c.id, r); did = true; }
    }
    if (!did) { get().toast(get().tr('clipTooShort')); return; }
    get().commit((p) => ({
      ...p,
      clips: p.clips.flatMap((c) => (parts.has(c.id) ? parts.get(c.id)! : [c])),
    }));
    const first = [...parts.values()][0];
    if (first) set({ selectedId: first[1].id });
  },

  deleteSelected: (ripple = false) => {
    const { selectedId, project } = get();
    if (!selectedId) return;
    const c = project.clips.find((x) => x.id === selectedId);
    if (!c) return;
    get().commit((p) => ({
      ...p,
      clips: ripple ? rippleDelete(p.clips, selectedId) : p.clips.filter((x) => x.id !== selectedId),
    }));
    set({ selectedId: null });
  },

  duplicateSelected: () => {
    const { selectedId, project } = get();
    const c = project.clips.find((x) => x.id === selectedId);
    if (!c) return;
    const start = findFreeStart(sortedOnTrack(project.clips, c.trackId), clipEnd(c), c.duration);
    const copy: Clip = structuredClone({ ...c, id: uid(), start });
    get().commit((p) => ({ ...p, clips: [...p.clips, copy] }));
    set({ selectedId: copy.id });
  },

  trimToPlayhead: (edge) => {
    const { selectedId, project, playhead, media } = get();
    const c = project.clips.find((x) => x.id === selectedId);
    if (!c || playhead <= c.start + MIN_DUR || playhead >= clipEnd(c) - MIN_DUR) return;
    const others = sortedOnTrack(project.clips, c.trackId, c.id);
    const prevEnd = Math.max(0, ...others.filter((o) => clipEnd(o) <= c.start + 1e-9).map(clipEnd));
    get().commit((p) => ({
      ...p,
      clips: p.clips.map((x) => {
        if (x.id !== c.id) return x;
        if (edge === 'start') return trimClipStart(x, playhead, prevEnd);
        const m = x.mediaId ? media[x.mediaId] : undefined;
        return trimClipEnd(x, playhead, hasSourceMedia(x) && m ? mediaLimitEnd(x, m.duration) : Infinity);
      }),
    }));
  },

  setSpeed: (id, speed) => {
    const { project, media } = get();
    const c = project.clips.find((x) => x.id === id);
    if (!c) return;
    const next = sortedOnTrack(project.clips, c.trackId, c.id).find((o) => o.start >= clipEnd(c) - 1e-9);
    const m = c.mediaId ? media[c.mediaId] : undefined;
    get().patch((p) => ({
      ...p,
      clips: p.clips.map((x) => (x.id === id
        ? setClipSpeed(x, speed, next ? next.start : Infinity, hasSourceMedia(x) ? m?.duration : undefined)
        : x)),
    }));
  },

  resetProject: (p) => {
    const { media } = get();
    Object.values(media).forEach((m) => URL.revokeObjectURL(m.url));
    set({ project: p ?? defaultProject(), media: {}, past: [], future: [], selectedId: null, playhead: 0, playing: false });
  },

  hydrate: (p, items) => {
    const media: Record<string, MediaItem> = {};
    for (const m of items) media[m.id] = m;
    set({
      project: p ?? defaultProject(),
      media,
      loaded: true,
    });
    if (p && p.clips.length) get().toast(get().tr('restored'));
  },

  toggleTrack: (id, key) => get().commit((p) => ({
    ...p, tracks: p.tracks.map((t) => (t.id === id ? { ...t, [key]: !t[key] } : t)),
  })),
}));

export const selectedClipOf = (s: Pick<State, 'project' | 'selectedId'>) =>
  s.project.clips.find((c) => c.id === s.selectedId) ?? null;

export const totalDuration = () => projectDuration(useStore.getState().project);
