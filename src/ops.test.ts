import { describe, expect, it } from 'vitest';
import {
  defaultLook, defaultTransform, envelope, evalKf, setKf, removeKf, hasKfAt, transformAt, findFreeStart, formatTimecode, lookToFilter,
  rippleDelete, setClipSpeed, snapMove, splitClip, trimClipEnd, trimClipStart,
} from './ops';
import type { Clip } from './types';

const mk = (o: Partial<Clip> = {}): Clip => ({
  id: 'c', trackId: 'v1', kind: 'video', mediaId: 'm', name: 'x', start: 10, duration: 10,
  inPoint: 5, speed: 1, volume: 1, muted: false, fadeIn: 0, fadeOut: 0,
  transform: defaultTransform(), look: defaultLook(), ...o,
});

describe('findFreeStart', () => {
  const others = [mk({ id: 'a', start: 0, duration: 5 }), mk({ id: 'b', start: 8, duration: 4 })];
  it('keeps the desired time when free', () => expect(findFreeStart(others, 20, 3)).toBe(20));
  it('keeps a spot inside a gap that fits', () => expect(findFreeStart(others, 5.2, 2.5)).toBeCloseTo(5.2));
  it('shifts back so the clip fits inside the gap', () => expect(findFreeStart(others, 7, 2.5)).toBeCloseTo(5.5));
  it('moves out of an occupied spot to the nearest gap', () => expect(findFreeStart(others, 4, 2.5)).toBe(5));
  it('skips gaps that are too small', () => expect(findFreeStart(others, 5, 4)).toBe(12));
  it('never returns negative', () => expect(findFreeStart([], -3, 2)).toBe(0));
});

describe('splitClip', () => {
  it('splits and advances the source offset by speed', () => {
    const [a, b] = splitClip(mk({ speed: 2 }), 14)!;
    expect(a.duration).toBe(4);
    expect(b.start).toBe(14);
    expect(b.duration).toBe(6);
    expect(b.inPoint).toBe(5 + 4 * 2);
    expect(a.id).not.toBe(b.id);
  });
  it('refuses to split at the edges', () => {
    expect(splitClip(mk(), 10.05)).toBeNull();
    expect(splitClip(mk(), 25)).toBeNull();
  });
});

describe('trim', () => {
  it('trim start moves the in point', () => {
    const t = trimClipStart(mk(), 12, 0);
    expect(t.start).toBe(12);
    expect(t.duration).toBe(8);
    expect(t.inPoint).toBe(7);
  });
  it('trim start cannot reveal media before 0', () => {
    expect(trimClipStart(mk(), 0, 0).start).toBe(5);
  });
  it('trim start respects the previous clip', () => {
    expect(trimClipStart(mk(), 6, 9).start).toBe(9);
  });
  it('trim end is bounded by max end', () => {
    expect(trimClipEnd(mk(), 100, 30).duration).toBe(20);
  });
});

describe('speed', () => {
  it('doubling speed halves the duration', () => {
    expect(setClipSpeed(mk(), 2, Infinity).duration).toBe(5);
  });
  it('is bounded by the next clip', () => {
    expect(setClipSpeed(mk(), 0.5, 25).duration).toBe(15);
  });
});

describe('rippleDelete', () => {
  it('pulls later clips on the same track left only', () => {
    const clips = [
      mk({ id: 'a', start: 0, duration: 5 }), mk({ id: 'b', start: 5, duration: 5 }),
      mk({ id: 'o', trackId: 'v2', start: 7, duration: 2 }),
    ];
    const r = rippleDelete(clips, 'a');
    expect(r.find((c) => c.id === 'b')!.start).toBe(0);
    expect(r.find((c) => c.id === 'o')!.start).toBe(7);
  });
});

describe('misc', () => {
  it('snaps either edge', () => {
    expect(snapMove(9.95, 5, [10], 0.2)).toBe(10);
    expect(snapMove(4.96, 5, [10], 0.2)).toBe(5);
    expect(snapMove(3, 5, [10], 0.2)).toBe(3);
  });
  it('envelope fades both ends', () => {
    const c = mk({ start: 0, duration: 10, fadeIn: 2, fadeOut: 2 });
    expect(envelope(c, 1)).toBeCloseTo(0.5);
    expect(envelope(c, 5)).toBe(1);
    expect(envelope(c, 9.5)).toBeCloseTo(0.25);
  });
  it('builds filters only for changed values', () => {
    expect(lookToFilter(defaultLook())).toBe('none');
    expect(lookToFilter({ ...defaultLook(), contrast: 1.2, blur: 2 }, 2)).toBe('contrast(1.2) blur(4.00px)');
  });
  it('formats timecode', () => expect(formatTimecode(61.5, 30)).toBe('01:01:15'));
});

describe('keyframes', () => {
  const kfs = [{ t: 0, v: 0 }, { t: 2, v: 100 }];
  it('holds before and after the keys', () => {
    expect(evalKf(kfs, -1, 5)).toBe(0);
    expect(evalKf(kfs, 9, 5)).toBe(100);
  });
  it('eases between keys and hits the midpoint', () => {
    expect(evalKf(kfs, 1, 5)).toBeCloseTo(50);
    expect(evalKf(kfs, 0.5, 5)).toBeLessThan(25);
  });
  it('falls back to the plain value without keys', () => expect(evalKf(undefined, 1, 7)).toBe(7));
  it('adds, replaces and removes a key near the same time', () => {
    const a = setKf(kfs, 1, 40, 0.02);
    expect(a).toHaveLength(3);
    expect(setKf(a, 1.01, 60, 0.02)).toHaveLength(3);
    expect(hasKfAt(a, 1, 0.02)).toBe(true);
    expect(removeKf(a, 1, 0.02)).toHaveLength(2);
  });
  it('animates the transform relative to the clip start', () => {
    const c = mk({ start: 10, keyframes: { x: kfs } });
    expect(transformAt(c, 11).x).toBeCloseTo(50);
    const plain = mk();
    expect(transformAt(plain, 11)).toBe(plain.transform);
  });
  it('splitting keeps the animation continuous', () => {
    const [a, b] = splitClip(mk({ start: 0, duration: 4, keyframes: { x: kfs } }), 1)!;
    expect(a.keyframes!.x!.at(-1)!.v).toBeCloseTo(50);
    expect(b.keyframes!.x![0]).toEqual({ t: 0, v: expect.closeTo(50) });
    expect(evalKf(b.keyframes!.x, 1, 0)).toBeCloseTo(100);
  });
});
