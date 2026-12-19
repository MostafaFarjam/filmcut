import type { Clip, Look, Project, Transform, TextStyle, Track } from './types';

export const MIN_DUR = 0.1;

export const uid = () =>
  (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36));

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const clipEnd = (c: Pick<Clip, 'start' | 'duration'>) => c.start + c.duration;

export const projectDuration = (p: Pick<Project, 'clips'>) =>
  p.clips.reduce((m, c) => Math.max(m, clipEnd(c)), 0);

export const defaultTransform = (): Transform => ({
  x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, fit: 'contain', flipX: false, flipY: false,
});

export const defaultLook = (): Look => ({
  brightness: 1, contrast: 1, saturation: 1, hue: 0, temperature: 0, sepia: 0, blur: 0, vignette: 0,
});

export const defaultText = (): TextStyle => ({
  content: '', size: 7, color: '#ffffff', weight: 800, align: 'center',
  box: '', boxOpacity: 0.6, outline: '', shadow: true,
});

export function defaultProject(): Project {
  const t = (id: string, name: string, kind: Track['kind']): Track => ({
    id, name, kind, muted: false, hidden: false, locked: false,
  });
  return {
    version: 1,
    id: uid(),
    name: 'Untitled',
    width: 1920,
    height: 1080,
    fps: 30,
    background: '#000000',
    tracks: [t('t1', 'Text', 'text'), t('v2', 'Overlay', 'video'), t('v1', 'Video', 'video'), t('a1', 'Audio', 'audio')],
    clips: [],
  };
}

export function trackAccepts(track: Track, kind: Clip['kind']): boolean {
  if (track.kind === 'text') return kind === 'text';
  if (track.kind === 'audio') return kind === 'audio';
  return kind === 'video' || kind === 'image';
}

export const sortedOnTrack = (clips: Clip[], trackId: string, ignoreId?: string) =>
  clips.filter((c) => c.trackId === trackId && c.id !== ignoreId).sort((a, b) => a.start - b.start);

/**
 * Nearest start time to `desired` where a clip of `duration` fits without
 * overlapping any of `others` (which must be sorted by start).
 */
export function findFreeStart(others: Clip[], desired: number, duration: number): number {
  const want = Math.max(0, desired);
  const gaps: Array<[number, number]> = [];
  let cursor = 0;
  for (const o of others) {
    if (o.start > cursor) gaps.push([cursor, o.start]);
    cursor = Math.max(cursor, clipEnd(o));
  }
  gaps.push([cursor, Infinity]);
  let best = want;
  let bestDist = Infinity;
  for (const [a, b] of gaps) {
    if (b - a < duration - 1e-9) continue;
    const s = clamp(want, a, b - duration);
    const d = Math.abs(s - want);
    if (d < bestDist) { best = s; bestDist = d; }
  }
  return best;
}

/** Times worth snapping to: 0, the playhead, and every clip edge. */
export function snapPoints(p: Pick<Project, 'clips'>, excludeId: string | null, playhead: number): number[] {
  const pts = [0, playhead];
  for (const c of p.clips) {
    if (c.id === excludeId) continue;
    pts.push(c.start, clipEnd(c));
  }
  return pts;
}

/** Snap a moving clip so its start or end lands on a point, if within `threshold` seconds. */
export function snapMove(start: number, duration: number, points: number[], threshold: number): number {
  let best = start;
  let bestDist = threshold;
  for (const pt of points) {
    const ds = Math.abs(start - pt);
    if (ds < bestDist) { best = pt; bestDist = ds; }
    const de = Math.abs(start + duration - pt);
    if (de < bestDist) { best = pt - duration; bestDist = de; }
  }
  return best;
}

export function snapTime(t: number, points: number[], threshold: number): number {
  let best = t;
  let bestDist = threshold;
  for (const pt of points) {
    const d = Math.abs(t - pt);
    if (d < bestDist) { best = pt; bestDist = d; }
  }
  return best;
}

export const hasSourceMedia = (c: Pick<Clip, 'kind'>) => c.kind === 'video' || c.kind === 'audio';

/** Latest timeline time the clip can reach before it runs out of source media. */
export const mediaLimitEnd = (c: Clip, mediaDuration: number) =>
  c.start + Math.max(MIN_DUR, (mediaDuration - c.inPoint) / c.speed);

export function splitClip(c: Clip, t: number): [Clip, Clip] | null {
  if (t <= c.start + MIN_DUR || t >= clipEnd(c) - MIN_DUR) return null;
  const d1 = t - c.start;
  const a: Clip = { ...c, duration: d1, fadeOut: 0 };
  const b: Clip = {
    ...c,
    id: uid(),
    start: t,
    duration: c.duration - d1,
    inPoint: c.inPoint + d1 * c.speed,
    fadeIn: 0,
  };
  return [a, b];
}

export function trimClipStart(c: Clip, newStart: number, prevEnd: number): Clip {
  const bound = hasSourceMedia(c);
  const minStart = Math.max(prevEnd, bound ? c.start - c.inPoint / c.speed : 0);
  const maxStart = clipEnd(c) - MIN_DUR;
  const s = clamp(newStart, minStart, maxStart);
  const delta = s - c.start;
  return {
    ...c,
    start: s,
    duration: c.duration - delta,
    inPoint: bound ? Math.max(0, c.inPoint + delta * c.speed) : c.inPoint,
  };
}

export function trimClipEnd(c: Clip, newEnd: number, maxEnd: number): Clip {
  const e = clamp(newEnd, c.start + MIN_DUR, Math.max(c.start + MIN_DUR, maxEnd));
  return { ...c, duration: e - c.start };
}

/** Change speed while keeping the same slice of source media, unless the next clip is in the way. */
export function setClipSpeed(c: Clip, speed: number, nextStart: number, mediaDuration?: number): Clip {
  const sp = clamp(speed, 0.1, 8);
  let duration = (c.duration * c.speed) / sp;
  duration = Math.min(duration, nextStart - c.start);
  if (mediaDuration !== undefined) duration = Math.min(duration, (mediaDuration - c.inPoint) / sp);
  return { ...c, speed: sp, duration: Math.max(MIN_DUR, duration) };
}

/** Remove a clip and pull later clips on the same track back by its length. */
export function rippleDelete(clips: Clip[], id: string): Clip[] {
  const target = clips.find((c) => c.id === id);
  if (!target) return clips;
  return clips
    .filter((c) => c.id !== id)
    .map((c) => (c.trackId === target.trackId && c.start >= clipEnd(target) - 1e-9
      ? { ...c, start: c.start - target.duration }
      : c));
}

/** 0..1 multiplier for fade-in / fade-out at time `t`. */
export function envelope(c: Pick<Clip, 'start' | 'duration' | 'fadeIn' | 'fadeOut'>, t: number): number {
  let e = 1;
  if (c.fadeIn > 0) e = Math.min(e, (t - c.start) / c.fadeIn);
  if (c.fadeOut > 0) e = Math.min(e, (clipEnd(c) - t) / c.fadeOut);
  return clamp(e, 0, 1);
}

export function lookIsDefault(l: Look): boolean {
  return l.brightness === 1 && l.contrast === 1 && l.saturation === 1 && l.hue === 0 &&
    l.temperature === 0 && l.sepia === 0 && l.blur === 0 && l.vignette === 0;
}

/** CSS filter() string understood by CanvasRenderingContext2D.filter. */
export function lookToFilter(l: Look, pxScale = 1): string {
  const f: string[] = [];
  if (l.brightness !== 1) f.push(`brightness(${l.brightness})`);
  if (l.contrast !== 1) f.push(`contrast(${l.contrast})`);
  if (l.saturation !== 1) f.push(`saturate(${l.saturation})`);
  if (l.hue !== 0) f.push(`hue-rotate(${l.hue}deg)`);
  if (l.sepia !== 0) f.push(`sepia(${l.sepia})`);
  if (l.blur !== 0) f.push(`blur(${(l.blur * pxScale).toFixed(2)}px)`);
  return f.length ? f.join(' ') : 'none';
}

export function formatTimecode(t: number, fps: number): string {
  const total = Math.max(0, t);
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  const f = Math.min(fps - 1, Math.floor((total - Math.floor(total)) * fps + 1e-6));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(m)}:${pad(s)}:${pad(f)}`;
}

export function formatDuration(t: number): string {
  const m = Math.floor(t / 60);
  const s = Math.round(t % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const frameStep = (fps: number) => 1 / fps;
export const toFrame = (t: number, fps: number) => Math.round(t * fps) / fps;
